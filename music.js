/* ============================================================
   点点星球 · 背景音乐播放器  (music.js)
   纯 WebAudio 合成，不加载任何音频文件。
   10 首「氛围改编」曲目：只在设置里由玩家自己打开，默认静音。
   1 曲库  2 音频引擎  3 编曲调度  4 播放控制  5 面板
   ============================================================ */
(function (global) {
  'use strict';

  var $ = function (id) {
    return document.getElementById(id);
  };
  var LS_ON = 'aiweb.music.on';
  var LS_TRACK = 'aiweb.music.track';
  var LS_VOL = 'aiweb.music.vol';
  var QQ_NUM = '1130477466';

  /* ===================== 1. 曲库 =====================
     每首曲子只写「骨架」：速度、调、和弦级数、鼓型、音色，
     真正的音符由下面第 3 节的编曲器实时生成，所以不占任何体积。
     scale: 0 大调 / 1 小调 / 2 小调五声
     prog : 4 个和弦的级数（0 起）
     drums: soft / four / pop / rock / trap / house
     ===================================================== */
  var SCALES = [
    [0, 2, 4, 5, 7, 9, 11], // 大调
    [0, 2, 3, 5, 7, 8, 10], // 自然小调
    [0, 3, 5, 7, 10] // 小调五声
  ];

  var TRACKS = [
    {
      id: 'forya',
      name: 'For Ya',
      artist: '蒋小呢',
      tag: '温柔流行',
      bpm: 92,
      root: 57,
      scale: 1,
      prog: [0, 5, 3, 4],
      drums: 'soft',
      pad: 'triangle',
      lead: 'sine',
      arp: 0.55,
      mel: 0.35
    },
    {
      id: '520am',
      name: '5:20AM',
      artist: '凌晨五点的海',
      tag: '清晨电子',
      bpm: 108,
      root: 60,
      scale: 0,
      prog: [0, 4, 5, 3],
      drums: 'pop',
      pad: 'sawtooth',
      lead: 'triangle',
      arp: 0.7,
      mel: 0.4
    },
    {
      id: 'dancin',
      name: 'Dancin',
      artist: 'Krono Remix',
      tag: '律动电子',
      bpm: 118,
      root: 55,
      scale: 1,
      prog: [0, 3, 4, 4],
      drums: 'house',
      pad: 'sawtooth',
      lead: 'square',
      arp: 0.8,
      mel: 0.3
    },
    {
      id: 'astronomia',
      name: 'Astronomia',
      artist: '抬棺进行曲',
      tag: '燃向',
      bpm: 126,
      root: 53,
      scale: 1,
      prog: [0, 5, 3, 4],
      drums: 'four',
      pad: 'square',
      lead: 'sawtooth',
      arp: 0.85,
      mel: 0.5
    },
    {
      id: 'numb',
      name: 'Numb',
      artist: 'Linkin Park',
      tag: '摇滚',
      bpm: 110,
      root: 52,
      scale: 1,
      prog: [0, 5, 2, 6],
      drums: 'rock',
      pad: 'sawtooth',
      lead: 'triangle',
      arp: 0.45,
      mel: 0.45
    },
    {
      id: 'believer',
      name: 'Believer',
      artist: 'Imagine Dragons',
      tag: '驱动感',
      bpm: 125,
      root: 50,
      scale: 1,
      prog: [0, 5, 3, 6],
      drums: 'rock',
      pad: 'square',
      lead: 'sawtooth',
      arp: 0.5,
      mel: 0.4
    },
    {
      id: 'qifengle',
      name: '起风了',
      artist: '买辣椒也用券',
      tag: '叙事抒情',
      bpm: 78,
      root: 58,
      scale: 0,
      prog: [0, 4, 5, 3],
      drums: 'soft',
      pad: 'triangle',
      lead: 'sine',
      arp: 0.35,
      mel: 0.5
    },
    {
      id: 'reverse',
      name: '溯 Reverse',
      artist: 'Corsak',
      tag: '空灵',
      bpm: 100,
      root: 57,
      scale: 2,
      prog: [0, 3, 1, 4],
      drums: 'soft',
      pad: 'sine',
      lead: 'triangle',
      arp: 0.6,
      mel: 0.3
    },
    {
      id: 'alaska',
      name: '阿拉斯加海湾',
      artist: '深海失眠者',
      tag: '深夜',
      bpm: 84,
      root: 54,
      scale: 1,
      prog: [0, 5, 2, 4],
      drums: 'soft',
      pad: 'triangle',
      lead: 'sine',
      arp: 0.4,
      mel: 0.45
    },
    {
      id: 'hot105',
      name: '热爱105°C的你',
      artist: '阿肆',
      tag: '甜快',
      bpm: 122,
      root: 62,
      scale: 0,
      prog: [0, 3, 5, 4],
      drums: 'pop',
      pad: 'square',
      lead: 'triangle',
      arp: 0.75,
      mel: 0.5
    }
  ];

  function trackById(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i];
    return null;
  }
  function trackIndex(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return i;
    return -1;
  }
  function midiFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  /* ===================== 2. 音频引擎 ===================== */
  var AC = null,
    master = null,
    revSend = null,
    delSend = null;
  var vol = 0.3;
  var playing = false;
  var curId = null;
  var timer = null;
  var nextTime = 0;
  var step = 0;
  var patternCache = {};

  try {
    var v0 = parseFloat(localStorage.getItem(LS_VOL));
    if (isFinite(v0) && v0 >= 0 && v0 <= 1) vol = v0;
  } catch (e) {}

  // 程序生成混响脉冲（和 fx.js 同一套思路，不加载文件）
  function makeIR(c, sec, decay) {
    var sr = c.sampleRate,
      len = Math.max(1, Math.floor(sr * sec)),
      buf = c.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        var t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (ch ? 0.8 : 1);
      }
    }
    return buf;
  }

  function ensure() {
    if (AC) {
      if (AC.state === 'suspended') {
        try {
          AC.resume();
        } catch (e) {}
      }
      return AC;
    }
    var C = global.AudioContext || global.webkitAudioContext;
    if (!C) return null;
    try {
      AC = new C();
    } catch (e) {
      return null;
    }
    master = AC.createGain();
    master.gain.value = 0;
    var comp = AC.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 24;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.006;
    comp.release.value = 0.24;
    master.connect(comp);
    comp.connect(AC.destination);

    // 混响
    var rev = AC.createConvolver();
    try {
      rev.buffer = makeIR(AC, 2.8, 2.1);
    } catch (e) {}
    var rg = AC.createGain();
    rg.gain.value = 0.42;
    rev.connect(rg);
    rg.connect(master);
    revSend = AC.createGain();
    revSend.gain.value = 1;
    revSend.connect(rev);

    // 附点延迟，让拨弦有点尾巴
    var del = AC.createDelay(1.5);
    del.delayTime.value = 0.33;
    var fb = AC.createGain();
    fb.gain.value = 0.3;
    del.connect(fb);
    fb.connect(del);
    var dg = AC.createGain();
    dg.gain.value = 0.28;
    del.connect(dg);
    dg.connect(master);
    delSend = AC.createGain();
    delSend.gain.value = 1;
    delSend.connect(del);
    return AC;
  }

  function wetOn(bus, node, amt) {
    if (!bus || amt <= 0) return false;
    var g = AC.createGain();
    g.gain.value = amt;
    node.connect(g);
    g.connect(bus);
    return true;
  }
  function out(node, i) {
    node.connect(master);
    wetOn(revSend, node, i && i.wet !== undefined ? i.wet : 0.25);
    if (i && i.delay) wetOn(delSend, node, 0.22);
  }

  // 铺底：2 个微失谐振荡器 + 低通，慢起慢落
  function pad(t, dur, midi, type, gain) {
    for (var k = 0; k < 2; k++) {
      var o = AC.createOscillator(),
        g = AC.createGain(),
        f = AC.createBiquadFilter();
      o.type = type || 'triangle';
      o.frequency.value = midiFreq(midi);
      o.detune.value = k ? 7 : -7;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(900, t);
      f.frequency.linearRampToValueAtTime(2200, t + dur * 0.4);
      f.Q.value = 0.8;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain * (k ? 0.55 : 1), t + Math.min(0.6, dur * 0.3));
      g.gain.linearRampToValueAtTime(gain * 0.8, t + dur * 0.75);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.25);
      o.connect(f);
      f.connect(g);
      out(g, { wet: 0.35 });
      o.start(t);
      o.stop(t + dur + 0.4);
    }
  }

  // 贝斯：短促的三角波
  function bass(t, midi, dur, gain) {
    var o = AC.createOscillator(),
      g = AC.createGain(),
      f = AC.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.value = midiFreq(midi);
    f.type = 'lowpass';
    f.frequency.value = 620;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f);
    f.connect(g);
    out(g, { wet: 0.05 });
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // 拨弦 / 琶音
  function pluck(t, midi, gain, type) {
    var o = AC.createOscillator(),
      g = AC.createGain(),
      f = AC.createBiquadFilter();
    o.type = type || 'triangle';
    o.frequency.value = midiFreq(midi);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5200, t);
    f.frequency.exponentialRampToValueAtTime(1100, t + 0.36);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(f);
    f.connect(g);
    out(g, { wet: 0.3, delay: true });
    o.start(t);
    o.stop(t + 0.75);
  }

  // 主旋律：正弦 + 一点滑音
  function lead(t, midi, dur, gain) {
    var o = AC.createOscillator(),
      g = AC.createGain(),
      f = AC.createBiquadFilter();
    o.type = 'sine';
    o.frequency.setValueAtTime(midiFreq(midi) * 0.995, t);
    o.frequency.linearRampToValueAtTime(midiFreq(midi), t + 0.05);
    f.type = 'lowpass';
    f.frequency.value = 3400;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.03);
    g.gain.linearRampToValueAtTime(gain * 0.7, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f);
    f.connect(g);
    out(g, { wet: 0.32, delay: true });
    o.start(t);
    o.stop(t + dur + 0.08);
  }

  function kick(t, gain) {
    var o = AC.createOscillator(),
      g = AC.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.36);
  }

  function noiseBuf(dur) {
    var sr = AC.sampleRate,
      len = Math.max(1, Math.floor(sr * dur)),
      b = AC.createBuffer(1, len, sr),
      d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function snare(t, gain, hp) {
    var s = AC.createBufferSource(),
      f = AC.createBiquadFilter(),
      g = AC.createGain();
    s.buffer = noiseBuf(0.24);
    f.type = hp ? 'highpass' : 'bandpass';
    f.frequency.value = hp ? 5200 : 1700;
    f.Q.value = hp ? 0.7 : 0.9;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (hp ? 0.06 : 0.2));
    s.connect(f);
    f.connect(g);
    out(g, { wet: 0.12 });
    s.start(t);
  }

  function hat(t, gain, open) {
    var s = AC.createBufferSource(),
      f = AC.createBiquadFilter(),
      g = AC.createGain();
    s.buffer = noiseBuf(0.1);
    f.type = 'highpass';
    f.frequency.value = 8200;
    f.Q.value = 0.6;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.16 : 0.045));
    s.connect(f);
    f.connect(g);
    out(g, { wet: 0.06 });
    s.start(t);
  }

  /* ===================== 3. 编曲调度 ===================== */
  // 确定性随机：同一首歌每次生成的旋律一样，不会听着听着变调
  function rng(seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildPattern(tr) {
    if (patternCache[tr.id]) return patternCache[tr.id];
    var r = rng(trackIndex(tr.id) * 7919 + 131);
    var arp = [],
      mel = [],
      i;
    for (i = 0; i < 16; i++) {
      arp.push(r() < tr.arp ? Math.floor(r() * 4) : -1);
      mel.push(r() < tr.mel * 0.42 ? Math.floor(r() * 5) : -1);
    }
    // 每首歌的小节末给一个落点，听感更完整
    arp[0] = 0;
    mel[0] = 0;
    mel[14] = -1;
    mel[15] = -1;
    patternCache[tr.id] = { arp: arp, mel: mel };
    return patternCache[tr.id];
  }

  function chordNotes(tr, deg) {
    var sc = SCALES[tr.scale] || SCALES[0];
    var n = sc.length;
    var d0 = deg % n,
      d1 = (deg + 2) % n,
      d2 = (deg + 4) % n;
    var oct0 = Math.floor(deg / n) * 12,
      oct1 = Math.floor((deg + 2) / n) * 12,
      oct2 = Math.floor((deg + 4) / n) * 12;
    return [sc[d0] + oct0, sc[d1] + oct1, sc[d2] + oct2];
  }

  function scaleNote(tr, deg, oct) {
    var sc = SCALES[tr.scale] || SCALES[0];
    var n = sc.length;
    var d = ((deg % n) + n) % n;
    var o = Math.floor(deg / n) + (oct || 0);
    return tr.root + sc[d] + o * 12;
  }

  function stepDur(tr) {
    return 60 / tr.bpm / 4;
  }

  function scheduleStep(s, t) {
    var tr = trackById(curId);
    if (!tr) return;
    var pat = buildPattern(tr);
    var sd = stepDur(tr);
    var inBar = s % 16;
    var bar = Math.floor(s / 16) % 4;
    var btn = Math.floor(inBar / 4); // 0..3 拍
    var deg = tr.prog[bar];
    var ch = chordNotes(tr, deg);

    /* --- 铺底：每小节一次 --- */
    if (inBar === 0) {
      for (var c = 0; c < ch.length; c++) {
        pad(t, sd * 16, tr.root + ch[c] - 12, tr.pad, c === 0 ? 0.058 : 0.042);
      }
    }

    /* --- 贝斯：八分音符 --- */
    if (inBar % 2 === 0) {
      var bnote = tr.root + ch[0] - 24 + (btn === 3 && inBar % 8 === 6 ? 7 : 0);
      bass(t, bnote, sd * 1.6, 0.13);
    }

    /* --- 琶音 --- */
    var ai = pat.arp[inBar];
    if (ai >= 0) {
      pluck(t, scaleNote(tr, deg + ai + 7, 0), 0.06, 'triangle');
    }

    /* --- 主旋律：每两拍才出一次，避免糊成一团 --- */
    var mi = pat.mel[inBar];
    if (mi >= 0 && inBar % 2 === 0) {
      lead(t, scaleNote(tr, deg + mi + 2, 0), sd * 2.4, 0.075);
    }

    /* --- 鼓 --- */
    var d = tr.drums;
    if (d === 'four') {
      if (inBar % 4 === 0) kick(t, 0.3);
      if (inBar === 4 || inBar === 12) snare(t, 0.13);
      if (inBar % 2 === 0) hat(t, 0.045);
    } else if (d === 'house') {
      if (inBar % 4 === 0) kick(t, 0.28);
      if (inBar === 4 || inBar === 12) snare(t, 0.11);
      hat(t, inBar % 4 === 2 ? 0.05 : 0.032, inBar % 8 === 6);
    } else if (d === 'pop') {
      if (inBar === 0 || inBar === 8 || inBar === 11) kick(t, 0.27);
      if (inBar === 4 || inBar === 12) snare(t, 0.14);
      if (inBar % 2 === 0) hat(t, 0.038);
    } else if (d === 'rock') {
      if (inBar === 0 || inBar === 6 || inBar === 8) kick(t, 0.3);
      if (inBar === 4 || inBar === 12) snare(t, 0.17);
      hat(t, 0.03);
    } else if (d === 'trap') {
      if (inBar === 0 || inBar === 7 || inBar === 10) kick(t, 0.3);
      if (inBar === 8) snare(t, 0.15);
      if (inBar % 2 === 0) hat(t, 0.036, inBar % 8 === 0);
    } else {
      // soft：几乎不敲，只在第一拍垫一下
      if (inBar === 0) kick(t, 0.16);
      if (inBar === 10) snare(t, 0.05);
      if (inBar % 4 === 2) hat(t, 0.018);
    }
  }

  function tick() {
    if (!playing || !AC) return;
    var tr = trackById(curId);
    if (!tr) return;
    var look = 0.22;
    // 页面在后台被节流时，别一次性补几百个音符
    if (nextTime < AC.currentTime - 1.5) nextTime = AC.currentTime + 0.05;
    var guard = 0;
    while (nextTime < AC.currentTime + look && guard++ < 64) {
      scheduleStep(step, nextTime);
      nextTime += stepDur(tr);
      step++;
    }
  }

  /* ===================== 4. 播放控制 ===================== */
  function readOn() {
    try {
      return localStorage.getItem(LS_ON) === '1';
    } catch (e) {
      return false;
    }
  }
  function writeOn(v) {
    try {
      localStorage.setItem(LS_ON, v ? '1' : '0');
    } catch (e) {}
  }
  function savedTrack() {
    var id = '';
    try {
      id = localStorage.getItem(LS_TRACK) || '';
    } catch (e) {}
    return trackById(id) ? id : TRACKS[0].id;
  }
  function saveTrack(id) {
    try {
      localStorage.setItem(LS_TRACK, id);
    } catch (e) {}
  }

  function start(id) {
    var c = ensure();
    if (!c) return false;
    curId = id;
    saveTrack(id);
    if (!playing) {
      playing = true;
      step = 0;
      nextTime = c.currentTime + 0.08;
      clearInterval(timer);
      timer = setInterval(tick, 25);
    } else {
      // 换曲：从头开始
      step = 0;
      nextTime = c.currentTime + 0.08;
    }
    master.gain.cancelScheduledValues(c.currentTime);
    master.gain.setTargetAtTime(vol, c.currentTime, 0.35);
    writeOn(true);
    duckFx(true);
    paint();
    return true;
  }

  function pause() {
    playing = false;
    clearInterval(timer);
    timer = null;
    writeOn(false);
    if (AC && master) {
      try {
        master.gain.cancelScheduledValues(AC.currentTime);
        master.gain.setTargetAtTime(0, AC.currentTime, 0.18);
      } catch (e) {}
    }
    duckFx(false);
    paint();
  }

  function toggleOn() {
    if (playing) {
      pause();
      return false;
    }
    return start(curId || savedTrack());
  }

  function setVolume(v) {
    vol = Math.max(0, Math.min(1, v));
    try {
      localStorage.setItem(LS_VOL, String(vol));
    } catch (e) {}
    if (AC && master && playing) {
      try {
        master.gain.setTargetAtTime(vol, AC.currentTime, 0.12);
      } catch (e) {}
    }
  }

  // 音乐开着时，把星星的环境铺底压低，免得两股低频打架
  function duckFx(on) {
    if (global.DDFX && global.DDFX.setAmbienceLevel) {
      try {
        global.DDFX.setAmbienceLevel(on ? 0.25 : 1);
      } catch (e) {}
    }
  }

  function isPlaying() {
    return playing;
  }
  function current() {
    return trackById(curId);
  }

  /* ===================== 5. 面板 ===================== */
  function paint() {
    var em = $('setMusicVal');
    var tr = trackById(curId);
    if (em) em.textContent = playing && tr ? '♪ ' + tr.name : '关';
    var row = $('setMusic');
    if (row) row.classList.toggle('off', !playing);

    var playBtn = $('musicPlay');
    if (playBtn) {
      playBtn.textContent = playing ? '⏸ 暂停' : '▶ 播放';
      playBtn.classList.toggle('on', playing);
    }
    var list = $('musicList');
    if (list) {
      var items = list.querySelectorAll('[data-track]');
      for (var i = 0; i < items.length; i++) {
        var on = items[i].getAttribute('data-track') === curId;
        items[i].classList.toggle('on', on);
        items[i].classList.toggle('playing', on && playing);
      }
    }
    var now = $('musicNow');
    if (now) {
      if (playing && tr) {
        now.innerHTML = '<b>正在播放</b> ' + tr.name + ' · ' + tr.artist;
      } else if (tr) {
        now.innerHTML = '<b>已暂停</b> ' + tr.name + ' · ' + tr.artist;
      } else {
        now.textContent = '还没有选曲';
      }
    }
  }

  function buildList() {
    var list = $('musicList');
    if (!list || list.getAttribute('data-built') === '1') return;
    var html = '';
    for (var i = 0; i < TRACKS.length; i++) {
      var t = TRACKS[i];
      html +=
        '<button class="ms-track" type="button" data-track="' +
        t.id +
        '"><i class="ms-no">' +
        (i + 1) +
        '</i><span class="ms-meta"><b>' +
        t.name +
        '</b><em>' +
        t.artist +
        ' · ' +
        t.tag +
        '</em></span><i class="ms-dot"></i></button>';
    }
    list.innerHTML = html;
    list.setAttribute('data-built', '1');
    list.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-track]') : null;
      if (!btn) return;
      start(btn.getAttribute('data-track'));
      if (global.DDFX && global.DDFX.sfx) {
        try {
          global.DDFX.sfx.buy();
        } catch (err) {}
      }
    });
  }

  function open() {
    buildList();
    var box = $('musicModal');
    if (box) box.classList.remove('hidden');
    paint();
  }
  function close() {
    var box = $('musicModal');
    if (box) box.classList.add('hidden');
  }

  function mount() {
    buildList();
    paint();
    var playBtn = $('musicPlay');
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        toggleOn();
      });
    }
    var volEl = $('musicVol');
    if (volEl) {
      volEl.value = String(Math.round(vol * 100));
      volEl.addEventListener('input', function (e) {
        setVolume((Number(e.target.value) || 0) / 100);
      });
    }
    var closeBtn = $('musicClose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    var box = $('musicModal');
    if (box) {
      box.addEventListener('click', function (e) {
        if (e.target === box) close();
      });
    }
    // 后台/锁屏时暂停调度，回来再续上（省电，也避免白噪音堆叠）
    document.addEventListener('visibilitychange', function () {
      if (!AC) return;
      if (document.hidden) {
        try {
          AC.suspend();
        } catch (e) {}
      } else if (playing) {
        try {
          AC.resume();
          nextTime = AC.currentTime + 0.1;
        } catch (e) {}
      }
    });
    // 上次是开着走的，刷新页面后不自动响（浏览器也不允许），只记住选曲
    if (readOn()) {
      curId = savedTrack();
      paint();
    }
  }

  global.DDMusic = {
    mount: mount,
    open: open,
    close: close,
    toggle: toggleOn,
    play: start,
    pause: pause,
    setVolume: setVolume,
    isPlaying: isPlaying,
    current: current,
    tracks: TRACKS,
    paint: paint,
    QQ: QQ_NUM
  };

  // DOM 已解析（defer 脚本）就直接挂上，否则等 DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})(window);
