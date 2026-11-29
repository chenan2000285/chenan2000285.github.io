// 主循环 + 渲染 + 合成逻辑
(function () {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');

  const FIXED_DT = 1000 / 60; // 物理永远 60Hz
  const MAX_STEPS = 3;        // 单帧最多补 3 步，防追帧雪崩

  let dpr = 1, cw = 0, ch = 0, k = 1, ox = 0, oy = 0;
  let acc = 0;
  let last = performance.now();
  let score = 0;
  let best = 0;
  let lastDrop = 0;
  let mergeQueue = [];

  try { best = parseInt(localStorage.getItem('jelly_best') || '0', 10) || 0; } catch (e) { best = 0; }

  // ---------- 尺寸与高分屏 ----------
  function resize() {
    // dpr 封顶 2：3x 屏按 3 倍填充等于多画一倍像素，手机上纯属浪费
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth;
    ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    k = Math.min(cw / WORLD_W, ch / WORLD_H);
    ox = (cw - WORLD_W * k) / 2;
    oy = (ch - WORLD_H * k) / 2;
    paintBackdrop();
  }

  // 整屏背景只画一次到离屏 canvas，之后每帧一次 drawImage
  let backdrop = null;
  function paintBackdrop() {
    backdrop = document.createElement('canvas');
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const b = backdrop.getContext('2d');
    const g = b.createLinearGradient(0, 0, 0, backdrop.height);
    g.addColorStop(0, '#0b0e1c');
    g.addColorStop(1, '#170f2b');
    b.fillStyle = g;
    b.fillRect(0, 0, backdrop.width, backdrop.height);
  }

  // 场地背景（逻辑 360x640 的位图，缩放绘制）
  const WORLD_BG = document.createElement('canvas');
  WORLD_BG.width = WORLD_W;
  WORLD_BG.height = WORLD_H;
  (function paintWorld() {
    const b = WORLD_BG.getContext('2d');
    const g = b.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, '#151d3a');
    g.addColorStop(1, '#0a0e1e');
    b.fillStyle = g;
    b.fillRect(0, 0, WORLD_W, WORLD_H);
  })();

  // ---------- 分数 ----------
  function addScore(n) {
    score += n;
    scoreEl.textContent = score;
    if (score > best) {
      best = score;
      bestEl.textContent = best;
      try { localStorage.setItem('jelly_best', String(best)); } catch (e) {}
    }
  }

  // ---------- 碰撞 → 登记合并 ----------
  // collisionStart 里只做登记，不直接改世界：一次碰撞会触发两个 pair（A→B、B→A），
  // 靠 isMerging 标记 + 主循环统一处理，才不会被合成两次
  Events.on(engine, 'collisionStart', function (e) {
    const pairs = e.pairs;
    for (let i = 0; i < pairs.length; i++) {
      const A = pairs[i].bodyA.blob;
      const B = pairs[i].bodyB.blob;
      if (!A || !B || A === B) continue;
      if (A.dead || B.dead || A.isMerging || B.isMerging) continue;

      // 撞墙/落地：播弹跳声，音量按速度
      const va = pairs[i].bodyA.velocity;
      const sp = Math.abs(va.x) + Math.abs(va.y);
      if (!A.isMerging && sp > 3) {
        Sfx.play('bounce', { rate: 1.4 - A.level * 0.08, vol: Math.min(0.5, sp * 0.05) });
      }

      if (A.level !== B.level) continue;
      if (A.level >= MAX_LEVEL) continue;

      A.isMerging = true;
      B.isMerging = true;
      mergeQueue.push(A, B);
    }
  });

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function processMerges() {
    if (mergeQueue.length === 0) return;
    const q = mergeQueue;
    mergeQueue = [];

    for (let i = 0; i < q.length; i += 2) {
      const a = q[i];
      const b = q[i + 1];
      if (a.dead || b.dead) continue; // 本批里已被别的对消耗掉了

      const ca = blobCenter(a);
      const cb = blobCenter(b);
      const mx = (ca.x + cb.x) * 0.5;
      const my = (ca.y + cb.y) * 0.5;
      const nextLevel = a.level + 1;
      const nr = BLOB_LEVELS[nextLevel].r;

      // 往场地中心方向偏几像素，避免新果冻卡在原地两个球的缝隙里
      const dx = (WORLD_W * 0.5 - mx) * 0.02;
      const dy = (WORLD_H * 0.5 - my) * 0.02;
      const px = clamp(mx + dx, nr + 4, WORLD_W - nr - 4);
      const py = clamp(my + dy, nr + 4, WORLD_H - nr - 4);

      blobPool.release(a);
      blobPool.release(b);

      const nb = blobPool.acquire(nextLevel, px, py);
      // 幽灵 3 个物理帧：这期间不碰撞，避免新球生成在堆里被挤爆
      nb.ghostFrames = 3;
      setGhost(nb, true);

      addScore(Math.pow(2, nextLevel + 1));
      Particles.spawn(mx, my, nb.glow, 16, 4);
      Shake.add(3 + nextLevel * 1.2);
      Sfx.play('merge', { rate: 0.8 + nextLevel * 0.04 });
      if (nextLevel === MAX_LEVEL) Sfx.play('pop', { vol: 0.5 });
    }
  }

  // 幽灵帧跟着物理 tick 走，绝不用 setTimeout
  function tickGhosts() {
    for (const blob of activeBlobs) {
      if (blob.ghostFrames > 0) {
        blob.ghostFrames--;
        if (blob.ghostFrames === 0) setGhost(blob, false);
      }
    }
  }

  // ---------- 渲染 ----------
  const P = []; // 复用数组，每帧不新建

  function drawBlob(blob) {
    const beads = blob.beads;
    P.length = 0;
    // 16 个珠子隔一个取一个 → 8 个控制点，肉眼无差别，计算量砍半
    for (let i = 0; i < BEAD_COUNT; i += 2) {
      P.push(beads[i].position.x, beads[i].position.y);
    }
    const n = P.length / 2;

    ctx.beginPath();
    ctx.moveTo(P[0], P[1]);
    for (let i = 0; i < n; i++) {
      const i0 = ((i - 1 + n) % n) * 2;
      const i1 = i * 2;
      const i2 = ((i + 1) % n) * 2;
      const i3 = ((i + 2) % n) * 2;
      // Catmull-Rom → 三次贝塞尔
      const c1x = P[i1] + (P[i2] - P[i0]) / 6;
      const c1y = P[i1 + 1] + (P[i2 + 1] - P[i0 + 1]) / 6;
      const c2x = P[i2] - (P[i3] - P[i1]) / 6;
      const c2y = P[i2 + 1] - (P[i3 + 1] - P[i1 + 1]) / 6;
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, P[i2], P[i2 + 1]);
    }
    ctx.closePath();

    const c = blobCenter(blob);
    const R = blob.radius;

    const g = ctx.createRadialGradient(
      c.x - R * 0.28, c.y - R * 0.34, R * 0.05,
      c.x, c.y, R * 1.12
    );
    g.addColorStop(0, blob.glow);
    g.addColorStop(0.55, blob.color);
    g.addColorStop(1, blob.color);

    ctx.globalAlpha = blob.ghostFrames > 0 ? 0.5 : 1;
    ctx.fillStyle = g;
    ctx.fill();

    // 内发光：描一道浅色边，比 shadowBlur 便宜得多
    ctx.globalAlpha *= 0.45;
    ctx.strokeStyle = blob.glow;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 数字
    const label = String(Math.pow(2, blob.level + 1));
    ctx.font = 'bold ' + Math.round(R * 0.6) + 'px -apple-system, "PingFang SC", "Helvetica Neue", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8,12,26,0.75)';
    ctx.fillText(label, c.x, c.y + 1);
  }

  function render() {
    // 背景：物理像素对齐，不做变换
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(backdrop, 0, 0);

    // 世界：按 dpr + 等比缩放 + 居中。用 setTransform 而不是 scale，避免反复累积
    ctx.setTransform(dpr * k, 0, 0, dpr * k, ox * dpr, oy * dpr);

    const s = Shake.offset();
    if (s.x || s.y) ctx.translate(s.x, s.y);

    ctx.drawImage(WORLD_BG, 0, 0);

    for (const blob of activeBlobs) drawBlob(blob);
    Particles.draw(ctx);
  }

  // ---------- 主循环 ----------
  function step() {
    Engine.update(engine, FIXED_DT);
    processMerges();
    tickGhosts();
    Particles.update();
    Shake.update();
  }

  function loop(now) {
    requestAnimationFrame(loop);

    // 切后台回来时 now-last 可能是好几秒，必须钳制
    let dt = Math.min(now - last, 100);
    last = now;
    acc += dt;

    let steps = 0;
    while (acc >= FIXED_DT && steps < MAX_STEPS) {
      step();
      acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0; // 追不上宁可慢放，也不要雪崩

    render();
  }

  // ---------- 交互 ----------
  // 同屏上限：球太多时物理和渲染都会变慢，超了就把最小的那颗炸掉
  const MAX_ACTIVE = 22;

  function pruneIfNeeded() {
    if (activeBlobs.size < MAX_ACTIVE) return;
    let victim = null;
    for (const b of activeBlobs) {
      if (!victim || b.level < victim.level) victim = b;
    }
    if (victim) {
      Particles.spawn(victim.x, victim.y, victim.glow, 8, 2);
      blobPool.release(victim);
    }
  }

  function dropOne() {
    Sfx.unlock();
    const now = performance.now();
    if (now - lastDrop < 260) return; // 防连点
    lastDrop = now;
    pruneIfNeeded();

    const level = Math.random() < 0.6 ? 0 : 1;
    const R = BLOB_LEVELS[level].r;
    const x = R + 18 + Math.random() * (WORLD_W - R * 2 - 36);
    blobPool.acquire(level, x, 48);
    Sfx.play('drop', { vol: 0.55 });
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    dropOne();
  }, { passive: false });

  document.getElementById('drop').addEventListener('click', function (e) {
    e.stopPropagation();
    dropOne();
  });

  function reset() {
    for (const blob of Array.from(activeBlobs)) blobPool.release(blob);
    Particles.clear();
    score = 0;
    scoreEl.textContent = '0';
    seed();
  }
  document.getElementById('reset').addEventListener('click', function (e) {
    e.stopPropagation();
    reset();
  });

  // ---------- 启动 ----------
  function seed() {
    blobPool.acquire(0, 110, 200);
    blobPool.acquire(1, 250, 200);
    blobPool.acquire(0, 180, 120);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });

  resize();
  scoreEl.textContent = '0';
  bestEl.textContent = best;
  seed();
  requestAnimationFrame(loop);
})();
