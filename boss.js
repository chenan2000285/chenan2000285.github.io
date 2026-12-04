/* 星域共点 · 全服无限点击炫彩星球（v1.33.06）
 * 后端：api_boss_state / api_boss_click / api_boss_flag（Supabase，见 boss-v3.sql）
 * 玩法：每天 0 点换一颗炫彩星球，全服无限次点击，累计全服总点击数。
 * 防作弊：连续 30 秒「又快又规律」的连点判为连点器，当天禁止参与。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const FLUSH_MS = 380; // 连点合并上报的间隔
  const POLL_MS = 15000; // 拉全服进度的间隔
  const SND_KEY = 'ddx-bc-sound';

  // 连点器判定：间隔够快、连续够久、节奏够稳
  const FAST_MS = 320; // 两次点击间隔 ≤ 这个值算「快」
  const STREAK_MS = 30000; // 连续快速点击持续 30 秒
  const REG_N = 12; // 用最近 12 个间隔算规律性
  const REG_SD = 28; // 间隔标准差 ≤ 28ms 算「规律」

  let st = null;
  let pending = 0;
  let inFlight = 0;
  let sending = false;
  let shownTotal = 0;
  let shownMine = 0;
  let players = 0;
  let rank = 0;
  let board = [];
  let banned = false;
  let banReported = false;
  let combo = 0;
  let comboTimer = 0;
  let flushTimer = 0;
  let pollTimer = 0;
  let lastPop = 0;
  let tapTimes = [];
  let toastAt = 0;

  /* ---------------- 小工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function fmt(n) {
    n = Number(n) || 0;
    if (n < 1e4) return String(Math.floor(n));
    const U = [
      [1e48, '极'], [1e44, '载'], [1e40, '正'], [1e36, '涧'], [1e32, '沟'],
      [1e28, '穰'], [1e24, '秭'], [1e20, '垓'], [1e16, '京'], [1e12, '万亿']
    ];
    for (let i = 0; i < U.length; i++) {
      if (n >= U[i][0]) {
        const x = n / U[i][0];
        return (x >= 1e3 ? Math.floor(x).toString() : x.toFixed(2)) + U[i][1];
      }
    }
    if (n >= 1e8) return (n / 1e8).toFixed(2) + ' 亿';
    if (n >= 1e4) return (n / 1e4).toFixed(2) + ' 万';
    return String(Math.floor(n));
  }
  function logged() {
    return !!(window.Cloud && window.Cloud.logged);
  }
  function toast(msg) {
    try {
      if (window.DD && DD.toast) return DD.toast(msg);
      if (window.toast) return window.toast(msg);
    } catch (e) {}
  }
  function dayLabel(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return '';
    return Number(m[2]) + ' 月 ' + Number(m[3]) + ' 日';
  }

  /* ---------------- 音效（WebAudio 实时合成，不占流量） ---------------- */
  let AC = null;
  let soundOn = true;
  try {
    soundOn = localStorage.getItem(SND_KEY) !== '0';
  } catch (e) {}

  function ac() {
    if (!soundOn) return null;
    try {
      if (!AC) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        AC = new C();
      }
      if (AC.state === 'suspended') AC.resume();
      return AC;
    } catch (e) {
      return null;
    }
  }

  function osc(c, opt) {
    const t0 = c.currentTime + (opt.delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = opt.type || 'sine';
    o.frequency.setValueAtTime(opt.f, t0);
    if (opt.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t0 + opt.dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opt.gain || 0.15), t0 + (opt.atk || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opt.dur);
    o.connect(g);
    if (opt.pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = opt.pan;
      g.connect(p);
      p.connect(c.destination);
    } else {
      g.connect(c.destination);
    }
    o.start(t0);
    o.stop(t0 + opt.dur + 0.03);
  }

  function noise(c, dur, gain, hp, delay) {
    const t0 = c.currentTime + (delay || 0);
    const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp || 4000;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(f);
    f.connect(g);
    g.connect(c.destination);
    src.start(t0);
  }

  // 每次点击：五声音阶往上爬，连击越高越亮
  function sfxTap() {
    const c = ac();
    if (!c) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const step = scale[combo % scale.length];
    const oct = Math.min(3, Math.floor(combo / 22));
    const f = 330 * Math.pow(2, (step + oct * 12) / 12);
    osc(c, { f: f, type: 'sine', dur: 0.13, gain: 0.15, pan: (combo % 4) * 0.12 - 0.18 });
    osc(c, { f: f * 2, type: 'triangle', dur: 0.07, gain: 0.05 });
    noise(c, 0.035, 0.03, 5200);
  }

  // 每 10 连击：四音上行琶音
  function sfxCombo() {
    const c = ac();
    if (!c) return;
    const base = 523.25;
    [0, 4, 7, 12].forEach((s, i) => {
      osc(c, { f: base * Math.pow(2, s / 12), type: 'triangle', dur: 0.16, gain: 0.1, delay: i * 0.055 });
      osc(c, { f: base * 2 * Math.pow(2, s / 12), type: 'sine', dur: 0.12, gain: 0.04, delay: i * 0.055 });
    });
  }

  // 每 40 连击：噪声上升 + 低频涌动
  function sfxRiser() {
    const c = ac();
    if (!c) return;
    const t0 = c.currentTime;
    const n = Math.floor(c.sampleRate * 0.7);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 1.6);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(300, t0);
    f.frequency.exponentialRampToValueAtTime(6000, t0 + 0.65);
    f.Q.value = 2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.68);
    src.connect(f);
    f.connect(g);
    g.connect(c.destination);
    src.start();
    osc(c, { f: 110, to: 440, type: 'sawtooth', dur: 0.55, gain: 0.05 });
  }

  // 打开面板：柔和的三音和弦
  function sfxOpen() {
    const c = ac();
    if (!c) return;
    [0, 7, 12].forEach((s, i) => {
      osc(c, { f: 261.63 * Math.pow(2, s / 12), type: 'sine', dur: 0.9, gain: 0.06, delay: i * 0.08, atk: 0.05 });
    });
    noise(c, 0.5, 0.02, 3000);
  }

  // 被封禁时的低沉提示
  function sfxDeny() {
    const c = ac();
    if (!c) return;
    osc(c, { f: 220, to: 90, type: 'sawtooth', dur: 0.4, gain: 0.1 });
  }

  function bumpCombo() {
    combo += 1;
    if (comboTimer) clearTimeout(comboTimer);
    comboTimer = setTimeout(() => {
      combo = 0;
      paintCombo();
    }, 1200);
    paintCombo();
    if (combo % 40 === 0) sfxRiser();
    else if (combo % 10 === 0) sfxCombo();
  }

  /* ---------------- 连点器检测 ---------------- */
  function checkRhythm(now) {
    if (tapTimes.length < REG_N + 1) return false;

    // 1) 从最近一次往前追，找出「连续快速点击」段的起点
    let i = tapTimes.length - 1;
    let start = tapTimes[i];
    while (i > 0 && tapTimes[i] - tapTimes[i - 1] <= FAST_MS) {
      i -= 1;
      start = tapTimes[i];
    }
    if (now - start < STREAK_MS) return false;

    // 2) 最近 REG_N 个间隔要「快且稳」
    const gaps = [];
    for (let k = tapTimes.length - 1; k > 0 && gaps.length < REG_N; k--) {
      gaps.push(tapTimes[k] - tapTimes[k - 1]);
    }
    if (gaps.length < REG_N) return false;
    let sum = 0;
    for (let k = 0; k < gaps.length; k++) sum += gaps[k];
    const avg = sum / gaps.length;
    if (avg > FAST_MS) return false;
    let varSum = 0;
    for (let k = 0; k < gaps.length; k++) varSum += (gaps[k] - avg) * (gaps[k] - avg);
    const sd = Math.sqrt(varSum / gaps.length);
    return sd <= REG_SD;
  }

  function triggerBan() {
    if (banned) return;
    banned = true;
    pending = 0; // 不再上报，避免把连点数据继续写进去
    paintBanned();
    sfxDeny();
    toast('检测到连续 30 秒规律连点，今天不能再点这颗星球了');
    if (!banReported && window.Cloud && window.Cloud.boss) {
      banReported = true;
      window.Cloud.boss.flag();
    }
  }

  /* ---------------- 界面骨架 ---------------- */
  let scene = null;

  function renderShell() {
    const b = $('bossBody');
    if (!b) return;
    b.innerHTML =
      '<div class="bc-scene" id="bcScene">' +
      '<div class="bc-aurora"></div>' +
      '<div class="bc-head"><span class="bc-day" id="bcDay">今天</span>' +
      '<button class="bc-snd" id="bcSnd" type="button"></button></div>' +
      '<div class="bc-hud"><span>全服今日累计点击</span>' +
      '<b class="bc-total" id="bcTotal">0</b>' +
      '<em class="bc-players" id="bcPlayers">0 人参与</em></div>' +
      '<div class="bc-stage" id="bcStage">' +
      '<button class="bc-orb" id="bcOrb" type="button" aria-label="点击炫彩星球">' +
      '<i class="bc-orb-halo"></i>' +
      '<i class="bc-orb-ring r1"></i>' +
      '<i class="bc-orb-ring r2"></i>' +
      '<i class="bc-ball"><i class="bc-shine"></i></i>' +
      '</button>' +
      '<span class="bc-hint" id="bcHint">点它</span>' +
      '<span class="bc-combo" id="bcCombo"></span>' +
      '</div>' +
      '<div class="bc-stats">' +
      '<div><span>我的点击</span><b id="bcMine">0</b></div>' +
      '<div><span>我的排名</span><b id="bcRank">—</b></div>' +
      '<div><span>今日奖励</span><b id="bcReward">0</b></div>' +
      '</div>' +
      '<div class="bc-board"><b>今日贡献榜</b><ol id="bcBoard"><li class="bc-empty">还没有人点，当第一个吧。</li></ol></div>' +
      '<p class="bc-note" id="bcNote">每次点击 <b>120 星尘</b>，每天最多计 300 次；前三名再 ×2 / ×1.5 / ×1.2，次日打开自动进账</p>' +
      '</div>';

    scene = $('bcScene');
    paintSound();
    const orb = $('bcOrb');
    if (orb) {
      orb.addEventListener('pointerdown', onTap, { passive: false });
      orb.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fakeTap(orb);
        }
      });
    }
    const snd = $('bcSnd');
    if (snd) snd.addEventListener('click', toggleSound);
    if (banned) paintBanned();
  }

  function toggleSound() {
    soundOn = !soundOn;
    try {
      localStorage.setItem(SND_KEY, soundOn ? '1' : '0');
    } catch (e) {}
    paintSound();
    if (soundOn) {
      const c = ac();
      if (c) {
        osc(c, { f: 660, type: 'sine', dur: 0.12, gain: 0.12 });
        osc(c, { f: 990, type: 'sine', dur: 0.16, gain: 0.08, delay: 0.07 });
      }
    }
  }
  function paintSound() {
    const el = $('bcSnd');
    if (el) {
      el.textContent = soundOn ? '🔊' : '🔇';
      el.title = soundOn ? '音效开' : '音效关';
      el.classList.toggle('off', !soundOn);
    }
  }

  /* ---------------- 点击交互 ---------------- */
  function onTap(e) {
    e.preventDefault();
    tapAt(e.clientX, e.clientY);
  }
  function fakeTap(orb) {
    const r = orb.getBoundingClientRect();
    tapAt(r.left + r.width / 2, r.top + r.height / 2);
  }

  function tapAt(cx, cy) {
    if (banned) {
      sfxDeny();
      if (Date.now() - toastAt > 5000) {
        toastAt = Date.now();
        toast('今天已经被限制，明天 0 点再来');
      }
      return;
    }

    const orb = $('bcOrb');
    if (orb) {
      orb.classList.remove('bump');
      void orb.offsetWidth;
      orb.classList.add('bump');
    }
    const stage = $('bcStage');
    if (stage) {
      const r = stage.getBoundingClientRect();
      burst(cx - r.left, cy - r.top, stage);
    }
    sfxTap();
    bumpCombo();

    if (!logged()) {
      if (Date.now() - toastAt > 4000) {
        toastAt = Date.now();
        toast('登录后点击才计入全服累计');
      }
      return;
    }

    // 记录节奏，判断是不是连点器
    const now = performance.now ? performance.now() : Date.now();
    tapTimes.push(now);
    if (tapTimes.length > 400) tapTimes = tapTimes.slice(-200);
    if (checkRhythm(now)) {
      triggerBan();
      return;
    }

    pending += 1;
    shownMine += 1;
    shownTotal += 1;
    paintNumbers(true);
    scheduleFlush();
  }

  function burst(x, y, host) {
    const colors = ['#ff5bd0', '#5be7ff', '#ffd166', '#9d7bff', '#38ffb0', '#ff8a5b'];
    const wave = document.createElement('i');
    wave.className = 'bc-wave';
    wave.style.left = x + 'px';
    wave.style.top = y + 'px';
    host.appendChild(wave);
    setTimeout(() => wave.remove(), 520);

    const up = document.createElement('span');
    up.className = 'bc-ups';
    up.textContent = '+1';
    up.style.left = x + 'px';
    up.style.top = y + 'px';
    host.appendChild(up);
    setTimeout(() => up.remove(), 760);

    for (let i = 0; i < 7; i++) {
      const p = document.createElement('i');
      p.className = 'bc-p';
      const a = (Math.PI * 2 * i) / 7 + Math.random() * 0.6;
      const d = 34 + Math.random() * 70;
      p.style.left = x + 'px';
      p.style.top = y + 'px';
      p.style.setProperty('--dx', Math.cos(a) * d + 'px');
      p.style.setProperty('--dy', Math.sin(a) * d + 'px');
      p.style.background = colors[(i + combo) % colors.length];
      host.appendChild(p);
      setTimeout(() => p.remove(), 640);
    }
  }

  function paintCombo() {
    const el = $('bcCombo');
    if (!el) return;
    if (combo >= 3) {
      el.textContent = combo + ' 连击';
      el.style.opacity = '1';
    } else {
      el.style.opacity = '0';
    }
  }

  function rewardOf(mine, rk) {
    const per = (st && st.per_click) || 120;
    const cap = (st && st.cap) || 300;
    if (banned) return 0;
    const mult = rk === 1 ? 2 : rk === 2 ? 1.5 : rk === 3 ? 1.2 : 1;
    return Math.round(Math.min(mine, cap) * per * mult);
  }

  function paintNumbers(pop) {
    const t = $('bcTotal');
    const m = $('bcMine');
    const p = $('bcPlayers');
    const r = $('bcRank');
    const w = $('bcReward');
    if (t) {
      t.textContent = fmt(shownTotal);
      if (pop && Date.now() - lastPop > 110) {
        lastPop = Date.now();
        t.classList.remove('pop');
        void t.offsetWidth;
        t.classList.add('pop');
      }
    }
    if (m) m.textContent = fmt(shownMine);
    if (p) p.textContent = players + ' 人参与';
    if (r) r.textContent = rank > 0 ? '第 ' + rank + ' 名' : '—';
    if (w) w.textContent = fmt(rewardOf(shownMine, rank));
  }

  function paintBoard() {
    const ol = $('bcBoard');
    if (!ol) return;
    if (!board.length) {
      ol.innerHTML = '<li class="bc-empty">还没有人点，当第一个吧。</li>';
      return;
    }
    ol.innerHTML = board
      .map(function (row, i) {
        return '<li' + (i === 0 ? ' class="top"' : '') + '><span>' + esc(row.name) + '</span><em>' + fmt(row.clicks) + ' 次</em></li>';
      })
      .join('');
  }

  function paintAll() {
    paintNumbers();
    paintBoard();
    paintBanned();
    const d = $('bcDay');
    if (d) d.textContent = (dayLabel(st && st.day) || '今天') + ' · 全服共点';
  }

  function paintBanned() {
    const s = $('bcScene');
    const orb = $('bcOrb');
    const hint = $('bcHint');
    const note = $('bcNote');
    if (s) s.classList.toggle('banned', banned);
    if (orb) {
      if (banned) {
        orb.disabled = true;
        orb.setAttribute('aria-disabled', 'true');
      } else {
        orb.disabled = false;
        orb.removeAttribute('aria-disabled');
      }
    }
    if (hint) hint.textContent = banned ? '今天不能再点了' : '点它';
    if (note) {
      note.innerHTML = banned
        ? '⚠️ <b>今天已被限制</b>：检测到连续 30 秒规律快速连点，当天不参与发奖。明天 0 点解封。'
        : '每次点击 <b>120 星尘</b>，每天最多计 300 次；前三名再 ×2 / ×1.5 / ×1.2，次日打开自动进账';
    }
  }

  /* ---------------- 数据 ---------------- */
  function applyState(r) {
    st = r;
    players = Number(r.players) || 0;
    board = Array.isArray(r.board) ? r.board : [];
    if (r.my) {
      rank = Number(r.my.rank) || 0;
      if (!pending && !sending) shownMine = Number(r.my.clicks) || 0;
      if (r.my.banned) banned = true;
    } else {
      rank = 0;
      shownMine = 0;
    }
    if (!pending && !sending) shownTotal = Number(r.total) || 0;
    else shownTotal = Math.max(shownTotal, Number(r.total) || 0);
    paintAll();
  }

  async function pull() {
    if (!window.Cloud || !window.Cloud.boss) {
      renderErr('云端接口还没准备好，刷新一下试试');
      return;
    }
    const r = await window.Cloud.boss.state();
    if (!r || r.ok === false) {
      if (!st) renderErr((r && r.reason) || '连不上服务器');
      return;
    }
    applyState(r);
  }

  function renderErr(msg) {
    const b = $('bossBody');
    if (!b) return;
    scene = null;
    b.innerHTML =
      '<p class="boss-loading">' + esc(msg) + '</p>' +
      '<button class="ghost wide" data-bossretry type="button">重试</button>';
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(function () {
      flushTimer = 0;
      flush();
    }, FLUSH_MS);
  }

  async function flush() {
    if (sending || pending <= 0) return;
    if (!logged() || !window.Cloud || !window.Cloud.boss) return;
    sending = true;
    const sent = pending;
    inFlight = sent;
    pending = 0;
    const r = await window.Cloud.boss.click(sent);
    sending = false;
    inFlight = 0;

    if (r && r.ok) {
      shownTotal = Number(r.total) + pending;
      shownMine = Number(r.my) + pending;
      players = Number(r.players) || players;
      if (r.banned) banned = true;
      paintAll();
    } else {
      if (r && r.reason === 'banned') {
        banned = true;
        paintBanned();
      }
      // 网络抖了一下：把这次点击放回待提交，下次自动补
      pending += sent;
      if (Date.now() - toastAt > 6000) {
        toastAt = Date.now();
        toast('网络抖了一下，点击已记账，会自动补传');
      }
    }
    if (pending > 0) scheduleFlush();
  }

  /* ---------------- 开关 ---------------- */
  function startTimers() {
    stopTimers();
    pollTimer = setInterval(pull, POLL_MS);
  }
  function stopTimers() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = 0;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = 0;
  }

  function open() {
    const m = $('bossModal');
    if (!m) return;
    m.classList.remove('hidden');
    if (!scene || !document.body.contains(scene)) renderShell();
    paintAll();
    sfxOpen();
    pull();
    startTimers();
    flush();
  }

  function close() {
    const m = $('bossModal');
    if (m) m.classList.add('hidden');
    flush();
    stopTimers();
  }

  document.addEventListener('click', function (e) {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-bossretry]')) {
      e.preventDefault();
      renderShell();
      pull();
    }
    if (t.closest('[data-close="bossModal"]')) {
      setTimeout(close, 0);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && pending > 0 && logged()) flush();
  });

  window.Boss = { open: open, close: close, refresh: pull };
  window.BossDebug = {
    fmt: fmt,
    state: function () {
      return { pending: pending, inFlight: inFlight, shownTotal: shownTotal, banned: banned, st: st };
    },
    _ban: triggerBan
  };
})();
