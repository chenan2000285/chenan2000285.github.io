/* 点点星球 · 小游戏合集（v2.2.00）
   俄罗斯方块 / 跳一跳 / 小恐龙 / 消消乐
   挂在 window.MINIGAMES，主站「小游戏」面板和独立合集页共用一套代码。

   用法：
     const inst = MINIGAMES.start('tetris', bodyEl, {
       onEnd(ops) { return { score, ops, best, rew }; }, // 主站负责结算
       onRestart() { ... },   // 「再来一局」时主站重新扣次数
       onQuit() { ... }       // 「退出」
     });
     inst.destroy();
*/
(function () {
  'use strict';

  var GAME_LIST = [
    {
      id: 'tetris',
      name: '俄罗斯方块',
      icon: '🧱',
      h: 402,
      desc: '经典 Game Boy 手感：七种方块、消行加速，堆到顶就结束。'
    },
    {
      id: 'jump',
      name: '跳一跳',
      icon: '🐸',
      h: 330,
      desc: '按住蓄力、松手起跳，落在方块正中间有额外分。'
    },
    {
      id: 'dino',
      name: '小恐龙',
      icon: '🦖',
      h: 286,
      desc: '点屏幕跳过仙人掌，飞鸟来了别跳，越跑越快。'
    },
    {
      id: 'match3',
      name: '消消乐',
      icon: '🍬',
      h: 396,
      desc: '交换相邻两颗糖果，三个以上连成一线就消除，30 步为限。'
    }
  ];

  /* ---------------- 通用小工具 ---------------- */
  function el(cls, tag) {
    var d = document.createElement(tag || 'div');
    if (cls) d.className = cls;
    return d;
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function rnd(n) {
    return Math.floor(Math.random() * n);
  }
  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /* ---------------- 音效：WebAudio 现场合成，遵守站点静音开关 ---------------- */
  var AC = null;
  function muted() {
    try {
      return localStorage.getItem('aiweb.sfx.mute') === '1';
    } catch (e) {
      return false;
    }
  }
  function tone(freq, dur, type, vol, freq2) {
    if (muted()) return;
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      if (!AC) AC = new C();
      if (AC.state === 'suspended') AC.resume();
      var o = AC.createOscillator();
      var g = AC.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, AC.currentTime);
      if (freq2) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq2), AC.currentTime + dur);
      g.gain.setValueAtTime(Math.max(0.0001, vol || 0.04), AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
      o.connect(g);
      g.connect(AC.destination);
      o.start();
      o.stop(AC.currentTime + dur + 0.03);
    } catch (e) {}
  }
  var SFX = {
    jump: function () {
      tone(430, 0.09, 'square', 0.045, 720);
    },
    land: function () {
      tone(170, 0.06, 'square', 0.035);
    },
    rotate: function () {
      tone(620, 0.04, 'square', 0.028);
    },
    line: function () {
      tone(700, 0.1, 'square', 0.045, 1050);
      setTimeout(function () {
        tone(1050, 0.12, 'square', 0.04, 1400);
      }, 70);
    },
    move: function () {
      tone(260, 0.035, 'square', 0.022);
    },
    clear: function () {
      tone(880, 0.09, 'sine', 0.04, 1320);
    },
    perfect: function () {
      tone(900, 0.08, 'sine', 0.05, 1350);
      setTimeout(function () {
        tone(1350, 0.1, 'sine', 0.04);
      }, 70);
    },
    over: function () {
      tone(320, 0.32, 'sawtooth', 0.045, 90);
    },
    tick: function () {
      tone(1200, 0.03, 'square', 0.015);
    }
  };

  /* ---------------- 画布 ---------------- */
  function makeCanvas(stage, w, h) {
    var c = document.createElement('canvas');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    c.style.display = 'block';
    c.style.touchAction = 'none';
    var ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage.appendChild(c);
    return { c: c, ctx: ctx, w: w, h: h };
  }

  /* 统一封装 requestAnimationFrame 循环，destroy 时一定停掉 */
  function rafLoop(fn) {
    var alive = true;
    var id = 0;
    function frame(t) {
      if (!alive) return;
      fn(t);
      id = requestAnimationFrame(frame);
    }
    id = requestAnimationFrame(frame);
    return {
      stop: function () {
        alive = false;
        cancelAnimationFrame(id);
      }
    };
  }

  /* ============================================================
     1. 俄罗斯方块（Game Boy 风格）
     ============================================================ */
  function createTetris(stage, api, H) {
    var COLS = 10;
    var ROWS = 18;
    var W = stage.clientWidth || 320;
    var padX = 8;
    var btnH = 54;
    var cell = Math.min(Math.floor((W - padX * 2) / COLS), Math.floor((H - btnH - 6) / ROWS));
    var boardW = cell * COLS;
    var boardH = cell * ROWS;
    var originX = Math.round((W - boardW) / 2);
    var originY = 2;

    var cv = makeCanvas(stage, boardW, boardH + 2);
    cv.c.style.margin = '2px auto 0';
    cv.c.style.background = '#0a0e1a';
    cv.c.style.borderRadius = '4px';
    cv.c.style.boxShadow = '0 0 0 1px rgba(255,255,255,.08)';
    var ctx = cv.ctx;

    /* 按钮行 */
    var bar = el('tetris-bar');
    bar.style.cssText =
      'position:absolute;left:0;right:0;bottom:6px;display:flex;gap:6px;justify-content:center;padding:0 8px;';
    function mkBtn(label, fn, w) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'flex:0 0 ' +
        (w || 46) +
        'px;height:42px;border-radius:10px;border:1px solid rgba(255,255,255,.18);' +
        'background:rgba(255,255,255,.08);color:#d8f5a0;font-size:17px;font-weight:700;line-height:1;' +
        'touch-action:none;user-select:none;';
      b.addEventListener('click', function (e) {
        e.preventDefault();
        fn();
      });
      bar.appendChild(b);
      return b;
    }
    mkBtn('◀', function () {
      move(-1);
    });
    mkBtn('▶', function () {
      move(1);
    });
    mkBtn('⟳', function () {
      rotate();
    });
    mkBtn('▼', function () {
      softDrop();
    });
    mkBtn('⤓', function () {
      hardDrop();
    }, 52);
    stage.appendChild(bar);

    /* 形状 */
    var SHAPES = {
      I: [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      J: [
        [1, 0, 0],
        [1, 1, 1],
        [0, 0, 0]
      ],
      L: [
        [0, 0, 1],
        [1, 1, 1],
        [0, 0, 0]
      ],
      O: [
        [1, 1],
        [1, 1]
      ],
      S: [
        [0, 1, 1],
        [1, 1, 0],
        [0, 0, 0]
      ],
      T: [
        [0, 1, 0],
        [1, 1, 1],
        [0, 0, 0]
      ],
      Z: [
        [1, 1, 0],
        [0, 1, 1],
        [0, 0, 0]
      ]
    };
    var BAG = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];

    var grid = [];
    for (var y = 0; y < ROWS; y++) {
      grid.push([]);
      for (var x = 0; x < COLS; x++) grid[y].push(0);
    }

    var bag = [];
    function nextType() {
      if (!bag.length) {
        bag = BAG.slice();
        for (var i = bag.length - 1; i > 0; i--) {
          var j = rnd(i + 1);
          var t = bag[i];
          bag[i] = bag[j];
          bag[j] = t;
        }
      }
      return bag.pop();
    }

    var cur = null;
    var nextTypeVal = nextType();
    var dropMs = 700;
    var dropAcc = 0;
    var lastTs = 0;
    var lines = 0;
    var level = 1;
    var score = 0;
    var dead = false;

    function spawn() {
      var type = nextTypeVal;
      nextTypeVal = nextType();
      var m = SHAPES[type].map(function (r) {
        return r.slice();
      });
      cur = {
        m: m,
        x: Math.floor((COLS - m[0].length) / 2),
        y: -1
      };
      if (collide(cur.m, cur.x, cur.y)) {
        dead = true;
        SFX.over();
        api.end();
        return false;
      }
      return true;
    }

    function collide(m, px, py) {
      for (var y = 0; y < m.length; y++) {
        for (var x = 0; x < m[y].length; x++) {
          if (!m[y][x]) continue;
          var gx = px + x;
          var gy = py + y;
          if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
          if (gy >= 0 && grid[gy][gx]) return true;
        }
      }
      return false;
    }

    function move(dir) {
      if (dead || !cur) return;
      if (!collide(cur.m, cur.x + dir, cur.y)) {
        cur.x += dir;
        SFX.move();
      }
    }

    function rotate() {
      if (dead || !cur) return;
      var m = cur.m;
      var n = m.length;
      var r = [];
      for (var y = 0; y < n; y++) {
        r.push([]);
        for (var x = 0; x < n; x++) r[y].push(m[n - 1 - x][y]);
      }
      var kicks = [0, -1, 1, -2, 2];
      for (var k = 0; k < kicks.length; k++) {
        if (!collide(r, cur.x + kicks[k], cur.y)) {
          cur.m = r;
          cur.x += kicks[k];
          SFX.rotate();
          return;
        }
      }
    }

    function lock() {
      for (var y = 0; y < cur.m.length; y++) {
        for (var x = 0; x < cur.m[y].length; x++) {
          if (!cur.m[y][x]) continue;
          var gy = cur.y + y;
          var gx = cur.x + x;
          if (gy < 0) continue;
          grid[gy][gx] = 1;
        }
      }
      api.addOps(1);
      clearLines();
      if (!dead) spawn();
    }

    function clearLines() {
      var cleared = 0;
      for (var y = ROWS - 1; y >= 0; y--) {
        var full = true;
        for (var x = 0; x < COLS; x++) {
          if (!grid[y][x]) {
            full = false;
            break;
          }
        }
        if (!full) continue;
        cleared++;
        grid.splice(y, 1);
        var row = [];
        for (var i = 0; i < COLS; i++) row.push(0);
        grid.unshift(row);
        y++;
      }
      if (!cleared) return;
      lines += cleared;
      var table = [0, 40, 100, 300, 1200];
      score += table[Math.min(4, cleared)] * level;
      api.addOps(cleared * 10);
      SFX.line();
      var nl = 1 + Math.floor(lines / 10);
      if (nl !== level) {
        level = nl;
        dropMs = Math.max(110, 700 - (level - 1) * 55);
      }
      api.setHint('LV ' + level + ' · ' + lines + ' 行');
    }

    function softDrop() {
      if (dead || !cur) return;
      if (!collide(cur.m, cur.x, cur.y + 1)) {
        cur.y++;
        api.addOps(1);
        dropAcc = 0;
      } else {
        lock();
      }
    }

    function hardDrop() {
      if (dead || !cur) return;
      var n = 0;
      while (!collide(cur.m, cur.x, cur.y + 1)) {
        cur.y++;
        n++;
      }
      api.addOps(n + 2);
      dropAcc = 0;
      lock();
    }

    function draw() {
      /* 棋盘底 */
      ctx.fillStyle = '#0a0e1a';
      ctx.fillRect(0, 0, boardW, boardH);
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.lineWidth = 1;
      for (var i = 1; i < COLS; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cell + 0.5, 0);
        ctx.lineTo(i * cell + 0.5, boardH);
        ctx.stroke();
      }
      for (var j = 1; j < ROWS; j++) {
        ctx.beginPath();
        ctx.moveTo(0, j * cell + 0.5);
        ctx.lineTo(boardW, j * cell + 0.5);
        ctx.stroke();
      }
      /* 已落方块 */
      for (var y = 0; y < ROWS; y++) {
        for (var x = 0; x < COLS; x++) {
          if (grid[y][x]) drawCell(x, y);
        }
      }
      /* 幽灵 */
      if (cur && !dead) {
        var gy = cur.y;
        while (!collide(cur.m, cur.x, gy + 1)) gy++;
        ctx.globalAlpha = 0.18;
        for (var yy = 0; yy < cur.m.length; yy++) {
          for (var xx = 0; xx < cur.m[yy].length; xx++) {
            if (cur.m[yy][xx] && gy + yy >= 0) drawCell(cur.x + xx, gy + yy);
          }
        }
        ctx.globalAlpha = 1;
        /* 当前方块 */
        for (var y2 = 0; y2 < cur.m.length; y2++) {
          for (var x2 = 0; x2 < cur.m[y2].length; x2++) {
            if (cur.m[y2][x2] && cur.y + y2 >= 0) drawCell(cur.x + x2, cur.y + y2);
          }
        }
      }
      /* 顶部提示移到 HUD，画布内不再重复画 */
    }

    function drawCell(x, y) {
      var px = x * cell;
      var py = y * cell;
      ctx.fillStyle = '#5b8cff';
      ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
      ctx.fillStyle = '#a8c4ff';
      ctx.fillRect(px + 2, py + 2, cell - 5, cell - 5);
    }

    var loop = rafLoop(function (ts) {
      if (!lastTs) lastTs = ts;
      var dt = Math.min(80, ts - lastTs);
      lastTs = ts;
      if (!dead) {
        dropAcc += dt;
        if (dropAcc >= dropMs) {
          dropAcc = 0;
          if (!collide(cur.m, cur.x, cur.y + 1)) cur.y++;
          else lock();
        }
      }
      draw();
    });

    function onKey(e) {
      if (dead) return;
      var k = e.key;
      if (k === 'ArrowLeft') {
        e.preventDefault();
        move(-1);
      } else if (k === 'ArrowRight') {
        e.preventDefault();
        move(1);
      } else if (k === 'ArrowUp') {
        e.preventDefault();
        rotate();
      } else if (k === 'ArrowDown') {
        e.preventDefault();
        softDrop();
      } else if (k === ' ') {
        e.preventDefault();
        hardDrop();
      }
    }
    document.addEventListener('keydown', onKey);

    api.setHint('LV 1 · 0 行');
    spawn();
    draw();

    return {
      destroy: function () {
        loop.stop();
        document.removeEventListener('keydown', onKey);
      }
    };
  }

  /* ============================================================
     2. 跳一跳
     ============================================================ */
  function createJump(stage, api, H) {
    var W = stage.clientWidth || 320;
    var cv = makeCanvas(stage, W, H);
    var ctx = cv.ctx;
    var GROUND = H - 42;
    var PH = 14; /* 平台厚度 */

    var platforms = [];
    var curIdx = 0;
    var px = 0; /* 玩家世界坐标 */
    var py = 0;
    var jumping = false;
    var jumpT = 0;
    var jumpDur = 0.42;
    var fromX = 0;
    var toX = 0;
    var fromY = 0;
    var toY = 0;
    var charging = false;
    var power = 0;
    var chargeStart = 0;
    var camX = 0;
    var dead = false;
    var combo = 0;
    var maxCombo = 0;

    function makePlatform(x, w) {
      return { x: x, w: w };
    }

    /* 初始三个平台 */
    platforms.push(makePlatform(0, 70));
    px = 35;
    py = GROUND;
    var gx = 70;
    for (var i = 0; i < 4; i++) {
      var w = 40 + rnd(36);
      gx += 55 + rnd(85);
      platforms.push(makePlatform(gx, w));
    }

    function startCharge() {
      if (dead || jumping) return;
      charging = true;
      power = 0;
      chargeStart = performance.now();
    }

    function releaseJump() {
      if (!charging || dead) return;
      charging = false;
      var dist = 26 + power * 168;
      var tgt = px + dist;
      var land = null;
      for (var i = 0; i < platforms.length; i++) {
        var p = platforms[i];
        if (tgt >= p.x - 2 && tgt <= p.x + p.w + 2) {
          land = p;
          break;
        }
      }
      if (tgt < px) tgt = px + 20;
      jumping = true;
      jumpT = 0;
      jumpDur = 0.34 + power * 0.24;
      fromX = px;
      toX = tgt;
      fromY = py;
      toY = land ? GROUND : GROUND + 130;
      api.addOps(1); // 起跳即记一次操作，跳空了也不至于 0 分
      if (land) {
        var center = land.x + land.w / 2;
        var off = Math.abs(tgt - center);
        var perfect = off <= 7;
        if (perfect) {
          combo++;
          if (combo > maxCombo) maxCombo = combo;
          api.addOps(2);
          SFX.perfect();
        } else {
          combo = 0;
          SFX.land();
        }
        api.setHint(perfect ? '完美！连击 ' + combo : '落在 ' + Math.round(off) + 'px 外');
        curIdx = platforms.indexOf(land);
      } else {
        combo = 0;
        SFX.over();
      }
      /* 补新平台 */
      while (platforms.length - curIdx < 5) {
        var last = platforms[platforms.length - 1];
        var nw = 40 + rnd(36);
        platforms.push(makePlatform(last.x + last.w + 55 + rnd(85), nw));
      }
    }

    function update(dt) {
      if (dead) return;
      if (charging) {
        var held = (performance.now() - chargeStart) / 1000;
        power = clamp(held / 0.85, 0, 1);
      }
      if (jumping) {
        jumpT += dt;
        var t = clamp(jumpT / jumpDur, 0, 1);
        px = fromX + (toX - fromX) * t;
        py = fromY + (toY - fromY) * t - Math.sin(Math.PI * t) * 62;
        if (t >= 1) {
          jumping = false;
          /* 判定已经在起跳时完成；这里只处理掉下去 */
          if (py > GROUND + 60) {
            dead = true;
            api.end();
          } else {
            py = GROUND;
            var on = null;
            for (var j = 0; j < platforms.length; j++) {
              var q = platforms[j];
              if (px >= q.x - 3 && px <= q.x + q.w + 3) {
                on = q;
                break;
              }
            }
            if (!on) {
              dead = true;
              api.end();
            } else {
              curIdx = platforms.indexOf(on);
            }
          }
        }
      }
      /* 相机 */
      var target = px - W * 0.32;
      camX += (target - camX) * Math.min(1, dt * 8);
    }

    function draw() {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0b1226');
      g.addColorStop(1, '#1a1230');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      /* 星点 */
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      for (var s = 0; s < 26; s++) {
        var sx = ((s * 97) % W) - ((camX * 0.15) % W);
        var sy = (s * 53) % (GROUND - 40);
        ctx.fillRect(sx < 0 ? sx + W : sx, sy, 1.5, 1.5);
      }

      /* 平台 */
      for (var i = 0; i < platforms.length; i++) {
        var p = platforms[i];
        var x = p.x - camX;
        if (x > W + 40 || x + p.w < -40) continue;
        ctx.fillStyle = '#2b3a63';
        ctx.fillRect(x, GROUND, p.w, PH);
        ctx.fillStyle = '#4a6fa8';
        ctx.fillRect(x, GROUND, p.w, 4);
        ctx.fillStyle = 'rgba(120,180,255,.18)';
        ctx.fillRect(x + 4, GROUND + 4, p.w - 8, 2);
      }

      /* 蓄力条 */
      if (charging) {
        ctx.fillStyle = 'rgba(255,255,255,.15)';
        ctx.fillRect(W / 2 - 60, 14, 120, 8);
        ctx.fillStyle = '#ffd257';
        ctx.fillRect(W / 2 - 60, 14, 120 * power, 8);
      }

      /* 玩家 */
      var sx = px - camX;
      var r = 11;
      ctx.save();
      ctx.shadowColor = '#7fd0ff';
      ctx.shadowBlur = 16;
      var pg = ctx.createRadialGradient(sx - 3, py - 3, 2, sx, py, r);
      pg.addColorStop(0, '#eaf8ff');
      pg.addColorStop(1, '#59a8e8');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(sx, py - r, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      /* 连击 */
      if (combo > 1) {
        ctx.fillStyle = '#ffd257';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('连击 ' + combo, W / 2, 40);
      }
    }

    var last = 0;
    var loop = rafLoop(function (ts) {
      if (!last) last = ts;
      var dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      update(dt);
      draw();
    });

    function onDown(e) {
      e.preventDefault();
      startCharge();
    }
    function onUp(e) {
      e.preventDefault();
      releaseJump();
    }
    cv.c.addEventListener('pointerdown', onDown);
    cv.c.addEventListener('pointerup', onUp);
    cv.c.addEventListener('pointercancel', function () {
      if (charging) releaseJump();
    });
    var onKey = function (e) {
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (!charging) startCharge();
      }
    };
    var onKeyUp = function (e) {
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        releaseJump();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);

    api.setHint('按住蓄力，松手起跳');
    return {
      destroy: function () {
        loop.stop();
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('keyup', onKeyUp);
      }
    };
  }

  /* ============================================================
     3. 小恐龙
     ============================================================ */
  function createDino(stage, api, H) {
    var W = stage.clientWidth || 320;
    var cv = makeCanvas(stage, W, H);
    var ctx = cv.ctx;
    var GROUND = H - 34;

    var dino = { x: 42, y: 0, vy: 0, onGround: true, h: 30, w: 30 };
    var obstacles = [];
    var speed = 190;
    var dist = 0;
    var spawnIn = 0.9;
    var dead = false;
    var passed = 0;
    var distOps = 0;
    var last = 0;
    var t = 0;
    var leg = 0;

    function jump() {
      if (dead) return;
      if (dino.onGround) {
        dino.vy = -560;
        dino.onGround = false;
        SFX.jump();
      }
    }

    function spawn() {
      var bird = Math.random() < 0.22 && dist > 600;
      var o;
      if (bird) {
        o = {
          x: W + 20,
          y: GROUND - (46 + rnd(24)),
          w: 30,
          h: 18,
          bird: true,
          scored: false
        };
      } else {
        var hh = 24 + rnd(20);
        o = {
          x: W + 20,
          y: GROUND - hh,
          w: 16 + rnd(10),
          h: hh,
          bird: false,
          scored: false
        };
      }
      obstacles.push(o);
    }

    function update(dt) {
      if (dead) return;
      t += dt;
      leg += dt;
      dist += speed * dt;
      speed = 190 + Math.min(220, dist / 40);
      /* 跑得远也有分：每 400 距离记一次操作 */
      var dOps = Math.floor(dist / 400);
      if (dOps > distOps) {
        distOps = dOps;
        api.addOps(1);
      }

      /* 恐龙物理 */
      dino.vy += 1600 * dt;
      dino.y += dino.vy * dt;
      if (dino.y > 0) {
        dino.y = 0;
        dino.vy = 0;
        if (!dino.onGround) SFX.land();
        dino.onGround = true;
      }

      spawnIn -= dt;
      if (spawnIn <= 0) {
        spawn();
        var gap = Math.max(0.62, 1.15 - dist / 4200);
        spawnIn = gap + Math.random() * 0.42;
      }

      var dx = dino.x;
      var dyTop = GROUND - dino.h + dino.y;
      for (var i = obstacles.length - 1; i >= 0; i--) {
        var o = obstacles[i];
        o.x -= speed * dt;
        if (!o.scored && o.x + o.w < dx) {
          o.scored = true;
          passed += 1;
          api.addOps(1);
          if (passed % 5 === 0) SFX.tick();
        }
        if (o.x + o.w < -40) {
          obstacles.splice(i, 1);
          continue;
        }
        /* 碰撞盒都放宽一点，手感更宽容 */
        var hit =
          dx + 22 > o.x + 2 && dx + 4 < o.x + o.w - 2 && dyTop + dino.h > o.y + 3 && dyTop + 4 < o.y + o.h - 2;
        if (hit) {
          dead = true;
          SFX.over();
          api.end();
          return;
        }
      }
    }

    function draw() {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0d1020');
      g.addColorStop(1, '#1c1830');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      /* 远山 */
      ctx.fillStyle = 'rgba(70,90,140,.18)';
      for (var m = 0; m < 4; m++) {
        var mx = ((m * 140 - (dist * 0.12) % 560) + 560) % 560 - 60;
        ctx.beginPath();
        ctx.moveTo(mx, GROUND);
        ctx.lineTo(mx + 70, GROUND - 90);
        ctx.lineTo(mx + 140, GROUND);
        ctx.closePath();
        ctx.fill();
      }

      /* 地面 */
      ctx.fillStyle = '#3b3060';
      ctx.fillRect(0, GROUND, W, 2);
      ctx.fillStyle = 'rgba(255,255,255,.07)';
      for (var k = 0; k < 14; k++) {
        var gx = ((k * 37 - dist) % (W + 40) + W + 40) % (W + 40);
        ctx.fillRect(gx, GROUND + 8, 10, 1.5);
      }

      /* 障碍 */
      for (var i = 0; i < obstacles.length; i++) {
        var o = obstacles[i];
        if (o.bird) drawBird(o);
        else drawCactus(o);
      }

      /* 恐龙 */
      var dxp = dino.x;
      var dyp = GROUND - dino.h + dino.y;
      var body = dead ? '#d06060' : '#8fe0b0';
      /* 尾巴 */
      ctx.fillStyle = body;
      ctx.fillRect(dxp - 7, dyp + 12, 9, 5);
      ctx.fillRect(dxp - 9, dyp + 9, 5, 4);
      /* 身体 */
      ctx.fillRect(dxp + 1, dyp + 7, 21, 15);
      /* 脖子 + 头 */
      ctx.fillRect(dxp + 13, dyp + 2, 10, 12);
      ctx.fillRect(dxp + 14, dyp, 15, 12);
      /* 嘴 */
      ctx.fillRect(dxp + 26, dyp + 8, 6, 4);
      /* 眼睛 */
      ctx.fillStyle = dead ? '#3a1010' : '#0d1020';
      ctx.fillRect(dxp + 23, dyp + 3, 4, 4);
      /* 小手臂 */
      ctx.fillStyle = body;
      ctx.fillRect(dxp + 18, dyp + 15, 5, 3);
      /* 腿 */
      var step = dino.onGround ? Math.sin(leg * 22) * 3 : 0;
      ctx.fillRect(dxp + 4, dyp + 22, 5, 6 + step);
      ctx.fillRect(dxp + 15, dyp + 22, 5, 6 - step);
    }

    function drawCactus(o) {
      var cx = o.x + o.w / 2;
      var tw = Math.max(5, Math.round(o.w * 0.44));
      var green = '#5fb87a';
      ctx.fillStyle = green;
      /* 主干 */
      ctx.fillRect(cx - tw / 2, o.y, tw, o.h);
      var armY = o.y + o.h * 0.4;
      var armH = o.h * 0.28;
      var aw = Math.max(4, Math.round(tw * 0.75));
      /* 左臂：先横后竖 */
      ctx.fillRect(o.x, armY + 6, tw * 0.7 + 3, 4);
      ctx.fillRect(o.x, armY, aw, armH + 6);
      /* 右臂 */
      ctx.fillRect(o.x + o.w - tw * 0.7 - 3, armY - 4, tw * 0.7 + 3, 4);
      ctx.fillRect(o.x + o.w - aw, armY - 4, aw, armH + 4);
      /* 高光 */
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.fillRect(cx - tw / 2 + 1, o.y + 2, 2, o.h - 4);
    }

    function drawBird(o) {
      var flap = Math.sin(t * 14) * 4;
      ctx.fillStyle = '#b9aaff';
      /* 身体 */
      ctx.fillRect(o.x + 6, o.y + o.h / 2 - 4, o.w - 12, 8);
      /* 翅膀 */
      ctx.beginPath();
      ctx.moveTo(o.x + 8, o.y + o.h / 2);
      ctx.lineTo(o.x + o.w / 2, o.y - 3 + flap);
      ctx.lineTo(o.x + o.w - 5, o.y + o.h / 2);
      ctx.closePath();
      ctx.fill();
      /* 喙 */
      ctx.fillStyle = '#ffe0a0';
      ctx.fillRect(o.x + o.w - 7, o.y + o.h / 2 - 3, 7, 3);
      /* 眼 */
      ctx.fillStyle = '#191033';
      ctx.fillRect(o.x + o.w - 12, o.y + o.h / 2 - 4, 2, 2);
    }

    var loop = rafLoop(function (ts) {
      if (!last) last = ts;
      var dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      update(dt);
      draw();
    });

    function onDown(e) {
      e.preventDefault();
      jump();
    }
    cv.c.addEventListener('pointerdown', onDown);
    var onKey = function (e) {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.code === 'Space') {
        e.preventDefault();
        jump();
      }
    };
    document.addEventListener('keydown', onKey);

    api.setHint('点屏幕跳跃');
    return {
      destroy: function () {
        loop.stop();
        document.removeEventListener('keydown', onKey);
      }
    };
  }

  /* ============================================================
     4. 消消乐
     ============================================================ */
  function createMatch3(stage, api, H) {
    var N = 8;
    var W = stage.clientWidth || 320;
    var cell = Math.min(Math.floor((W - 16) / N), Math.floor((H - 20) / N));
    var boardPx = cell * N;
    var ox = Math.round((W - boardPx) / 2);
    var oy = 4;

    var cv = makeCanvas(stage, boardPx, boardPx + 8);
    cv.c.style.margin = '4px auto 0';
    var ctx = cv.ctx;

    var COLORS = ['#ff6b8a', '#ffc94d', '#5ad1a0', '#5aa8ff', '#b47dff', '#ff9a4d'];
    var SYMBOLS = ['●', '◆', '▲', '★', '✦', '■'];

    var board = [];
    var sel = null;
    var busy = false;
    var moves = 30;
    var dead = false;

    function idx() {
      return rnd(6);
    }

    function makeBoard() {
      board = [];
      for (var y = 0; y < N; y++) {
        board.push([]);
        for (var x = 0; x < N; x++) {
          var v;
          var guard = 0;
          do {
            v = idx();
            guard++;
          } while (guard < 30 && ((x >= 2 && board[y][x - 1] === v && board[y][x - 2] === v) || (y >= 2 && board[y - 1][x] === v && board[y - 2][x] === v)));
          board[y].push(v);
        }
      }
    }

    function findMatches() {
      var hits = {};
      var any = false;
      /* 横向 */
      for (var y = 0; y < N; y++) {
        var run = 1;
        for (var x = 1; x <= N; x++) {
          var same = x < N && board[y][x] === board[y][x - 1];
          if (same) run++;
          else {
            if (run >= 3) {
              any = true;
              for (var k = x - run; k < x; k++) hits[y + ',' + k] = 1;
            }
            run = 1;
          }
        }
      }
      /* 纵向 */
      for (var x2 = 0; x2 < N; x2++) {
        var run2 = 1;
        for (var y2 = 1; y2 <= N; y2++) {
          var same2 = y2 < N && board[y2][x2] === board[y2 - 1][x2];
          if (same2) run2++;
          else {
            if (run2 >= 3) {
              any = true;
              for (var k2 = y2 - run2; k2 < y2; k2++) hits[k2 + ',' + x2] = 1;
            }
            run2 = 1;
          }
        }
      }
      return any ? hits : null;
    }

    function collapse(hits) {
      var n = 0;
      for (var key in hits) {
        var p = key.split(',');
        board[+p[0]][+p[1]] = -1;
        n++;
      }
      api.addOps(n);
      SFX.clear();
      /* 下落 */
      for (var x = 0; x < N; x++) {
        var write = N - 1;
        for (var y = N - 1; y >= 0; y--) {
          if (board[y][x] !== -1) {
            var v = board[y][x];
            board[y][x] = -1;
            board[write][x] = v;
            write--;
          }
        }
        for (var yy = write; yy >= 0; yy--) board[yy][x] = idx();
      }
      return n;
    }

    function resolve() {
      var hits = findMatches();
      if (!hits) return;
      collapse(hits);
      setTimeout(function () {
        if (dead) return;
        resolve();
      }, 90);
    }

    function choose(x, y) {
      if (dead || busy) return;
      if (!sel) {
        sel = { x: x, y: y };
        SFX.move();
        return;
      }
      var dx = Math.abs(sel.x - x);
      var dy = Math.abs(sel.y - y);
      if (dx + dy === 1) {
        var a = sel;
        sel = null;
        busy = true;
        var va = board[a.y][a.x];
        var vb = board[y][x];
        board[a.y][a.x] = vb;
        board[y][x] = va;
        setTimeout(function () {
          if (findMatches()) {
            moves--;
            SFX.rotate();
            api.setHint('剩余 ' + moves + ' 步');
            resolve();
            setTimeout(function () {
              busy = false;
              if (moves <= 0) {
                dead = true;
                SFX.over();
                api.end();
              }
            }, 220);
          } else {
            /* 换回来 */
            var t2 = board[a.y][a.x];
            board[a.y][a.x] = board[y][x];
            board[y][x] = t2;
            SFX.land();
            busy = false;
          }
        }, 120);
      } else {
        sel = { x: x, y: y };
      }
    }

    function draw() {
      ctx.fillStyle = '#12101f';
      ctx.fillRect(0, 0, boardPx, boardPx);
      for (var y = 0; y < N; y++) {
        for (var x = 0; x < N; x++) {
          var px = x * cell;
          var py = y * cell;
          var v = board[y][x];
          if (v < 0) continue;
          var pad = Math.max(2, Math.round(cell * 0.09));
          ctx.fillStyle = COLORS[v];
          var r = Math.round(cell * 0.22);
          roundRect(px + pad, py + pad, cell - pad * 2, cell - pad * 2, r);
          ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,.55)';
          ctx.font = 'bold ' + Math.round(cell * 0.5) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(SYMBOLS[v], px + cell / 2, py + cell / 2 + 1);
        }
      }
      if (sel) {
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sel.x * cell + 1.5, sel.y * cell + 1.5, cell - 3, cell - 3);
      }
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(moves + ' 步', boardPx - 4, 2);
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    var loop = rafLoop(draw);

    function onDown(e) {
      e.preventDefault();
      var rect = cv.c.getBoundingClientRect();
      var x = Math.floor(((e.clientX - rect.left) / rect.width) * N);
      var y = Math.floor(((e.clientY - rect.top) / rect.height) * N);
      if (x < 0 || y < 0 || x >= N || y >= N) return;
      choose(x, y);
    }
    cv.c.addEventListener('pointerdown', onDown);

    makeBoard();
    /* 初始牌面如果自带三连，先消掉 */
    resolve();
    api.setHint('点两颗相邻的交换');

    return {
      destroy: function () {
        loop.stop();
      }
    };
  }

  /* ============================================================
     启动器
     ============================================================ */
  function start(id, body, hooks) {
    var meta = null;
    for (var i = 0; i < GAME_LIST.length; i++) {
      if (GAME_LIST[i].id === id) meta = GAME_LIST[i];
    }
    if (!meta) return null;
    hooks = hooks || {};

    body.innerHTML = '';
    var wrap = el('mini-stage');
    wrap.style.height = meta.h + 'px';
    var hud = el('mini-hud');
    var scoreEl = el('mini-hud-score');
    scoreEl.textContent = '0';
    var hintEl = el('mini-hud-extra');
    hintEl.textContent = '';
    hud.appendChild(scoreEl);
    hud.appendChild(hintEl);
    var stageIn = el('mini-stage-in');
    var over = el('mini-over hidden');
    wrap.appendChild(hud);
    wrap.appendChild(stageIn);
    wrap.appendChild(over);
    body.appendChild(wrap);

    var ops = 0;
    var ended = false;
    var inst = null;
    var destroyed = false;

    var api = {
      addOps: function (n) {
        if (ended) return;
        ops += n;
        scoreEl.textContent = String(ops);
      },
      setHint: function (s) {
        if (ended) return;
        hintEl.textContent = s;
      },
      end: function () {
        if (ended) return;
        ended = true;
        if (inst && inst.destroy) inst.destroy();
        var data = hooks.onEnd ? hooks.onEnd(ops) : { score: ops };
        data = data || {};
        var fmt = window.DD && DD.fmt ? DD.fmt : function (v) {
          return String(v);
        };
        over.innerHTML =
          '<div class="mini-over-box">' +
          '<div class="mini-over-title">得分 ' + fmt(data.score == null ? ops : data.score) + '</div>' +
          '<div class="mini-over-sub">操作 ' + fmt(data.ops == null ? ops : data.ops) + ' 次 · 最高 ' + fmt(data.best || 0) + '</div>' +
          (data.rew ? '<div class="mini-over-dust">星尘 +' + fmt(data.rew) + '</div>' : '') +
          '<div class="mini-over-acts">' +
          '<button type="button" class="primary mini-again">再来一局</button>' +
          '<button type="button" class="ghost mini-quit">退出</button>' +
          '</div>' +
          '</div>';
        over.classList.remove('hidden');
        var again = over.querySelector('.mini-again');
        var quit = over.querySelector('.mini-quit');
        if (again)
          again.addEventListener('click', function () {
            if (hooks.onRestart) hooks.onRestart();
          });
        if (quit)
          quit.addEventListener('click', function () {
            if (hooks.onQuit) hooks.onQuit();
          });
      }
    };

    var H = meta.h - 26;
    if (id === 'tetris') inst = createTetris(stageIn, api, H);
    else if (id === 'jump') inst = createJump(stageIn, api, H);
    else if (id === 'dino') inst = createDino(stageIn, api, H);
    else if (id === 'match3') inst = createMatch3(stageIn, api, H);

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        if (inst && inst.destroy) inst.destroy();
      }
    };
  }

  window.MINIGAMES = {
    list: GAME_LIST,
    start: start
  };
})();
