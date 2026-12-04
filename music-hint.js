/* ============================================================
   点点星球 · 背景音乐引导提示 (music-hint.js)
   存在的理由：设置里其实藏着 12 首背景音乐，但大部分玩家根本没发现。
   规则：
     · 刚进游戏 —— 顶部亮一条高亮字，指路「🌌 → ⚙ 设置 → 🎵 背景音乐」
     · 平时没事 —— 摸鱼发呆一会儿就弹个小窗提醒（累计 10 次后不再弹）
     · 真放过歌 —— 识别到播放立即收掉所有提示，以后永远不打扰
   只读 localStorage，不发任何网络请求。
   ============================================================ */
(function (global) {
  'use strict';

  var KEY_DONE = 'aiweb.musicHint.done'; /* '1' = 已经放过歌，永久闭嘴 */
  var KEY_COUNT = 'aiweb.musicHint.count'; /* 已经弹过几次窗 */
  var KEY_PLAYED = 'aiweb.music.played'; /* music.js 在真的出声时写 '1' */
  var KEY_ON = 'aiweb.music.on'; /* 玩家把音乐开关打开过 */

  var MAX_POP = 10; /* 累计弹 10 次就不再弹 */
  var IDLE_MS = 100000; /* 100 秒没有任何操作 = 没事干 */
  var POP_GAP_MS = 180000; /* 两次弹窗至少隔 3 分钟 */
  var ENTER_POP_MS = 20000; /* 进游戏 20 秒后弹第一个窗（顶部亮字先看过） */
  var BANNER_MS = 14000; /* 顶部高亮条显示多久 */
  var TICK_MS = 1000;

  var $ = function (id) {
    return document.getElementById(id);
  };

  function read(k) {
    try {
      return localStorage.getItem(k) || '';
    } catch (e) {
      return '';
    }
  }
  function write(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  }
  function readNum(k) {
    var n = parseInt(read(k), 10);
    return isFinite(n) && n > 0 ? n : 0;
  }
  function now() {
    return Date.now();
  }

  /* ===================== 状态 ===================== */
  var started = false;
  var finished = false;
  var busy = false; /* 正在弹窗，避免叠两层 */
  var bannerClosed = false;
  var lastAct = 0;
  var lastPop = 0;
  var bannerTimer = 0;
  var enterTimer = 0;

  function done() {
    return read(KEY_DONE) === '1';
  }
  function count() {
    return readNum(KEY_COUNT);
  }
  function playedAlready() {
    if (read(KEY_PLAYED) === '1') return true;
    /* 开关打开过也算「已经知道这功能」，虽然浏览器可能还没让出声 */
    if (read(KEY_ON) === '1') return true;
    return false;
  }
  function canHint() {
    return !done() && count() < MAX_POP;
  }

  /* ===================== 元素 ===================== */
  function bannerEl() {
    return $('musicHint');
  }
  function popEl() {
    return $('musicPop');
  }

  function showBanner() {
    var el = bannerEl();
    if (!el || bannerClosed || !canHint()) return;
    el.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, BANNER_MS);
  }
  function hideBanner() {
    var el = bannerEl();
    if (el) el.classList.add('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = 0;
  }

  function otherModalOpen() {
    var list = document.querySelectorAll('.modal:not(.hidden), .gx-modal:not(.hidden)');
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === 'musicPop') continue;
      return true;
    }
    return false;
  }

  function showPop(reason) {
    var el = popEl();
    if (!el || busy || !canHint()) return;
    if (document.hidden) return;
    /* 别在别的面板上面再盖一层：设置、音乐、星系都在用的时候先让让 */
    if (otherModalOpen()) return;

    busy = true;
    lastPop = now();
    write(KEY_COUNT, String(count() + 1));
    hideBanner();
    el.classList.remove('hidden');
    fixTips(reason);
  }
  function hidePop() {
    var el = popEl();
    if (el) el.classList.add('hidden');
    busy = false;
  }

  function fixTips(reason) {
    var tip = $('musicPopTip');
    if (!tip) return;
    if (reason === 'idle') {
      tip.innerHTML = '点点星球自带 <b class="mp-hl">12 首背景音乐</b>，边点边听更带劲。<br />在 <b class="mp-hl">⚙ 设置 → 🎵 背景音乐</b> 里打开，不想听随时关。';
    } else {
      tip.innerHTML = '点点星球自带 <b class="mp-hl">12 首背景音乐</b>，边玩边听。<br />在 <b class="mp-hl">⚙ 设置 → 🎵 背景音乐</b> 里打开，默认是关着的。';
    }
  }

  /* ===================== 打开入口 ===================== */
  /* 打开设置面板，并把「背景音乐」那一行点亮，免得玩家在面板里找不到 */
  function openSettings() {
    var b = $('setBtn');
    if (b) {
      try {
        b.click();
      } catch (e) {}
    }
    var row = $('setMusic');
    if (row) {
      row.classList.remove('hint-on');
      void row.offsetWidth;
      row.classList.add('hint-on');
      setTimeout(function () {
        row.classList.remove('hint-on');
      }, 6000);
    }
  }

  function openMusic() {
    if (global.DDMusic && global.DDMusic.open) {
      try {
        global.DDMusic.open();
        return;
      } catch (e) {}
    }
    openSettings();
  }

  /* ===================== 收尾 ===================== */
  function finish() {
    if (finished) return;
    finished = true;
    write(KEY_DONE, '1');
    hideBanner();
    hidePop();
  }

  /* ===================== 判定：能不能开始提示 ===================== */
  function inGame() {
    if (document.body.classList.contains('locked')) return false;
    var intro = $('intro');
    if (!intro) return true;
    if (intro.classList.contains('hidden')) return true;
    if (intro.style.display === 'none') return true;
    try {
      return getComputedStyle(intro).display === 'none';
    } catch (e) {
      return false;
    }
  }

  /* ===================== 主循环 ===================== */
  function tick() {
    if (finished) return;

    /* 已经放过歌 / 弹满次数 → 永远收工 */
    if (playedAlready()) {
      finish();
      return;
    }
    if (!canHint()) {
      hideBanner();
      hidePop();
      return;
    }
    if (!inGame()) return;

    if (!started) {
      started = true;
      lastAct = now();
      lastPop = now() - POP_GAP_MS; /* 让进游戏那一发不受间隔限制 */
      showBanner();
      clearTimeout(enterTimer);
      enterTimer = setTimeout(function () {
        showPop('enter');
      }, ENTER_POP_MS);
    }

    if (now() - lastAct >= IDLE_MS && now() - lastPop >= POP_GAP_MS) {
      showPop('idle');
    }
  }

  /* ===================== 事件 ===================== */
  function markAct() {
    lastAct = now();
  }

  function bind() {
    /* 玩家一操作就重置空闲计时 */
    ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'].forEach(function (ev) {
      document.addEventListener(ev, markAct, { capture: true, passive: true });
    });

    /* music.js 真的放出声音了：立刻收掉所有提示 */
    document.addEventListener('ddmusicplay', finish);

    /* 顶部高亮条 */
    var bar = bannerEl();
    if (bar) {
      bar.addEventListener('click', function (e) {
        var t = e.target;
        if (t && t.id === 'musicHintX') {
          e.stopPropagation();
          bannerClosed = true;
          hideBanner();
          return;
        }
        hideBanner();
        if (t && t.id === 'musicHintGo') openMusic();
        else openSettings();
      });
    }

    /* 弹窗 */
    var pop = popEl();
    if (pop) {
      pop.addEventListener('click', function (e) {
        if (e.target === pop) {
          hidePop();
          return;
        }
        var t = e.target && e.target.closest ? e.target.closest('button') : null;
        if (!t) return;
        var act = t.id;
        hidePop();
        if (act === 'musicPopGo') openMusic();
      });
    }

    /* 页面切回来时补一次判断 */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) tick();
    });
  }

  function start() {
    if (done() || playedAlready()) return; /* 老玩家早就听过歌，别再烦 */
    bind();
    setInterval(tick, TICK_MS);
    tick();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  /* 暴露少量接口：方便调试，也方便以后别的地方手动指路 */
  global.DDMusicHint = {
    show: showBanner,
    hide: hideBanner,
    pop: showPop,
    finish: finish,
    count: count
  };
})(window);
