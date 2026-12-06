'use strict';
// ---------------------------------------------------------------------------
// 触屏控制层：手机 / 平板的虚拟摇杆与按钮
// 只在触摸设备上启用；桌面键鼠完全不受影响。
// ---------------------------------------------------------------------------
(function () {
  // 加 ?touch=1 可强制启用（桌面调试 / 浏览器检测不准时）
  const forceTouch = /[?&]touch=1\b/.test(location.search);
  const touchy = forceTouch
    || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    || (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
  if (!touchy) return;
  window.__opusTouch = true;

  const CSS = [
    '#tctl{position:fixed;inset:0;z-index:20;display:none;touch-action:none;',
    '-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}',
    '#tctl.on{display:block}',
    '#tlook{position:absolute;inset:0}',
    '#tjoy{position:absolute;left:16px;bottom:16px;width:128px;height:128px;border-radius:50%;',
    'background:rgba(0,0,0,.18);border:2px solid rgba(255,255,255,.4)}',
    '#tjoyk{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;',
    'border-radius:50%;background:rgba(255,255,255,.5);border:2px solid rgba(255,255,255,.85)}',
    '#tbtns{position:absolute;right:12px;bottom:14px;display:grid;grid-template-columns:64px 64px;gap:10px;justify-items:center}',
    '.tb{width:64px;height:64px;border-radius:50%;border:2px solid rgba(255,255,255,.55);',
    'background:rgba(0,0,0,.32);color:#fff;font:20px/1 "Microsoft YaHei",sans-serif;padding:0;',
    'touch-action:none;-webkit-tap-highlight-color:transparent}',
    '.tb.hit{background:rgba(255,255,255,.55);color:#000}',
    '#ttop{position:absolute;left:10px;top:10px;display:flex;gap:8px}',
    '.ts{width:46px;height:46px;border-radius:8px;border:2px solid rgba(255,255,255,.45);',
    'background:rgba(0,0,0,.3);color:#fff;font:15px/1 "Microsoft YaHei",sans-serif;padding:0;',
    'touch-action:none;-webkit-tap-highlight-color:transparent}'
  ].join('');

  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  const root = document.createElement('div');
  root.id = 'tctl';
  root.innerHTML =
    '<div id="tlook"></div>' +
    '<div id="tjoy"><div id="tjoyk"></div></div>' +
    '<div id="tbtns">' +
    '<button class="tb" data-a="sneak">潜</button>' +
    '<button class="tb" data-a="jump">跳</button>' +
    '<button class="tb" data-a="use">放</button>' +
    '<button class="tb" data-a="mine">挖</button>' +
    '</div>' +
    '<div id="ttop">' +
    '<button class="ts" data-a="bag">物</button>' +
    '<button class="ts" data-a="pause">II</button>' +
    '</div>';
  document.body.appendChild(root);

  const G = () => window.game;
  const MOVE = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
  const joy = document.getElementById('tjoy');
  const knob = document.getElementById('tjoyk');
  const look = document.getElementById('tlook');
  const JR = 50;
  let joyPid = -1, lookPid = -1, lx = 0, ly = 0;

  function releaseAll() {
    const g = G();
    if (!g) return;
    for (const k of MOVE) g.keys[k] = false;
    g.keys.Space = false; g.keys.ShiftLeft = false;
    g.mouseBtn[0] = false; g.mouseBtn[2] = false;
    g.sprintToggle = false;
    joyPid = -1; lookPid = -1;
    knob.style.transform = '';
    for (const b of root.querySelectorAll('.tb')) b.classList.remove('hit');
  }

  // --- 虚拟摇杆（左下）---
  function joyMove(e) {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    if (d > JR) { dx = dx / d * JR; dy = dy / d * JR; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    const g = G(); if (!g) return;
    const nx = dx / JR, ny = dy / JR, t = 0.3;
    g.keys.KeyW = ny < -t; g.keys.KeyS = ny > t;
    g.keys.KeyA = nx < -t; g.keys.KeyD = nx > t;
    g.sprintToggle = Math.hypot(nx, ny) > 0.93 && ny < -0.3;
  }
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (joyPid !== -1) return;
    joyPid = e.pointerId;
    try { joy.setPointerCapture(e.pointerId); } catch (err) { }
    joyMove(e);
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPid) return;
    e.preventDefault(); joyMove(e);
  });
  const joyEnd = (e) => {
    if (e.pointerId !== joyPid) return;
    joyPid = -1;
    knob.style.transform = '';
    const g = G(); if (!g) return;
    for (const k of MOVE) g.keys[k] = false;
    g.sprintToggle = false;
  };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);

  // --- 拖拽转视角（屏幕其余部分）---
  look.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (lookPid !== -1) return;
    lookPid = e.pointerId; lx = e.clientX; ly = e.clientY;
    try { look.setPointerCapture(e.pointerId); } catch (err) { }
  });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookPid) return;
    e.preventDefault();
    const g = G();
    if (!g || !g.player || g.state !== 'play' || g.ui.screen) return;
    const s = (g.settings.sens * 0.006 + 0.0006) * 1.6;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    g.player.yaw -= dx * s;
    g.player.pitch = clamp(g.player.pitch - dy * s, -Math.PI / 2 + 0.001, Math.PI / 2 - 0.001);
  });
  const lookEnd = (e) => { if (e.pointerId === lookPid) lookPid = -1; };
  look.addEventListener('pointerup', lookEnd);
  look.addEventListener('pointercancel', lookEnd);

  // --- 动作按钮 ---
  function press(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: code, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: code, bubbles: true }));
  }
  for (const btn of root.querySelectorAll('[data-a]')) {
    const a = btn.dataset.a;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { if (window.Sound) Sound.init(); } catch (err) { }
      const g = G(); if (!g) return;
      if (a === 'bag') { press('KeyE'); return; }
      if (a === 'pause') { press('Escape'); return; }
      btn.classList.add('hit');
      g.lastTap = g.lastTap || {};
      if (a === 'jump') {
        const now = performance.now();
        if (g.mode === 'creative' && now - (g.lastTap.space || 0) < 300) {
          g.player.flying = !g.player.flying; g.player.vel[1] = 0; g.lastTap.space = 0;
        } else g.lastTap.space = now;
        g.keys.Space = true;
      } else if (a === 'sneak') g.keys.ShiftLeft = true;
      else if (a === 'mine') {
        g.mouseBtn[0] = true; g.mouseClicked0 = true;
        if (g.attackCd > 0) g.attackCd = 0;
        if (!g.targetEntity && !g.target) g.player.swingT = 6;
      } else if (a === 'use') { g.mouseBtn[2] = true; g.useCd = 0; }
    });
    const up = (e) => {
      if (e) e.preventDefault();
      btn.classList.remove('hit');
      const g = G(); if (!g) return;
      if (a === 'jump') g.keys.Space = false;
      else if (a === 'sneak') g.keys.ShiftLeft = false;
      else if (a === 'mine') g.mouseBtn[0] = false;
      else if (a === 'use') g.mouseBtn[2] = false;
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // --- 首次进入游戏时尝试全屏 ---
  let fsDone = false;
  root.addEventListener('pointerdown', () => {
    const g = G();
    if (fsDone || !g || g.state !== 'play') return;
    fsDone = true;
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      try {
        const p = document.documentElement.requestFullscreen();
        if (p && p.catch) p.catch(function () { });
      } catch (err) { }
    }
  }, true);

  // --- 只在游戏内显示，打开界面时让位给原有 UI ---
  let on = false;
  (function sync() {
    const g = G();
    if (g) {
      const want = g.state === 'play' && !g.ui.screen;
      if (want !== on) {
        on = want;
        root.classList.toggle('on', want);
        if (!want) releaseAll();
      }
    }
    requestAnimationFrame(sync);
  })();
})();
