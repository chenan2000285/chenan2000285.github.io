/* 星域共讨 · 每日世界 BOSS（v1.33.04）
 * 后端：api_boss_state / api_boss_hit（Supabase，见 boss.sql）
 * 前端只负责画和点；伤害、次数、冷却、奖励全在服务器算，改本地没用。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const MAX_HITS = 8;
  const COOL_MS = 45000;

  let st = null; // 最近一次服务器状态
  let pullTimer = 0;
  let tickTimer = 0;
  let coolUntil = 0; // 本地倒计时截止（服务器给的是毫秒剩余，这里换算成本地时间）
  let busy = false;

  /* ---------- 小工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function num(n) {
    n = Number(n) || 0;
    if (n >= 1e12) return (n / 1e12).toFixed(2).replace(/\.?0+$/, '') + ' 万亿';
    if (n >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + ' 亿';
    if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.?0+$/, '') + ' 万';
    return String(Math.round(n));
  }
  function logged() {
    return !!(window.Cloud && window.Cloud.logged);
  }
  function tip(msg) {
    try {
      if (window.DD && DD.toast) return DD.toast(msg);
      if (window.toast) return window.toast(msg);
    } catch (e) {}
    const el = $('bossTip');
    if (el) el.textContent = msg;
  }
  function reasonText(r) {
    if (r === 'need_login') return '登录后才能一起打 BOSS';
    if (r === 'no_hits') return '今天的 8 次出击用完了，明天 0 点恢复';
    if (r === 'killed') return '这只已经被打倒了，明天再来';
    if (r === 'cooldown') return '还在冷却，稍等一会儿';
    return r || '出错了，稍后再试';
  }
  function coolLeft() {
    return Math.max(0, coolUntil - Date.now());
  }

  /* ---------- 渲染 ---------- */
  function renderLoading() {
    const b = $('bossBody');
    if (b) b.innerHTML = '<p class="boss-loading">正在连接星域…</p>';
  }
  function renderErr(msg) {
    const b = $('bossBody');
    if (!b) return;
    b.innerHTML =
      '<p class="boss-loading">' + esc(msg) + '</p>' +
      '<button class="ghost wide" data-bossretry type="button">重试</button>';
  }

  function render() {
    const b = $('bossBody');
    if (!b || !st) return;

    const total = st.hp_total || 1;
    const left = Math.max(0, st.hp_left || 0);
    const hpPct = Math.max(0, Math.min(100, (left / total) * 100));
    const mine = st.my;
    const myLeft = mine ? mine.left : 0;
    const canHit = logged() && !st.killed && myLeft > 0 && coolLeft() <= 0;

    let board = '';
    if (st.board && st.board.length) {
      board =
        '<div class="boss-board"><b>全服贡献榜</b><ol>' +
        st.board
          .map(
            (r, i) =>
              '<li' + (i === 0 ? ' class="top"' : '') + '><span>' + esc(r.name) + '</span><em>' +
              num(r.damage) + ' 点 · ' + num(r.hits) + ' 次</em></li>'
          )
          .join('') +
        '</ol></div>';
    } else {
      board = '<div class="boss-board"><b>全服贡献榜</b><p class="boss-empty">今天还没有人出手，你可以当第一个。</p></div>';
    }

    const mineHtml = mine
      ? '<div class="boss-mine">' +
        '<div><span>我的出击</span><b>' + num(mine.hits) + ' / ' + MAX_HITS + '</b></div>' +
        '<div><span>我的伤害</span><b>' + num(mine.damage) + ' 点</b></div>' +
        '<div><span>今日贡献</span><b>' + (total > 0 ? Math.round((mine.damage / total) * 100) : 0) + '%</b></div>' +
        '</div>'
      : '<p class="boss-login">还没登录：可以先看血量，登录后一起打。</p>';

    b.innerHTML =
      '<div class="boss-hero">' +
      '<span class="boss-emoji">' + esc(st.emoji) + '</span>' +
      '<div class="boss-info"><b>' + esc(st.name) + '</b>' +
      '<span>' + esc(st.day) + ' · 全服共讨</span></div>' +
      (st.killed ? '<span class="boss-dead">已击破</span>' : '') +
      '</div>' +
      '<div class="boss-hp"><i style="width:' + hpPct.toFixed(1) + '%"></i>' +
      '<span>' + num(left) + ' / ' + num(total) + '</span></div>' +
      mineHtml +
      '<button class="boss-btn" data-bosshit type="button">出击</button>' +
      '<p class="boss-tip" id="bossTip">每天 8 次，间隔 45 秒；伤害按你的榜分算，打不打得死全服一起看进度。</p>' +
      board +
      '<p class="boss-foot">打死后按贡献发星尘：榜分的 1%，前三名 ×3 / ×2 / ×1.5，保底 5000。奖励在下次同步存档时进账。</p>';

    paintCooldown();
  }

  // 冷却倒计时只改按钮文字，不整块重绘（避免按钮闪烁）
  function paintCooldown() {
    if (!st) return;
    const btn = document.querySelector('[data-bosshit]');
    if (!btn) return;
    if (!logged()) {
      btn.textContent = '登录后参与';
      btn.disabled = true;
      btn.classList.add('off');
      return;
    }
    if (st.killed) {
      btn.textContent = '今日已击破';
      btn.disabled = true;
      btn.classList.add('off');
      return;
    }
    const left = st.my ? st.my.left : 0;
    if (left <= 0) {
      btn.textContent = '今日次数用完';
      btn.disabled = true;
      btn.classList.add('off');
      return;
    }
    const cd = coolLeft();
    if (cd > 0) {
      btn.textContent = '冷却中 ' + Math.ceil(cd / 1000) + ' 秒';
      btn.disabled = true;
      btn.classList.add('off');
    } else {
      btn.textContent = '出击（每次 ' + num(st.damage_per_hit) + ' 点）';
      btn.disabled = false;
      btn.classList.remove('off');
    }
  }

  /* ---------- 数据 ---------- */
  async function pull() {
    if (!window.Cloud || !window.Cloud.boss) {
      renderErr('云端接口还没准备好，刷新一下试试');
      return;
    }
    const r = await window.Cloud.boss.state();
    if (!r || r.ok === false) {
      renderErr((r && r.reason) || '连不上服务器');
      return;
    }
    st = r;
    coolUntil = r.my && r.my.cooldown_ms > 0 ? Date.now() + r.my.cooldown_ms : 0;
    render();
  }

  async function hit() {
    if (busy) return;
    if (!logged()) {
      tip('登录后才能一起打 BOSS');
      return;
    }
    busy = true;
    const btn = document.querySelector('[data-bosshit]');
    if (btn) btn.disabled = true;
    const r = await window.Cloud.boss.hit();
    busy = false;
    if (!r || r.ok === false) {
      if (r && r.reason === 'cooldown') {
        coolUntil = Date.now() + (Number(r.wait_ms) || COOL_MS);
        render();
      } else {
        tip(reasonText(r && r.reason));
        paintCooldown();
      }
      return;
    }
    coolUntil = Date.now() + COOL_MS;
    if (r.killed) tip('🎉 打倒了！奖励会在下次存档同步时进账');
    else tip('造成 ' + r.damage + ' 点伤害，BOSS 还剩 ' + r.hp_left + ' 点');
    await pull();
  }

  /* ---------- 开关 ---------- */
  function startTimers() {
    stopTimers();
    pullTimer = setInterval(pull, 20000);
    tickTimer = setInterval(paintCooldown, 250);
  }
  function stopTimers() {
    if (pullTimer) clearInterval(pullTimer);
    if (tickTimer) clearInterval(tickTimer);
    pullTimer = 0;
    tickTimer = 0;
  }

  function open() {
    const m = $('bossModal');
    if (!m) return;
    m.classList.remove('hidden');
    if (st) render();
    else renderLoading();
    pull();
    startTimers();
  }
  function close() {
    const m = $('bossModal');
    if (m) m.classList.add('hidden');
    stopTimers();
  }

  // 事件委托：渲染会重建 HTML，直接绑按钮会失效
  document.addEventListener('click', function (e) {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-bosshit]')) {
      e.preventDefault();
      hit();
      return;
    }
    if (t.closest('[data-bossretry]')) {
      e.preventDefault();
      renderLoading();
      pull();
      startTimers();
    }
    if (t.closest('[data-close="bossModal"]')) {
      setTimeout(close, 0);
    }
  });

  window.Boss = { open: open, close: close, refresh: pull };
})();
