/* ============================================================
   点点星球 · 星球场景引擎 v4  (scene.js)
   用 canvas 画：天空 / 星空 / 日月 / 星球本体 / 光环
                / 天气(云雨雪雾雷) / 采集无人机 / 点击特效
   对外只暴露 window.PlanetScene 和 window.SceneKit
   ============================================================ */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  /* ---------------- 颜色工具 ---------------- */
  var _hex = {};
  function hex2rgb(h) {
    if (_hex[h]) return _hex[h];
    var s = String(h).replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var n = parseInt(s, 16) || 0;
    var c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    _hex[h] = c;
    return c;
  }
  function rgba(h, a) {
    var c = hex2rgb(h);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function mixRgb(a, b, t) {
    var A = hex2rgb(a),
      B = hex2rgb(b);
    return (
      'rgb(' +
      Math.round(lerp(A[0], B[0], t)) +
      ',' +
      Math.round(lerp(A[1], B[1], t)) +
      ',' +
      Math.round(lerp(A[2], B[2], t)) +
      ')'
    );
  }

  /* ---------------- 固定种子随机 ---------------- */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- 十颗星球的场景配色 ----------------
     sky: 一天之内的天空颜色关键帧（小时 0→24）
     planet: 星球表面纹理用色
     ring: 光环颜色与倾斜
  ------------------------------------------------------- */
  var PALETTES = [
    {
      // 0 月亮：冷银蓝的夜，灰白岩壳
      accent: '#a8bcd6',
      planet: {
        base: '#6d737c',
        light: '#e8edf3',
        dark: '#2a2e34',
        blotch: '#4c5158',
        blotch2: '#c3ccd6'
      },
      ring: { color: '#dfe7ee', tilt: -0.3 },
      sky: [
        { h: 0, top: '#0e1220', bot: '#070910' },
        { h: 5, top: '#1a2033', bot: '#0b0f18' },
        { h: 7, top: '#4a5468', bot: '#1d2330' },
        { h: 12, top: '#5b6478', bot: '#232a38' },
        { h: 17.5, top: '#6b5a63', bot: '#2a2028' },
        { h: 20, top: '#141928', bot: '#080b12' },
        { h: 24, top: '#0e1220', bot: '#070910' }
      ]
    },
    {
      // 1 地球：蓝海、绿陆、白云
      accent: '#4fc2ee',
      planet: {
        base: '#2f6fa8',
        light: '#bfe6ff',
        dark: '#0d2540',
        blotch: '#3f8a4a',
        blotch2: '#dff2ff'
      },
      ring: { color: '#a8dcff', tilt: 0.22 },
      sky: [
        { h: 0, top: '#0a1424', bot: '#050a12' },
        { h: 5, top: '#152a44', bot: '#0a1522' },
        { h: 7, top: '#4a7fb0', bot: '#20374f' },
        { h: 12, top: '#3f86c4', bot: '#1c3550' },
        { h: 17.5, top: '#7a6a8e', bot: '#2c2436' },
        { h: 20, top: '#101c30', bot: '#070d16' },
        { h: 24, top: '#0a1424', bot: '#050a12' }
      ]
    },
    {
      // 2 土星：米金大气 + 厚光环
      accent: '#e0bc7a',
      planet: {
        base: '#b09160',
        light: '#fff0cf',
        dark: '#4a3820',
        blotch: '#8a6f45',
        blotch2: '#f3e3bf'
      },
      ring: { color: '#ffe9b8', tilt: 0.62 },
      sky: [
        { h: 0, top: '#1a150c', bot: '#0b0906' },
        { h: 5, top: '#2e2416', bot: '#150f0a' },
        { h: 7, top: '#7a6540', bot: '#2e2618' },
        { h: 12, top: '#6e5b38', bot: '#2a2214' },
        { h: 17.5, top: '#8a6a38', bot: '#362818' },
        { h: 20, top: '#241c10', bot: '#0e0a06' },
        { h: 24, top: '#1a150c', bot: '#0b0906' }
      ]
    },
    {
      // 3 太阳：橙红炽热，亮到发白
      accent: '#ff9a3a',
      planet: {
        base: '#e2651c',
        light: '#fff4c2',
        dark: '#7a2400',
        blotch: '#ff8a2a',
        blotch2: '#ffe08a'
      },
      ring: { color: '#ffc46a', tilt: 0.28 },
      sky: [
        { h: 0, top: '#241006', bot: '#120703' },
        { h: 5, top: '#3a1a08', bot: '#1c0c04' },
        { h: 7, top: '#a0521e', bot: '#3e1e0a' },
        { h: 12, top: '#c06a24', bot: '#4a240c' },
        { h: 17.5, top: '#b05818', bot: '#421e08' },
        { h: 20, top: '#30140a', bot: '#140804' },
        { h: 24, top: '#241006', bot: '#120703' }
      ]
    }
  ];

  /* ---------------- 后八颗各有一套独立天色 ----------------
     以前 4–9 借用了前四颗的天空，切星球只有星球本体变色；
     现在每颗都写了自己的关键帧，白天黑夜都能一眼认出在哪颗星上。
  ------------------------------------------------------- */
  PALETTES.push(
    {
      // 4 中子星：极夜里的冰青极光，表面像被压实的金属
      accent: '#7fe8ff',
      planet: {
        base: '#2a6a8a',
        light: '#f4fdff',
        dark: '#08202c',
        blotch: '#3f9fc4',
        blotch2: '#d8f6ff'
      },
      ring: { color: '#a8f0ff', tilt: 0.52 },
      sky: [
        { h: 0, top: '#060c14', bot: '#030609' },
        { h: 5, top: '#0a1a28', bot: '#050d14' },
        { h: 7, top: '#2a6a8a', bot: '#102430' },
        { h: 12, top: '#3f8fb0', bot: '#163445' },
        { h: 17.5, top: '#2a5a78', bot: '#12242e' },
        { h: 20, top: '#0a1a26', bot: '#050c12' },
        { h: 24, top: '#060c14', bot: '#030609' }
      ]
    },
    {
      // 5 黑洞：紫黑天幕，只有吸积盘是亮的
      accent: '#b98cff',
      planet: {
        base: '#2a1c44',
        light: '#e6d4ff',
        dark: '#0a0512',
        blotch: '#ff9a4a',
        blotch2: '#c9a4ff'
      },
      ring: { color: '#ffb066', tilt: -0.62 },
      sky: [
        { h: 0, top: '#0e0718', bot: '#050208' },
        { h: 5, top: '#170c26', bot: '#0a0514' },
        { h: 7, top: '#3a1c4e', bot: '#170a20' },
        { h: 12, top: '#452454', bot: '#1b0d24' },
        { h: 17.5, top: '#3a1436', bot: '#180814' },
        { h: 20, top: '#120a1a', bot: '#060309' },
        { h: 24, top: '#0e0718', bot: '#050208' }
      ]
    },
    {
      // 6 曜金：金币堆起来的黄昏
      accent: '#ffcb4a',
      planet: {
        base: '#6b4a1a',
        light: '#ffe6ae',
        dark: '#241505',
        blotch: '#8f6420',
        blotch2: '#f6d68d'
      },
      ring: { color: '#ffd98a', tilt: 0.42 },
      sky: [
        { h: 0, top: '#1c1404', bot: '#0a0702' },
        { h: 5, top: '#2e2106', bot: '#140e03' },
        { h: 7, top: '#7a5a14', bot: '#2c2006' },
        { h: 12, top: '#8f6c1c', bot: '#34260a' },
        { h: 17.5, top: '#a07820', bot: '#3a2808' },
        { h: 20, top: '#241906', bot: '#0d0903' },
        { h: 24, top: '#1c1404', bot: '#0a0702' }
      ]
    },
    {
      // 7 终焉：灰烬与残红的血月
      accent: '#ff6a5c',
      planet: {
        base: '#3a2320',
        light: '#e8bcae',
        dark: '#0d0605',
        blotch: '#57302a',
        blotch2: '#c08d7d'
      },
      ring: { color: '#ffc0b0', tilt: -0.72 },
      sky: [
        { h: 0, top: '#14040a', bot: '#070205' },
        { h: 5, top: '#1e0810', bot: '#0a0407' },
        { h: 7, top: '#4a1218', bot: '#1a0608' },
        { h: 12, top: '#56181e', bot: '#1e080a' },
        { h: 17.5, top: '#4a1418', bot: '#180607' },
        { h: 20, top: '#16060a', bot: '#070204' },
        { h: 24, top: '#14040a', bot: '#070205' }
      ]
    }
    ,
    {
      // 8 星云星：粉紫星云里浮着的气态星球
      accent: '#c78cff',
      planet: {
        base: '#5a3a80',
        light: '#f3e2ff',
        dark: '#1b0c2c',
        blotch: '#8a4fbf',
        blotch2: '#ffc6ef'
      },
      ring: { color: '#e2b8ff', tilt: 0.5 },
      sky: [
        { h: 0, top: '#120818', bot: '#08030c' },
        { h: 5, top: '#1e0c28', bot: '#0d0514' },
        { h: 7, top: '#4a1c5c', bot: '#1c0a24' },
        { h: 12, top: '#5c2468', bot: '#240d2c' },
        { h: 17.5, top: '#6a2a5a', bot: '#280f22' },
        { h: 20, top: '#180a20', bot: '#0a0410' },
        { h: 24, top: '#120818', bot: '#08030c' }
      ]
    },
    {
      // 9 永恒星：白金长明，天空一直是黎明
      accent: '#ffe9a8',
      planet: {
        base: '#8a7a4a',
        light: '#fffbe6',
        dark: '#2c2410',
        blotch: '#b9a25c',
        blotch2: '#fff3c4'
      },
      ring: { color: '#fff0b8', tilt: -0.28 },
      sky: [
        { h: 0, top: '#1a1608', bot: '#0a0804' },
        { h: 5, top: '#2c2610', bot: '#141006' },
        { h: 7, top: '#8a7840', bot: '#2e2814' },
        { h: 12, top: '#c0a85a', bot: '#3e3418' },
        { h: 17.5, top: '#a8904a', bot: '#382e14' },
        { h: 20, top: '#221c0c', bot: '#0e0a04' },
        { h: 24, top: '#1a1608', bot: '#0a0804' }
      ]
    },
    {
      // 10 金曜星（VIP 加时赛）：熔金海与鎏金天幕
      accent: '#ffd24a',
      planet: {
        base: '#8a5a12',
        light: '#ffeab0',
        dark: '#2a1704',
        blotch: '#c98f22',
        blotch2: '#fff2c4'
      },
      ring: { color: '#ffdf7a', tilt: 0.58 },
      sky: [
        { h: 0, top: '#1a1206', bot: '#0a0602' },
        { h: 5, top: '#2a1d08', bot: '#120c03' },
        { h: 7, top: '#5a3f10', bot: '#241704' },
        { h: 12, top: '#7a5614', bot: '#332006' },
        { h: 17.5, top: '#6b4410', bot: '#2c1a05' },
        { h: 20, top: '#241806', bot: '#0e0903' },
        { h: 24, top: '#1a1206', bot: '#0a0602' }
      ]
    },
    {
      // 11 镜像星：镜面一样的冷银
      accent: '#c9d6ee',
      planet: {
        base: '#4a5468',
        light: '#f4f8ff',
        dark: '#0b0f18',
        blotch: '#6b7892',
        blotch2: '#dfe8f7'
      },
      ring: { color: '#e2ecff', tilt: -0.24 },
      sky: [
        { h: 0, top: '#0a0e16', bot: '#04060a' },
        { h: 5, top: '#121a28', bot: '#070b12' },
        { h: 7, top: '#2a3648', bot: '#121822' },
        { h: 12, top: '#334156', bot: '#161e2a' },
        { h: 17.5, top: '#2a3444', bot: '#11161e' },
        { h: 20, top: '#0c1018', bot: '#04060a' },
        { h: 24, top: '#0a0e16', bot: '#04060a' }
      ]
    },
    {
      // 12 逆熵星：冷到发白的冰青
      accent: '#8ffff0',
      planet: {
        base: '#1f5a5a',
        light: '#ecfffd',
        dark: '#041414',
        blotch: '#2f7d7d',
        blotch2: '#c8fff8'
      },
      ring: { color: '#b8fff4', tilt: 0.16 },
      sky: [
        { h: 0, top: '#04120f', bot: '#020806' },
        { h: 5, top: '#071c18', bot: '#030e0b' },
        { h: 7, top: '#12423c', bot: '#071e1a' },
        { h: 12, top: '#18544c', bot: '#0a2622' },
        { h: 17.5, top: '#12423a', bot: '#071c18' },
        { h: 20, top: '#041412', bot: '#020908' },
        { h: 24, top: '#04120f', bot: '#020806' }
      ]
    },
    {
      // 13 殖民星：戴森球边缘的暖绿
      accent: '#9effb0',
      planet: {
        base: '#2a4a2c',
        light: '#e2ffe6',
        dark: '#08140a',
        blotch: '#3d6b40',
        blotch2: '#c8ffd2'
      },
      ring: { color: '#c0ffc8', tilt: 0.48 },
      sky: [
        { h: 0, top: '#06140a', bot: '#020806' },
        { h: 5, top: '#0a2012', bot: '#040e08' },
        { h: 7, top: '#1c4a26', bot: '#0a2010' },
        { h: 12, top: '#245c30', bot: '#0e2816' },
        { h: 17.5, top: '#1c4a28', bot: '#0a2012' },
        { h: 20, top: '#08160c', bot: '#030906' },
        { h: 24, top: '#06140a', bot: '#020806' }
      ]
    }
  );

  function skyOf(pal, hour) {
    var k = pal.sky,
      a = k[0],
      b = k[k.length - 1];
    for (var i = 0; i < k.length - 1; i++) {
      if (hour >= k[i].h && hour <= k[i + 1].h) {
        a = k[i];
        b = k[i + 1];
        break;
      }
    }
    var span = Math.max(0.001, b.h - a.h);
    var t = clamp((hour - a.h) / span, 0, 1);
    return { top: mixRgb(a.top, b.top, t), bot: mixRgb(a.bot, b.bot, t) };
  }

  function phaseOf(h) {
    if (h < 5) return { key: 'night', name: '深夜', icon: '🌙' };
    if (h < 7) return { key: 'dawn', name: '黎明', icon: '🌅' };
    if (h < 11) return { key: 'day', name: '上午', icon: '☀️' };
    if (h < 14) return { key: 'day', name: '正午', icon: '🌞' };
    if (h < 17) return { key: 'day', name: '下午', icon: '🌤' };
    if (h < 19.5) return { key: 'dusk', name: '黄昏', icon: '🌇' };
    if (h < 22) return { key: 'night', name: '夜晚', icon: '🌙' };
    return { key: 'night', name: '深夜', icon: '🌙' };
  }

  // 返回当前时间对场景的影响：日照强度、太阳在天空中的位置、时段名
  function timeInfo(date) {
    var d = date || new Date();
    var hour = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    var daylight = clamp(Math.sin(((hour - 6) / 12) * Math.PI), 0, 1);
    var phase = phaseOf(hour);
    // 月亮在 18:00~次日 6:00 之间走完一条弧线
    var moonT = ((hour - 18 + 24) % 24) / 12;
    return {
      hour: hour,
      daylight: daylight,
      sunT: clamp((hour - 6) / 12, 0, 1),
      moonT: clamp(moonT, 0, 1),
      phase: phase.key,
      phaseName: phase.name,
      phaseIcon: phase.icon,
      clock: ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)
    };
  }

  /* ---------------- 天气 ---------------- */
  // clouds / rain / snow / fog / light: 0~1 强度；tint: 阴天压暗程度
  var WX = {
    clear: { label: '晴', icon: '☀️', clouds: 0.04, rain: 0, snow: 0, fog: 0, light: 0, tint: 0 },
    partly: {
      label: '少云',
      icon: '🌤',
      clouds: 0.3,
      rain: 0,
      snow: 0,
      fog: 0,
      light: 0,
      tint: 0.04
    },
    cloudy: {
      label: '多云',
      icon: '⛅',
      clouds: 0.55,
      rain: 0,
      snow: 0,
      fog: 0,
      light: 0,
      tint: 0.08
    },
    overcast: {
      label: '阴',
      icon: '☁️',
      clouds: 0.9,
      rain: 0,
      snow: 0,
      fog: 0,
      light: 0,
      tint: 0.18
    },
    fog: { label: '雾', icon: '🌫', clouds: 0.45, rain: 0, snow: 0, fog: 1.0, light: 0, tint: 0.2 },
    drizzle: {
      label: '毛毛雨',
      icon: '🌦',
      clouds: 0.7,
      rain: 0.35,
      snow: 0,
      fog: 0.2,
      light: 0,
      tint: 0.14
    },
    rain: {
      label: '下雨',
      icon: '🌧',
      clouds: 0.9,
      rain: 0.9,
      snow: 0,
      fog: 0.1,
      light: 0,
      tint: 0.22
    },
    shower: {
      label: '阵雨',
      icon: '🌧',
      clouds: 0.85,
      rain: 1.0,
      snow: 0,
      fog: 0,
      light: 0,
      tint: 0.2
    },
    thunder: {
      label: '雷雨',
      icon: '⛈',
      clouds: 1.0,
      rain: 1.0,
      snow: 0,
      fog: 0,
      light: 1,
      tint: 0.3
    },
    snow: {
      label: '下雪',
      icon: '🌨',
      clouds: 0.85,
      rain: 0,
      snow: 0.95,
      fog: 0.1,
      light: 0,
      tint: 0.14
    }
  };

  // WMO 天气代码 → 场景天气类型
  function kindFromCode(code) {
    code = Number(code);
    if (code === 0) return 'clear';
    if (code === 1) return 'partly';
    if (code === 2) return 'cloudy';
    if (code === 3) return 'overcast';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return 'drizzle';
    if (code >= 61 && code <= 67 && code !== 66 && code !== 67) return 'rain';
    if (code === 66 || code === 67) return 'rain';
    if (code >= 71 && code <= 77) return 'snow';
    if (code === 80 || code === 81) return 'rain';
    if (code === 82) return 'shower';
    if (code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'thunder';
    return 'clear';
  }

  function iconOf(kind) {
    return (WX[kind] || WX.clear).icon;
  }
  function labelOf(kind) {
    return (WX[kind] || WX.clear).label;
  }

  /* ============================================================
     PlanetScene：一块 canvas 就是一颗会呼吸的星球
     ============================================================ */
  function PlanetScene(canvas, opts) {
    opts = opts || {};
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = opts.world || 0;
    this.preview = !!opts.preview;
    this.reduced = !!(
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    this.w = 0;
    this.h = 0;
    this.cx = 0;
    this.cy = 0;
    this.r = 60;
    this.t = 0;
    this.last = 0;
    // 画质自适应：默认最多 2 倍像素比，掉帧时自动往下调一档，先保流畅
    this.dpr = 1;
    this.dprCap = 2;
    this._slowAcc = 0;
    this._skyKey = '';
    this._skyCv = null;
    this._vigGrad = null;
    this._vigW = 0;
    this._vigH = 0;
    this._ringGrad = null;
    this._ringKey = '';
    this.running = false;
    this.raf = 0;
    this.texOff = 0;
    this.texture = null;
    this.time = timeInfo();

    this.stars = [];
    this.clouds = [];
    this.drops = [];
    this.flakes = [];
    this.lights = [];
    this.pets = [];
    this.drones = [];
    this.parts = [];
    this.rings = [];
    this.kick = 0;
    this.bolt = null;
    this.boltFlash = 0;
    this.boltTimer = 5;

    this.weather = { kind: 'clear', temp: null };
    if (opts.weather) this.weather = opts.weather;

    this.onCollect = null;
    this.frame = this.frame.bind(this);

    this.resize();
    this.buildSky();
    this.buildPlanetBits();
  }

  PlanetScene.prototype.setWorld = function (i) {
    this.world = i;
    this.texture = null;
    this.texOff = 0;
    this.buildPlanetBits();
  };

  PlanetScene.prototype.setWeather = function (wx) {
    var changed = !this.weather || this.weather.kind !== wx.kind;
    this.weather = wx;
    this.buildPrecip();
    if (changed) this.buildClouds();
  };

  /* ---------- 布局 ---------- */
  PlanetScene.prototype.resize = function () {
    var dpr = Math.min(global.devicePixelRatio || 1, this.dprCap || 2);
    this.dpr = dpr;
    var rect = this.cv.getBoundingClientRect
      ? this.cv.getBoundingClientRect()
      : { width: 0, height: 0 };
    var w = Math.max(60, Math.round(rect.width || this.cv.clientWidth || 300));
    var h = Math.max(60, Math.round(rect.height || this.cv.clientHeight || 220));
    this.w = w;
    this.h = h;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cx = w / 2;
    this.cy = h * 0.545;
    this.r = Math.min(w * 0.265, h * 0.285);
    this._skyKey = ''; // 尺寸/像素比变了，缓存的背景要重画
    this.buildStars();
    this.buildClouds();
    this.buildPrecip();
    this.buildLights();
  };

  /* ---------- 场景元素 ---------- */
  PlanetScene.prototype.buildStars = function () {
    var n = this.reduced ? 34 : 74;
    this.stars = [];
    for (var i = 0; i < n; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.86,
        r: rand(0.5, 1.5),
        a: rand(0.25, 0.95),
        sp: rand(0.5, 2.2),
        ph: rand(0, TAU)
      });
    }
  };

  PlanetScene.prototype.buildClouds = function () {
    var cfg = WX[this.weather.kind] || WX.clear;
    var n = cfg.clouds > 0.1 ? Math.round(3 + cfg.clouds * 5) : 0;
    this.clouds = [];
    for (var i = 0; i < n; i++) {
      this.clouds.push({
        x: rand(-1.2, 1.2),
        y: rand(-0.65, 0.6),
        s: rand(0.35, 0.85),
        sp: rand(0.06, 0.22),
        a: rand(0.5, 1)
      });
    }
  };

  PlanetScene.prototype.buildPrecip = function () {
    var cfg = WX[this.weather.kind] || WX.clear;
    var drops = Math.round((this.reduced ? 40 : 78) * cfg.rain);
    var flakes = Math.round((this.reduced ? 26 : 52) * cfg.snow);
    while (this.drops.length < drops) {
      this.drops.push({ x: rand(-1, 1), y: rand(-1, 1), v: rand(0.7, 1.5), l: rand(0.6, 1.3) });
    }
    this.drops.length = drops;
    while (this.flakes.length < flakes) {
      this.flakes.push({
        x: rand(-1, 1),
        y: rand(-1, 1),
        v: rand(0.18, 0.42),
        s: rand(0.6, 1.6),
        ph: rand(0, TAU)
      });
    }
    this.flakes.length = flakes;
    if (!cfg.light) {
      this.bolt = null;
      this.boltFlash = 0;
    }
  };

  // 夜里的城市灯光（固定位置）
  PlanetScene.prototype.buildLights = function () {
    var rng = mulberry32(this.world * 977 + 31);
    this.lights = [];
    for (var i = 0; i < 26; i++) {
      var a = rng() * TAU,
        d = Math.sqrt(rng()) * 0.82;
      this.lights.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        s: 0.008 + rng() * 0.016,
        ph: rng() * TAU
      });
    }
  };

  PlanetScene.prototype.buildPlanetBits = function () {
    this.buildLights();
  };
  PlanetScene.prototype.buildSky = function () {
    this.buildStars();
  };

  /* ---------- 宠物：蹲在星球正面，会左右踱步、眨眼、偶尔蹦一下 ---------- */
  PlanetScene.prototype.setPets = function (list) {
    list = list || [];
    var old = this.pets || [];
    this.pets = [];
    for (var i = 0; i < list.length && i < 8; i++) {
      var prev = old[i];
      this.pets.push({
        spec: list[i],
        a: prev ? prev.a : 0.55 + (i / Math.max(1, list.length)) * 1.9,
        dir: prev ? prev.dir : i % 2 ? 1 : -1,
        // v6：宠物真的会走了（以前 sp 恒为 0，所以一直站着不动）
        sp: prev ? prev.sp : rand(0.26, 0.52),
        ph: rand(0, TAU),
        hop: 0,
        pause: rand(0, 2.2),
        hopT: rand(0.8, 3.4)
      });
    }
  };

  // 宠物在星球正面下半球的坐标
  PlanetScene.prototype.petPos = function (p) {
    return {
      x: this.cx + Math.cos(p.a) * this.r * 0.66,
      y: this.cy + Math.sin(p.a) * this.r * 0.6
    };
  };

  /* ---------- 采集无人机：绕着星球巡航，隔一会儿俯冲下来刮一撮星尘 ----------
     和宠物是两套东西：宠物是立绘站在星球上，无人机是小小的飞行器在天上转圈。
     ---------------------------------------------------------------- */
  PlanetScene.prototype.setDrones = function (n) {
    n = Math.max(0, Math.min(8, n | 0));
    var old = this.drones || [];
    if (old.length === n && this.droneWant === n) return;
    this.droneWant = n;
    this.drones = [];
    for (var i = 0; i < n; i++) {
      var prev = old[i];
      this.drones.push({
        a: prev ? prev.a : (i / Math.max(1, n)) * TAU + 0.4,
        sp: prev ? prev.sp : (i % 2 ? -1 : 1) * rand(0.12, 0.26),
        rad: prev ? prev.rad : rand(1.06, 1.38),
        tilt: rand(-0.5, 0.5),
        ph: rand(0, TAU),
        dive: 0,
        cooldown: rand(1.6, 5.2)
      });
    }
  };

  // 巡航位置：沿星球外围画一圈扁椭圆；dive=1 时贴近表面
  PlanetScene.prototype.dronePos = function (d) {
    var r = this.r * (d.rad - d.dive * 0.3);
    return {
      x: this.cx + Math.cos(d.a) * r,
      y: this.cy + Math.sin(d.a) * r * 0.62
    };
  };

  // 无人机下来刮一撮星尘（游戏里每隔一两秒叫一次）
  PlanetScene.prototype.droneHarvest = function () {
    if (!this.drones.length) return false;
    var d = this.drones[Math.floor(Math.random() * this.drones.length)];
    d.dive = 1;
    var p = this.dronePos(d);
    this.sparkle(p.x, p.y + this.r * 0.1);
    if (this.onDroneCollect) this.onDroneCollect(p.x, p.y);
    return true;
  };

  /* ---------- 纹理（一张 512x256 的程序化星球表面） ---------- */
  PlanetScene.prototype.makeTexture = function () {
    var W = 512,
      H = 256;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var g = c.getContext('2d');
    var pal = PALETTES[this.world].planet;
    var rng = mulberry32(this.world * 131 + 7);
    var i, x, y, rr, gr;

    g.fillStyle = pal.base;
    g.fillRect(0, 0, W, H);

    // 大片色块 / 大陆
    for (i = 0; i < 34; i++) {
      x = rng() * W;
      y = rng() * H;
      rr = 18 + rng() * 74;
      gr = g.createRadialGradient(x, y, 0, x, y, rr);
      var col = rng() > 0.5 ? pal.blotch : pal.blotch2;
      gr.addColorStop(0, rgba(col, 0.24 + rng() * 0.36));
      gr.addColorStop(1, rgba(col, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, rr, 0, TAU);
      g.fill();
    }

    // 两极淡色
    var pole = g.createLinearGradient(0, 0, 0, H);
    pole.addColorStop(0, rgba(pal.light, 0.34));
    pole.addColorStop(0.18, rgba(pal.light, 0));
    pole.addColorStop(0.82, rgba(pal.light, 0));
    pole.addColorStop(1, rgba(pal.light, 0.34));
    g.fillStyle = pole;
    g.fillRect(0, 0, W, H);

    // 每颗星球的专属细节
    if (this.world === 3) {
      // 太阳（第 4 颗）：发光裂缝
      g.lineCap = 'round';
      for (i = 0; i < 26; i++) {
        var sx = rng() * W,
          sy = rng() * H;
        g.beginPath();
        g.moveTo(sx, sy);
        for (var k = 0; k < 4; k++) {
          sx += (rng() - 0.5) * 60;
          sy += (rng() - 0.5) * 34;
          g.lineTo(sx, sy);
        }
        g.strokeStyle = rgba(i % 3 ? '#c07a4b' : '#d9a472', 0.3 + rng() * 0.45);
        g.lineWidth = 1 + rng() * 2.6;
        g.stroke();
      }
    } else if (this.world === 2) {
      // 土星：环带与细腻的云纹
      for (i = 0; i < 40; i++) {
        var ax = rng() * W,
          ay = rng() * H;
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(ax + (rng() - 0.5) * 90, ay + (rng() - 0.5) * 30);
        g.strokeStyle = rgba('#fff6e3', 0.14 + rng() * 0.3);
        g.lineWidth = 0.7 + rng() * 1.2;
        g.stroke();
      }
    } else if (this.world === 1) {
      // 地球（第 2 颗）：陆海与云
      g.lineCap = 'round';
      for (i = 0; i < 12; i++) {
        var rx = rng() * W,
          ry = rng() * H;
        g.beginPath();
        g.moveTo(rx, ry);
        for (var j = 0; j < 5; j++) {
          rx += (rng() - 0.5) * 70;
          ry += (rng() - 0.3) * 40;
          g.lineTo(rx, ry);
        }
        g.strokeStyle = rgba('#a9c4c0', 0.2 + rng() * 0.25);
        g.lineWidth = 1.4 + rng() * 2.2;
        g.stroke();
      }
      for (i = 0; i < 16; i++) {
        var dx = rng() * W,
          dy = rng() * H,
          dr = 12 + rng() * 26;
        var dg = g.createRadialGradient(dx, dy, 0, dx, dy, dr);
        dg.addColorStop(0, rgba('#33482f', 0.55));
        dg.addColorStop(1, rgba('#33482f', 0));
        g.fillStyle = dg;
        g.beginPath();
        g.arc(dx, dy, dr, 0, TAU);
        g.fill();
      }
    } else {
      // 月亮：环形山
      for (i = 0; i < 14; i++) {
        var px = rng() * W,
          py = rng() * H,
          pr = 8 + rng() * 22;
        g.beginPath();
        g.arc(px, py, pr, 0, TAU);
        g.strokeStyle = rgba(pal.light, 0.16 + rng() * 0.2);
        g.lineWidth = 1.4;
        g.stroke();
        g.beginPath();
        g.arc(px, py, pr * 0.55, 0, TAU);
        g.fillStyle = rgba(pal.dark, 0.16);
        g.fill();
      }
    }

    return c;
  };

  /* ---------- 控制 ---------- */
  PlanetScene.prototype.start = function () {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.raf = global.requestAnimationFrame(this.frame);
  };

  PlanetScene.prototype.stop = function () {
    this.running = false;
    if (this.raf) global.cancelAnimationFrame(this.raf);
    this.raf = 0;
  };

  PlanetScene.prototype.frame = function (now) {
    if (!this.running) return;
    var dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016;
    this.last = now;
    this.t += dt;
    if (this.w < 40) this.resize();
    // 自适应画质：持续低于 ~38fps 就把画布像素比降一档，先保流畅。
    // 只在主场景做，图鉴预览那种小画布不需要。
    if (!this.preview) {
      if (dt > 0.026) this._slowAcc += dt;
      else this._slowAcc = Math.max(0, this._slowAcc - dt * 0.35);
      if (this._slowAcc > 1.2 && this.dprCap > 1.15) {
        this.dprCap = Math.max(1.1, this.dprCap - 0.35);
        this._slowAcc = 0;
        this.resize();
      }
    }
    try {
      this.update(dt);
      this.draw();
    } catch (e) {
      if (global.console) console.error('[scene]', e);
    }
    this.raf = global.requestAnimationFrame(this.frame);
  };

  /* ---------- 交互特效 ---------- */
  PlanetScene.prototype.burst = function (x, y, crit) {
    var n = this.reduced ? 5 : crit ? 26 : 10;
    var pal = PALETTES[this.world];
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      var sp = rand(40, crit ? 210 : 130);
      this.parts.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: rand(0.4, 0.9),
        max: 0.9,
        size: rand(1.1, crit ? 3.4 : 2.4),
        color: i % 5 === 0 ? '#d8b25a' : i % 3 === 0 ? '#fff6e3' : pal.accent
      });
    }
    // 连点 + 宠物 + 无人机同时冒粒子时兜个底，别让数组无限增长
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
    this.rings.push({ x: x, y: y, r: this.r * 0.16, life: 1, crit: !!crit });
    if (crit) this.kick = 1;
  };

  // 宠物在星球上刨出一小撮星尘（游戏里每 1.7 秒叫一次）
  PlanetScene.prototype.collect = function () {
    if (!this.pets.length) return;
    var p = null;
    for (var i = 0; i < this.pets.length; i++) {
      if (this.pets[i].hop <= 0) {
        p = this.pets[i];
        break;
      }
    }
    if (!p) p = this.pets[Math.floor(Math.random() * this.pets.length)];
    var pd = this.petPos(p);
    this.sparkle(pd.x, pd.y + this.r * 0.06);
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
    if (this.onCollect) this.onCollect(pd.x, pd.y);
  };

  PlanetScene.prototype.kickIt = function () {
    this.kick = 1;
  };

  /* ---------- 更新 ---------- */
  PlanetScene.prototype.update = function (dt) {
    this.time = timeInfo();
    var cfg = WX[this.weather.kind] || WX.clear;
    var i, s;

    this.texOff += dt * this.r * (this.reduced ? 0.03 : 0.075);
    this.kick = Math.max(0, this.kick - dt * 2.6);

    // 雨
    for (i = 0; i < this.drops.length; i++) {
      var d = this.drops[i];
      d.y += d.v * dt * (0.5 + cfg.rain);
      d.x -= dt * 0.08;
      if (d.y > 1.05) {
        d.y = -1.05;
        d.x = rand(-1, 1);
      }
    }
    // 雪
    for (i = 0; i < this.flakes.length; i++) {
      var f = this.flakes[i];
      f.y += f.v * dt;
      f.x += Math.sin(this.t * 0.9 + f.ph) * 0.22 * dt;
      if (f.y > 1.05) {
        f.y = -1.05;
        f.x = rand(-1, 1);
      }
    }
    // 雷
    if (cfg.light) {
      this.boltTimer -= dt;
      if (this.boltTimer <= 0) {
        this.boltTimer = rand(4, 11);
        this.boltFlash = 1;
        var pts = [],
          bx = this.cx + rand(-this.r, this.r),
          by = this.h * 0.12;
        for (var k = 0; k < 6; k++) {
          pts.push({
            x: bx + rand(-this.r * 0.25, this.r * 0.25),
            y: by + (this.cy - this.r * 0.9 - by) * (k / 5)
          });
        }
        this.bolt = { pts: pts, t: 0.5 };
      }
    }
    if (this.bolt) {
      this.bolt.t -= dt;
      if (this.bolt.t <= 0) this.bolt = null;
    }
    this.boltFlash = Math.max(0, this.boltFlash - dt * 2.4);

    // 宠物踱步：走一会儿、停一会儿、偶尔蹦一下，靠近边缘会转身
    for (i = 0; i < this.pets.length; i++) {
      s = this.pets[i];
      if (!s.sp) s.sp = rand(0.26, 0.52);
      if (s.pause > 0) {
        s.pause = Math.max(0, s.pause - dt);
      } else if (s.sp) {
        s.a += s.dir * s.sp * dt;
        // 每走一阵子就停一下，看起来像在四处张望
        if (Math.random() < dt * 0.35) s.pause = rand(0.5, 2.2);
      }
      if (s.a < 0.48) {
        s.a = 0.48;
        s.dir = 1;
        s.pause = Math.max(s.pause, 0.5);
      }
      if (s.a > 2.66) {
        s.a = 2.66;
        s.dir = -1;
        s.pause = Math.max(s.pause, 0.5);
      }
      // 蹦跳：hop 从 1 衰减到 0，绘制时按它做上下起伏
      s.hopT = (s.hopT == null ? 3 : s.hopT) - dt;
      if (s.hopT <= 0) {
        s.hopT = rand(2.4, 7.5);
        s.hop = 1;
        s.pause = Math.max(s.pause, rand(0.25, 0.7));
      }
      if (s.hop > 0) s.hop = Math.max(0, s.hop - dt * 1.6);
    }

    // 无人机巡航
    for (i = 0; i < this.drones.length; i++) {
      s = this.drones[i];
      s.a += s.sp * dt;
      if (s.dive > 0) {
        s.dive = Math.max(0, s.dive - dt * 2.2);
      } else {
        s.cooldown -= dt;
        if (s.cooldown <= 0) {
          s.dive = 1;
          s.cooldown = rand(2.4, 6.4);
        }
      }
    }

    // 点击粒子
    for (i = this.parts.length - 1; i >= 0; i--) {
      var p = this.parts[i];
      p.vy += 90 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.985;
      p.life -= dt;
      if (p.life <= 0) this.parts.splice(i, 1);
    }
    // 涟漪
    for (i = this.rings.length - 1; i >= 0; i--) {
      var rg = this.rings[i];
      rg.life -= dt * 1.5;
      rg.r += dt * this.r * 1.5;
      if (rg.life <= 0) this.rings.splice(i, 1);
    }
  };

  PlanetScene.prototype.sparkle = function (x, y) {
    var pal = PALETTES[this.world];
    for (var i = 0; i < 14; i++) {
      var a = Math.random() * TAU,
        sp = rand(20, 90);
      this.parts.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: rand(0.35, 0.8),
        max: 0.8,
        size: rand(1, 2.2),
        color: i % 3 ? '#e3c27a' : pal.accent
      });
    }
  };

  /* ============================================================
     绘制
     ============================================================ */
  PlanetScene.prototype.draw = function () {
    var ctx = this.ctx,
      w = this.w,
      h = this.h;
    var pal = PALETTES[this.world];
    var cfg = WX[this.weather.kind] || WX.clear;
    var t = this.time;

    ctx.clearRect(0, 0, w, h);

    /* 天空 + 星云：三块全屏渐变很贵，缓存成一张离屏图，每帧只 drawImage */
    this.drawSky(pal);

    this.drawStars();
    // 星洞没有日月：天幕本身就被吸积盘照亮
    if (this.world < 13) this.drawCelestial();
    if (this.world >= 13) this.drawHole();
    else if (this.world >= 8) this.drawAnomaly();
    else this.drawPlanet();
    this.drawDrones();
    this.drawPets();
    this.drawParticles();
    this.drawWeatherSky(cfg);
    this.drawVignette();
  };

  /* 静态背景层：渐变 + 星云一次性画进离屏画布。
     天色按 1 分钟量化（一分钟内的渐变肉眼看不出差别），
     所以一小时只重建 60 次，每帧省下三块全屏渐变的填充。 */
  PlanetScene.prototype.drawSky = function (pal) {
    var w = this.w,
      h = this.h;
    var hour = Math.max(0, Math.min(24, Math.round(this.time.hour * 60) / 60));
    var sk = skyOf(pal, hour);
    var key = this.world + '|' + w + 'x' + h + '|' + sk.top + '|' + sk.bot;
    if (key !== this._skyKey || !this._skyCv) {
      var cv = this._skyCv || (this._skyCv = document.createElement('canvas'));
      if (cv.width !== this.cv.width || cv.height !== this.cv.height) {
        cv.width = this.cv.width;
        cv.height = this.cv.height;
      }
      var g2 = cv.getContext('2d');
      g2.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g2.clearRect(0, 0, w, h);
      var g = g2.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, sk.top);
      g.addColorStop(1, sk.bot);
      g2.fillStyle = g;
      g2.fillRect(0, 0, w, h);
      g2.save();
      g2.globalCompositeOperation = 'lighter';
      var n1 = g2.createRadialGradient(w * 0.16, h * 0.16, 0, w * 0.16, h * 0.16, w * 0.48);
      n1.addColorStop(0, rgba(pal.accent, 0.16));
      n1.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = n1;
      g2.fillRect(0, 0, w, h);
      var n2 = g2.createRadialGradient(w * 0.88, h * 0.1, 0, w * 0.88, h * 0.1, w * 0.36);
      n2.addColorStop(0, rgba(pal.planet.light, 0.1));
      n2.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = n2;
      g2.fillRect(0, 0, w, h);
      g2.restore();
      this._skyKey = key;
    }
    this.ctx.drawImage(this._skyCv, 0, 0, w, h);
  };

  PlanetScene.prototype.drawStars = function () {
    var a = clamp(1 - this.time.daylight * 1.9, 0, 1);
    if (a < 0.02) return;
    var ctx = this.ctx;
    for (var i = 0; i < this.stars.length; i++) {
      var s = this.stars[i];
      var tw = this.reduced ? 0.85 : 0.5 + 0.5 * Math.sin(this.t * s.sp + s.ph);
      ctx.globalAlpha = a * tw * s.a;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x * this.w, s.y * this.h, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  PlanetScene.prototype.drawCelestial = function () {
    var ctx = this.ctx,
      w = this.w,
      h = this.h,
      t = this.time,
      r = this.r;

    if (t.daylight > 0.01) {
      var x = w * (0.1 + 0.8 * t.sunT);
      var y = h * 1.02 - Math.sin(Math.PI * t.sunT) * h * 0.78;
      var sr = Math.max(9, r * 0.17);
      var sg = ctx.createRadialGradient(x, y, 0, x, y, sr * 6);
      sg.addColorStop(0, 'rgba(255,244,205,' + 0.5 * t.daylight + ')');
      sg.addColorStop(0.3, 'rgba(255,205,140,' + 0.16 * t.daylight + ')');
      sg.addColorStop(1, 'rgba(255,180,110,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(x, y, sr * 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,252,232,' + 0.9 * t.daylight + ')';
      ctx.beginPath();
      ctx.arc(x, y, sr, 0, TAU);
      ctx.fill();
    }

    var night = clamp(1 - t.daylight * 2.4, 0, 1);
    if (night > 0.03) {
      var mx = w * (0.12 + 0.76 * t.moonT);
      var my = h * 1.0 - Math.sin(Math.PI * t.moonT) * h * 0.62;
      var mr = Math.max(7, r * 0.12);
      var mg = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 4.2);
      mg.addColorStop(0, 'rgba(230,223,206,' + 0.22 * night + ')');
      mg.addColorStop(1, 'rgba(230,223,206,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 4.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(240,234,219,' + 0.92 * night + ')';
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(206,197,178,' + 0.35 * night + ')';
      ctx.beginPath();
      ctx.arc(mx - mr * 0.3, my + mr * 0.2, mr * 0.22, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(mx + mr * 0.35, my - mr * 0.3, mr * 0.15, 0, TAU);
      ctx.fill();
    }
  };

  PlanetScene.prototype.drawRing = function (front) {
    var ctx = this.ctx,
      pal = PALETTES[this.world],
      r = this.r;
    var tilt = pal.ring.tilt;
    ctx.save();
    ctx.translate(this.cx, this.cy);
    ctx.rotate(tilt);
    // 环形星的渐变只随星球和大小变，缓存复用
    var rk = this.world + '|' + r;
    if (this._ringKey !== rk || !this._ringGrad) {
      var grad = ctx.createLinearGradient(-r * 1.7, 0, r * 1.7, 0);
      grad.addColorStop(0, rgba(pal.planet.dark, 0.05));
      grad.addColorStop(0.3, pal.ring.color);
      grad.addColorStop(0.62, rgba(pal.planet.light, 0.85));
      grad.addColorStop(1, rgba(pal.planet.dark, 0.05));
      this._ringGrad = grad;
      this._ringKey = rk;
    }
    var grad = this._ringGrad;

    ctx.beginPath();
    if (front) ctx.ellipse(0, 0, r * 1.62, r * 0.4, 0, 0, Math.PI);
    else ctx.ellipse(0, 0, r * 1.62, r * 0.4, 0, Math.PI, TAU);
    ctx.strokeStyle = grad;
    ctx.globalAlpha = front ? 0.55 : 0.3;
    ctx.lineWidth = Math.max(2, r * 0.15);
    ctx.stroke();

    // 外侧细环
    ctx.beginPath();
    if (front) ctx.ellipse(0, 0, r * 1.86, r * 0.46, 0, 0, Math.PI);
    else ctx.ellipse(0, 0, r * 1.86, r * 0.46, 0, Math.PI, TAU);
    ctx.globalAlpha = front ? 0.34 : 0.18;
    ctx.lineWidth = Math.max(1, r * 0.03);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  /* ===================== 第二宇宙：两颗星洞（world 13 / 14） =====================
     它们不走 drawAnomaly 的「换色天体」老路，而是两颗真正的引力怪物：
       13 噬星深渊 —— 事件视界 / 七层吸积盘 / 多普勒增亮的光子环 / 极向喷流 / 落入的光
       14 双生虫洞 —— 两个互相绕转的视界 / 旋转喉管 / 双向粒子流 / 同步双环
     几何中心仍是 cx / cy / r：点击判定、无人机、宠物站位全部不用改。 */
  var HOLE_PAL = {
    13: {
      accent: '#ffb03a',
      hot: '#fff7dc',
      mid: '#ff8c1e',
      deep: '#2a0700',
      glow: 'rgba(255,150,45,',
      planet: { base: '#1a0600', light: '#ffd9a0', dark: '#000000', blotch: '#ff8c1e', blotch2: '#ffd24a' },
      ring: { color: '#ffb03a', tilt: 0.2 },
      sky: [
        { h: 0, top: '#0d0502', bot: '#030101' },
        { h: 6, top: '#1a0a04', bot: '#070201' },
        { h: 9, top: '#40200a', bot: '#120601' },
        { h: 14, top: '#4a240c', bot: '#160702' },
        { h: 19, top: '#2a1006', bot: '#0a0301' },
        { h: 24, top: '#0d0502', bot: '#030101' }
      ]
    },
    14: {
      accent: '#8ff2ff',
      hot: '#eaffff',
      mid: '#4fd4ff',
      deep: '#0a0420',
      glow: 'rgba(120,220,255,',
      planet: { base: '#05021a', light: '#d8ffff', dark: '#000000', blotch: '#4fd4ff', blotch2: '#a98bff' },
      ring: { color: '#8ff2ff', tilt: -0.3 },
      sky: [
        { h: 0, top: '#050316', bot: '#020109' },
        { h: 6, top: '#0a0524', bot: '#040210' },
        { h: 9, top: '#140a3a', bot: '#070216' },
        { h: 14, top: '#170c42', bot: '#08021a' },
        { h: 19, top: '#0b0526', bot: '#040211' },
        { h: 24, top: '#050316', bot: '#020109' }
      ]
    }
  };
  // 覆盖调色板：13 原先留给旧「殖民星」，现在归噬星深渊；14 补上
  PALETTES[13] = HOLE_PAL[13];
  PALETTES[14] = HOLE_PAL[14];

  PlanetScene.prototype.drawHole = function () {
    var ctx = this.ctx,
      r = this.r,
      t = this.t,
      kick = this.kick || 0,
      dl = this.time.daylight;
    var P = PALETTES[this.world] || HOLE_PAL[13];
    var sh = kick > 0 && !this.reduced ? Math.sin(t * 80) * r * 0.025 * kick : 0;
    var cx = this.cx + sh,
      cy = this.cy;
    var two = this.world === 14;

    ctx.save();

    /* 外层辉光：整颗天体的存在感，特效拉满靠它先垫底 */
    var halo = ctx.createRadialGradient(cx, cy, r * 0.28, cx, cy, r * 2.25);
    halo.addColorStop(0, P.glow + (0.4 + 0.2 * dl) + ')');
    halo.addColorStop(0.4, P.glow + (0.16 + 0.1 * dl) + ')');
    halo.addColorStop(1, P.glow + '0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.6, 0, TAU);
    ctx.fill();

    if (!two) {
      /* ---------------- 13 噬星深渊 ---------------- */
      // 极向喷流：从两极喷出的相对论射流
      ctx.save();
      ctx.translate(cx, cy);
      for (var sg = -1; sg <= 1; sg += 2) {
        var jg = ctx.createLinearGradient(0, 0, 0, sg * r * 2.1);
        jg.addColorStop(0, P.glow + (0.5 + 0.25 * dl) + ')');
        jg.addColorStop(0.45, P.glow + '0.14)');
        jg.addColorStop(1, P.glow + '0)');
        ctx.fillStyle = jg;
        ctx.beginPath();
        ctx.moveTo(-r * 0.05, 0);
        ctx.lineTo(r * 0.05, 0);
        ctx.lineTo(r * 0.4, sg * r * 2.5);
        ctx.lineTo(-r * 0.4, sg * r * 2.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 吸积盘主体：内圈接近圆形、外圈越压越扁，像一张斜着看的盘
      for (var lay = 0; lay < 3; lay++) {
        var rad = r * (0.64 + lay * 0.56);
        var ys = 0.74 - lay * 0.22;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.3 + t * 0.05);
        ctx.scale(1, ys);
        var dg2 = ctx.createRadialGradient(0, 0, rad * 0.42, 0, 0, rad);
        dg2.addColorStop(0, 'rgba(0,0,0,0)');
        dg2.addColorStop(0.4, rgba(P.deep, 0.18 + 0.18 * dl));
        dg2.addColorStop(0.68, rgba(P.mid, 0.38 + 0.3 * dl));
        dg2.addColorStop(0.87, rgba(P.hot, 0.5 + 0.34 * dl));
        dg2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = dg2;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // 盘上的流纹：两层极细亮弧反向转，模拟物质高速绕转
      for (var flow = 0; flow < 2; flow++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (flow ? -0.9 : 0.7));
        ctx.scale(1, 0.3);
        ctx.strokeStyle = rgba(flow ? P.hot : P.mid, 0.35 + 0.25 * dl);
        ctx.lineWidth = Math.max(1, r * 0.014);
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.95 + flow * 0.28), 0.35, 2.2);
        ctx.stroke();
        ctx.restore();
      }

      // 多普勒增亮：靠近观察者的一侧更亮；不用大 shadowBlur，免得糊成白团
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.62);
      ctx.scale(1, 0.3);
      var dg = ctx.createLinearGradient(-r, 0, r, 0);
      dg.addColorStop(0, rgba(P.mid, 0.1));
      dg.addColorStop(0.72, rgba(P.hot, 0.85));
      dg.addColorStop(1, rgba(P.hot, 0.25));
      ctx.strokeStyle = dg;
      ctx.lineWidth = r * 0.05;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, -0.6, 0.66);
      ctx.stroke();
      ctx.restore();

      // 引力透镜亮边 + 事件视界
      var ev = r * 0.47;
      var rim = ctx.createRadialGradient(cx, cy, ev * 0.9, cx, cy, ev * 1.16);
      rim.addColorStop(0, rgba(P.hot, 0.92));
      rim.addColorStop(0.55, rgba(P.mid, 0.58));
      rim.addColorStop(1, P.glow + '0)');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(cx, cy, ev * 1.16, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(cx, cy, ev, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(P.hot, 0.45 + 0.2 * dl);
      ctx.lineWidth = Math.max(1, r * 0.009);
      ctx.beginPath();
      ctx.arc(cx, cy, ev * 1.015, 0, TAU);
      ctx.stroke();

      // 螺旋落入的光：一圈圈被撕碎、加速、消失
      var pts = this._holePts;
      if (!pts) {
        pts = this._holePts = [];
        var rng = mulberry32(9137);
        for (var i = 0; i < 48; i++) {
          pts.push({
            a0: rng() * TAU,
            d0: 0.4 + rng() * 0.55,
            sp: 0.45 + rng() * 1.15,
            sz: 0.8 + rng() * 1.5,
            ph: rng() * TAU
          });
        }
      }
      for (var j = 0; j < pts.length; j++) {
        var q = pts[j];
        var prog = (t * 0.3 * q.sp + q.ph) % 1;
        var rad = r * (1.45 - 1.02 * prog);
        var an = q.a0 + prog * 5.4 + t * 0.22;
        var px = cx + Math.cos(an) * rad;
        var py = cy + Math.sin(an) * rad * 0.55;
        var al = Math.sin(prog * Math.PI) * 0.9;
        ctx.fillStyle = rgba(q.sz > 1.6 ? P.hot : P.mid, al);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.6, q.sz * (r / 220)), 0, TAU);
        ctx.fill();
      }
    } else {
      /* ---------------- 14 双生虫洞 ---------------- */
      var ang2 = t * 0.26;
      var sep = r * 0.6;
      var ax = cx - Math.cos(ang2) * sep;
      var ay = cy - Math.sin(ang2) * sep * 0.26;
      var bx = cx + Math.cos(ang2) * sep;
      var by = cy + Math.sin(ang2) * sep * 0.26;
      var hr = r * 0.33;

      // 喉管：两洞之间被撕开的时空通道
      for (var k = 0; k < 4; k++) {
        ctx.save();
        ctx.strokeStyle = rgba(k % 2 ? P.hot : P.accent, 0.42 - k * 0.06);
        ctx.lineWidth = r * (0.26 - k * 0.052);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        var mx = (ax + bx) / 2,
          my = (ay + by) / 2 - r * 0.14;
        ctx.quadraticCurveTo(mx, my + Math.sin(t * 1.4 + k * 0.8) * r * 0.09, bx, by);
        ctx.stroke();
        ctx.restore();
      }

      // 双向粒子流：在喉管里对撞、回弹
      for (var i2 = 0; i2 < 34; i2++) {
        var pr = (t * 0.55 + i2 / 34) % 1;
        var d2 = i2 % 2 ? pr : 1 - pr;
        var px2 = ax + (bx - ax) * d2;
        var py2 = ay + (by - ay) * d2 - Math.sin(d2 * Math.PI) * r * 0.17;
        ctx.fillStyle = rgba(i2 % 2 ? P.hot : P.accent, 0.72);
        ctx.beginPath();
        ctx.arc(px2, py2, Math.max(0.8, r * 0.013), 0, TAU);
        ctx.fill();
      }

      // 两个视界：各带一圈反向旋转的吸积环
      function drawEye(hx, hy, rot, col) {
        var rg = ctx.createRadialGradient(hx, hy, hr * 0.88, hx, hy, hr * 1.42);
        rg.addColorStop(0, rgba(col, 0.95));
        rg.addColorStop(0.5, rgba(col, 0.4));
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(hx, hy, hr * 1.42, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, TAU);
        ctx.fill();
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(rot);
        ctx.scale(1, 0.4);
        ctx.strokeStyle = rgba(col, 0.7 + 0.25 * dl);
        ctx.lineWidth = Math.max(1.5, r * 0.02);
        ctx.setLineDash([r * 0.26, r * 0.11]);
        ctx.lineDashOffset = -rot * r * 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, hr * 1.2, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      drawEye(ax, ay, t * 0.95, P.hot);
      drawEye(bx, by, -t * 0.95, P.accent);

      // 同步双环：外圈反向旋转，脉冲同频
      for (var e = 0; e < 2; e++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (e ? -0.3 : 0.3));
        ctx.strokeStyle = rgba(e ? P.accent : P.hot, 0.16 + 0.12 * dl);
        ctx.lineWidth = Math.max(1, r * 0.008);
        ctx.setLineDash([r * 0.3, r * 0.18]);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * (1.18 + e * 0.16), r * (0.46 + e * 0.06), 0, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 同步率脉冲：两个视界之间的能量桥
      var pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
      ctx.strokeStyle = rgba(P.hot, 0.2 + 0.4 * pulse);
      ctx.lineWidth = Math.max(1, r * 0.01);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    ctx.restore();
  };

  /* ---------- 第二宇宙：六种宇宙异象 ----------
     第二宇宙不再画「换色的星球」，而是六种形态完全不同的天体结构：
     0 黑洞吸积盘、1 熵增残骸、2 潮汐波带、3 镜像棱镜、4 逆熵晶核、5 戴森环带。
     几何中心仍是 this.cx / cy / r，所以点击判定、宠物站位、无人机巡航都不用改。 */
  function hexPath(ctx, x, y, sz, rot) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = rot + (i / 6) * TAU;
      var px = x + Math.cos(a) * sz,
        py = y + Math.sin(a) * sz;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  PlanetScene.prototype.drawAnomaly = function () {
    var ctx = this.ctx;
    var pal = PALETTES[this.world] || PALETTES[0];
    var r = this.r;
    var kick = this.kick || 0;
    var sh = kick > 0 && !this.reduced ? Math.sin(this.t * 70) * r * 0.02 * kick : 0;
    var cx = this.cx + sh,
      cy = this.cy;
    var t = this.t;
    var dl = this.time.daylight;
    var lite = pal.planet.light,
      dark = pal.planet.dark,
      base = pal.planet.base,
      acc = pal.accent;
    var idx = this.world - 8;

    ctx.save();

    if (idx === 0) {
      /* 引力星：黑洞 + 旋转吸积盘 + 光子环 */
      for (var i = 2; i >= 0; i--) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (0.55 - i * 0.14));
        ctx.scale(1, 0.3);
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.98 + i * 0.3), 0, TAU);
        ctx.strokeStyle = rgba(i === 1 ? acc : lite, 0.1 + 0.16 * dl + i * 0.035);
        ctx.lineWidth = r * (0.11 - i * 0.022);
        ctx.stroke();
        ctx.restore();
      }
      var bh = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r * 0.66);
      bh.addColorStop(0, 'rgba(0,0,0,1)');
      bh.addColorStop(0.7, 'rgba(0,0,0,0.94)');
      bh.addColorStop(1, rgba(dark, 0));
      ctx.fillStyle = bh;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.66, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.66, 0, TAU);
      ctx.strokeStyle = rgba(lite, 0.5 + 0.4 * dl);
      ctx.lineWidth = Math.max(1.4, r * 0.034);
      ctx.stroke();
    } else if (idx === 1) {
      /* 熵增星：中心残核 + 向外漂散的不规则碎块 */
      var core = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.62);
      core.addColorStop(0, rgba(acc, 0.5 + 0.35 * dl));
      core.addColorStop(0.6, rgba(base, 0.4));
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.62, 0, TAU);
      ctx.fill();
      for (var j = 0; j < 22; j++) {
        var a = j * 2.399 + t * 0.07 * ((j % 3) + 1);
        var rad = r * (0.5 + (((j * 37) % 100) / 100) * 0.9);
        var x = cx + Math.cos(a) * rad,
          y = cy + Math.sin(a) * rad * 0.78;
        var sz = r * (0.045 + (((j * 53) % 40) / 400));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * 0.45 + j);
        ctx.beginPath();
        ctx.moveTo(-sz, -sz * 0.6);
        ctx.lineTo(sz * 0.8, -sz * 0.95);
        ctx.lineTo(sz, sz * 0.5);
        ctx.lineTo(-sz * 0.4, sz);
        ctx.closePath();
        ctx.fillStyle = rgba(j % 4 ? base : acc, 0.3 + 0.3 * dl);
        ctx.fill();
        ctx.restore();
      }
    } else if (idx === 2) {
      /* 潮汐星：六层错相位的光波带，上下轻摆 */
      for (var k = 0; k < 6; k++) {
        var yy = cy + (k - 2.5) * r * 0.24;
        var amp = r * (0.08 + k * 0.014);
        ctx.beginPath();
        var first = true;
        for (var xx = -r * 1.15; xx <= r * 1.15; xx += r * 0.06) {
          var yy2 = yy + Math.sin(xx / (r * 0.3) + t * (1.05 + k * 0.17) + k * 1.7) * amp;
          if (first) {
            ctx.moveTo(cx + xx, yy2);
            first = false;
          } else ctx.lineTo(cx + xx, yy2);
        }
        ctx.strokeStyle = rgba(k % 2 ? acc : lite, 0.16 + 0.14 * dl + k * 0.015);
        ctx.lineWidth = Math.max(1.1, r * (0.014 + k * 0.004));
        ctx.stroke();
      }
      var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.7);
      glow.addColorStop(0, rgba(acc, 0.28 + 0.2 * dl));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.7, 0, TAU);
      ctx.fill();
    } else if (idx === 3) {
      /* 镜像星：旋转三棱镜 + 反过来的倒影 */
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.32);
      for (var m = 0; m < 3; m++) {
        var a1 = (m / 3) * TAU,
          a2 = ((m + 1) / 3) * TAU;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a1) * r * 0.92, Math.sin(a1) * r * 0.92);
        ctx.lineTo(Math.cos(a2) * r * 0.92, Math.sin(a2) * r * 0.92);
        ctx.closePath();
        ctx.fillStyle = rgba(m % 2 ? acc : lite, 0.18 + 0.2 * dl);
        ctx.fill();
        ctx.strokeStyle = rgba(lite, 0.45 + 0.35 * dl);
        ctx.lineWidth = Math.max(1, r * 0.012);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.translate(cx, cy + r * 0.95);
      ctx.scale(1, -0.5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.55, -r * 0.5);
      ctx.lineTo(-r * 0.5, -r * 0.55);
      ctx.closePath();
      ctx.fillStyle = rgba(acc, 0.4);
      ctx.fill();
      ctx.restore();
    } else if (idx === 4) {
      /* 逆熵星：缓慢生长的六角冰晶簇 */
      for (var q = 0; q < 7; q++) {
        var aa = q * 2.399 + t * 0.09;
        var rr2 = r * (0.3 + (((q * 29) % 100) / 140));
        var qx = cx + Math.cos(aa) * rr2,
          qy = cy + Math.sin(aa) * rr2 * 0.85;
        var qsz = r * (0.1 + (((q * 17) % 50) / 240)) * (1 + 0.09 * Math.sin(t * 1.5 + q));
        hexPath(ctx, qx, qy, qsz, t * 0.18 + q * 0.4);
        ctx.strokeStyle = rgba(q % 2 ? acc : lite, 0.4 + 0.32 * dl);
        ctx.lineWidth = Math.max(1, r * 0.011);
        ctx.stroke();
        ctx.fillStyle = rgba(lite, 0.05 + 0.05 * dl);
        ctx.fill();
      }
      var ic = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.4);
      ic.addColorStop(0, rgba(lite, 0.55 + 0.35 * dl));
      ic.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ic;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.4, 0, TAU);
      ctx.fill();
    } else {
      /* 殖民星：巨型戴森环 + 分段节点 + 沿环流动的光 */
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.sin(t * 0.14) * 0.1);
      ctx.scale(1, 0.44);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.02, 0, TAU);
      ctx.strokeStyle = rgba(acc, 0.3 + 0.28 * dl);
      ctx.lineWidth = r * 0.045;
      ctx.stroke();
      ctx.restore();
      for (var n2 = 0; n2 < 30; n2++) {
        var an = (n2 / 30) * TAU + t * 0.11;
        var nx = cx + Math.cos(an) * r * 1.02;
        var ny = cy + Math.sin(an) * r * 1.02 * 0.44;
        var front = Math.sin(an) > 0;
        ctx.fillStyle = rgba(front ? lite : acc, front ? 0.75 : 0.3);
        var ns = r * (front ? 0.024 : 0.018);
        ctx.fillRect(nx - ns, ny - ns, ns * 2, ns * 2);
      }
      var hub = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.5);
      hub.addColorStop(0, rgba(lite, 0.6 + 0.3 * dl));
      hub.addColorStop(0.5, rgba(acc, 0.25));
      hub.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hub;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.5, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  };

  PlanetScene.prototype.drawPlanet = function () {
    var ctx = this.ctx,
      pal = PALETTES[this.world],
      r = this.r;
    var sh = this.kick > 0 && !this.reduced ? Math.sin(this.t * 70) * r * 0.022 * this.kick : 0;
    var cx = this.cx + sh,
      cy = this.cy;
    var t = this.time;
    var dl = t.daylight,
      night = 1 - dl;
    var cfg = WX[this.weather.kind] || WX.clear;

    this.drawRing(0);

    // 大气光晕
    var atm = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.6);
    atm.addColorStop(0, rgba(pal.planet.light, 0.3 + 0.22 * dl));
    atm.addColorStop(0.55, rgba(pal.accent, 0.1 + 0.1 * dl));
    atm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = atm;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.6, 0, TAU);
    ctx.fill();

    if (!this.texture) this.texture = this.makeTexture();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.clip();

    // 表面纹理（水平平移做自转）
    var tw = r * 3.4,
      th = r * 2.45;
    var off = ((this.texOff % tw) + tw) % tw;
    for (var i = -1; i <= 1; i++) {
      ctx.drawImage(this.texture, cx - tw / 2 - off + i * tw, cy - th / 2, tw, th);
    }

    // 光照
    var sx = cx + (t.sunT - 0.5) * r * 2.2;
    var sy = cy - r * 0.8;
    var lg = ctx.createRadialGradient(sx, sy, r * 0.04, sx, sy, r * 1.95);
    lg.addColorStop(0, 'rgba(255,250,240,' + (0.24 + 0.26 * dl) + ')');
    lg.addColorStop(0.5, 'rgba(255,250,240,0.05)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // 夜面压暗
    var dg = ctx.createLinearGradient(sx, sy, cx * 2 - sx, cy * 2 - sy);
    dg.addColorStop(0, 'rgba(10,8,6,0)');
    dg.addColorStop(0.5, 'rgba(10,8,6,' + (0.22 + 0.42 * night) + ')');
    dg.addColorStop(1, 'rgba(8,7,5,' + (0.45 + 0.4 * night) + ')');
    ctx.fillStyle = dg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // 城市灯
    if (night > 0.2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var j = 0; j < this.lights.length; j++) {
        var L = this.lights[j];
        var a = night * (0.35 + 0.3 * Math.sin(this.t * 1.4 + L.ph));
        ctx.fillStyle = rgba('#d9a472', clamp(a, 0, 0.8));
        ctx.beginPath();
        ctx.arc(cx + L.x * r, cy + L.y * r, Math.max(0.6, L.s * r), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    this.drawPlanetWeather(cfg, cx, cy);

    ctx.restore();

    // 晨昏线边缘光
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, r - 1), 0, TAU);
    var rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rim.addColorStop(0, rgba(pal.planet.light, 0.6));
    rim.addColorStop(0.4, rgba(pal.planet.light, 0.1));
    rim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1.2, r * 0.014);
    ctx.stroke();
    ctx.restore();

    this.drawRing(1);
  };

  // 星球表面的天气：云、雨、雪、雾、雷光（已经裁剪在星球圆内）
  PlanetScene.prototype.drawPlanetWeather = function (cfg, cx, cy) {
    var ctx = this.ctx,
      r = this.r,
      i;

    // 云
    if (cfg.clouds > 0.05 && this.clouds.length) {
      for (i = 0; i < this.clouds.length; i++) {
        var c = this.clouds[i];
        var nx = ((c.x + this.t * c.sp + 1.3) % 2.6) - 1.3;
        var px = cx + nx * r,
          py = cy + c.y * r;
        var rad = c.s * r * 0.55;
        var cg = ctx.createRadialGradient(px, py, 0, px, py, rad);
        cg.addColorStop(0, 'rgba(244,239,225,' + 0.26 * cfg.clouds * c.a + ')');
        cg.addColorStop(0.6, 'rgba(244,239,225,' + 0.1 * cfg.clouds * c.a + ')');
        cg.addColorStop(1, 'rgba(244,239,225,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, TAU);
        ctx.fill();
      }
    }

    // 雨
    if (this.drops.length) {
      ctx.beginPath();
      for (i = 0; i < this.drops.length; i++) {
        var d = this.drops[i];
        var x = cx + d.x * r,
          y = cy + d.y * r;
        ctx.moveTo(x, y);
        ctx.lineTo(x - r * 0.035, y + r * 0.11 * d.l);
      }
      ctx.strokeStyle = 'rgba(214,206,186,.55)';
      ctx.lineWidth = Math.max(0.8, r * 0.012);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 雪
    if (this.flakes.length) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (i = 0; i < this.flakes.length; i++) {
        var f = this.flakes[i];
        ctx.beginPath();
        ctx.arc(cx + f.x * r, cy + f.y * r, Math.max(0.7, f.s * r * 0.011), 0, TAU);
        ctx.fill();
      }
    }

    // 雾
    if (cfg.fog > 0.05) {
      for (i = 0; i < 3; i++) {
        var fy = cy + (i - 1) * r * 0.45 + Math.sin(this.t * 0.4 + i) * r * 0.05;
        var fg = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
        fg.addColorStop(0, 'rgba(232,226,209,0)');
        fg.addColorStop(0.5, 'rgba(232,226,209,' + 0.16 * cfg.fog + ')');
        fg.addColorStop(1, 'rgba(232,226,209,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(cx + Math.sin(this.t * 0.3 + i) * r * 0.12, fy, r * 0.98, r * 0.16, 0, 0, TAU);
        ctx.fill();
      }
    }

    // 雷雨闪光
    if (this.boltFlash > 0.01) {
      ctx.fillStyle = 'rgba(226,219,201,' + this.boltFlash * 0.4 + ')';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  };

  // 采集无人机：小机身 + 两支旋翼，俯冲时亮一圈光
  PlanetScene.prototype.drawDrones = function () {
    if (!this.drones.length) return;
    var ctx = this.ctx;
    var pal = PALETTES[this.world];
    var list = this.drones.slice().sort(function (a, b) {
      return Math.sin(a.a) - Math.sin(b.a);
    });

    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      var p = this.dronePos(d);
      var depth = 0.78 + Math.sin(d.a) * 0.22;
      var s = Math.max(4.5, this.r * 0.085 * depth);
      var bob = Math.sin(this.t * 2.1 + d.ph) * s * 0.22;
      var x = p.x,
        y = p.y + bob;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(this.t * 1.3 + d.ph) * 0.1);

      // 采集时的一圈微光
      if (d.dive > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        var gg = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 3.2);
        gg.addColorStop(0, rgba(pal.accent, 0.4 * d.dive));
        gg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, s * 3.2, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // 机臂
      ctx.strokeStyle = 'rgba(243,236,222,.72)';
      ctx.lineWidth = Math.max(1, s * 0.11);
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, -s * 0.3);
      ctx.lineTo(s * 0.72, -s * 0.3);
      ctx.stroke();

      // 旋翼（转起来的样子，用扁椭圆糊一下）
      var spin = Math.abs(Math.cos(this.t * 16 + d.ph));
      ctx.fillStyle = 'rgba(255,250,240,' + (0.18 + spin * 0.3) + ')';
      ctx.beginPath();
      ctx.ellipse(-s * 0.72, -s * 0.3, s * 0.42, s * 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(s * 0.72, -s * 0.3, s * 0.42, s * 0.11, 0, 0, TAU);
      ctx.fill();

      // 立杆
      ctx.strokeStyle = 'rgba(243,236,222,.55)';
      ctx.lineWidth = Math.max(1, s * 0.09);
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, -s * 0.3);
      ctx.lineTo(-s * 0.3, 0);
      ctx.moveTo(s * 0.72, -s * 0.3);
      ctx.lineTo(s * 0.3, 0);
      ctx.stroke();

      // 机身
      ctx.fillStyle = '#f3ecde';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.52, s * 0.34, 0, 0, TAU);
      ctx.fill();

      // 采集舱（星球强调色）
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(0, s * 0.04, s * 0.2, 0, TAU);
      ctx.fill();

      // 下方小灯
      ctx.fillStyle = d.dive > 0.05 ? '#ffe9a8' : 'rgba(255,233,168,.45)';
      ctx.beginPath();
      ctx.arc(0, s * 0.3, Math.max(1, s * 0.09), 0, TAU);
      ctx.fill();

      ctx.restore();
    }
  };

  // 会呼吸的小家伙们：按 y 排序，离镜头近的后画
  PlanetScene.prototype.drawPets = function () {
    if (!this.pets.length) return;
    var art = global.DDPets;
    if (!art || !art.drawPetFace) return;
    var list = this.pets.slice().sort(
      function (a, b) {
        return this.petPos(a).y - this.petPos(b).y;
      }.bind(this)
    );
    var base = this.preview ? 0.9 : 1;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var pos = this.petPos(p);
      var depth = 0.86 + Math.sin(p.a) * 0.14;
      var size = Math.max(12, this.r * 0.28 * depth * base);
      // 蹦跳的抛物线：hop 1→0，先升后落
      var hop = p.hop > 0 ? Math.sin((1 - p.hop) * Math.PI) * 0.22 : 0;
      var breathe = 1 + Math.sin((this.t || 0) * 2.2 + p.ph) * 0.02;
      art.drawPetFace(
        this.ctx,
        pos.x + (p.dir < 0 ? 0 : 0),
        pos.y - size * hop * 0.55,
        size * (1 + hop * 0.06) * breathe,
        p.spec.id,
        p.spec.colors
      );
    }
  };

  PlanetScene.prototype.drawParticles = function () {
    var ctx = this.ctx;

    // 涟漪
    for (var i = 0; i < this.rings.length; i++) {
      var rg = this.rings[i];
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, TAU);
      ctx.strokeStyle = rgba(
        rg.crit ? '#d8b25a' : '#fff6e3',
        Math.max(0, rg.life) * (rg.crit ? 0.85 : 0.55)
      );
      ctx.lineWidth = Math.max(1, (rg.crit ? 3 : 2) * clamp(rg.life + 0.2, 0, 1));
      ctx.stroke();
    }

    // 火花
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var j = 0; j < this.parts.length; j++) {
      var p = this.parts[j];
      var a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  // 天空层的天气：闪电 + 阴天压暗
  PlanetScene.prototype.drawWeatherSky = function (cfg) {
    var ctx = this.ctx,
      w = this.w,
      h = this.h;

    if (cfg.tint > 0) {
      ctx.fillStyle = 'rgba(34,28,21,' + cfg.tint + ')';
      ctx.fillRect(0, 0, w, h);
    }

    if (this.bolt) {
      var a = clamp(this.bolt.t / 0.5, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(216,209,190,' + 0.16 * a + ')';
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      for (var i = 0; i < this.bolt.pts.length; i++) {
        var pt = this.bolt.pts[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = 'rgba(236,230,214,' + 0.9 * a + ')';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 14;
      ctx.shadowColor = '#c4d2d8';
      ctx.stroke();
      ctx.restore();
    }
  };

  PlanetScene.prototype.drawVignette = function () {
    var ctx = this.ctx,
      w = this.w,
      h = this.h;
    // 暗角渐变只跟尺寸有关，缓存起来，别每帧重建
    if (!this._vigGrad || this._vigW !== w || this._vigH !== h) {
      var g = ctx.createRadialGradient(
        w / 2,
        h * 0.52,
        Math.min(w, h) * 0.28,
        w / 2,
        h * 0.52,
        Math.max(w, h) * 0.78
      );
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.42)');
      this._vigGrad = g;
      this._vigW = w;
      this._vigH = h;
    }
    ctx.fillStyle = this._vigGrad;
    ctx.fillRect(0, 0, w, h);
  };

  /* ---------------- 导出 ---------------- */
  global.PlanetScene = PlanetScene;
  global.SceneKit = {
    PALETTES: PALETTES,
    WX: WX,
    timeInfo: timeInfo,
    skyOf: skyOf,
    kindFromCode: kindFromCode,
    iconOf: iconOf,
    labelOf: labelOf
  };
})(typeof window !== 'undefined' ? window : this);
