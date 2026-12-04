/* ============================================================
   点点星球 · 背景音乐播放器  (music.js)
   真实音频文件版：music/<id>.mp3，用 <audio> 直接播放。
   只在设置里由玩家自己打开，默认静音。
   1 曲库  2 播放器  3 播放控制  4 面板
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

  /* ===================== 1. 曲库 ===================== */
  var TRACKS = [
    { id: 'forya', name: 'For Ya', artist: '蒋小呢', tag: '温柔流行' },
    { id: '520am_orig', name: '5:20AM（原版）', artist: '刀酱', tag: '原唱', file: '520am_orig.m4a' },
    { id: '520am', name: '5:20AM（司凤版）', artist: '司凤', tag: 'AI 翻唱' },
    { id: 'yuaiai_sifeng', name: '雨爱（司凤版）', artist: '司凤', tag: 'AI 翻唱', file: 'yuaiai_sifeng.m4a' },
    { id: 'dancin', name: 'Dancin', artist: 'Krono Remix', tag: '律动电子' },
    { id: 'astronomia', name: 'Astronomia', artist: '抬棺进行曲', tag: '燃向' },
    { id: 'numb', name: 'Numb', artist: 'Linkin Park', tag: '摇滚' },
    { id: 'believer', name: 'Believer', artist: 'Imagine Dragons', tag: '驱动感' },
    { id: 'qifengle', name: '起风了', artist: '买辣椒也用券', tag: '治愈' },
    { id: 'reverse', name: '溯 Reverse', artist: 'CORSAK', tag: '电子' },
    { id: 'alaska', name: '阿拉斯加海湾', artist: '蓝心羽', tag: '安静' },
    { id: 'hot105', name: '热爱105°C的你', artist: '阿肆', tag: '元气' }
  ];

  var SRC_DIR = 'music/';
  function srcOf(tr) {
    if (!tr) return '';
    return SRC_DIR + (tr.file || tr.id + '.mp3');
  }

  function trackById(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i];
    return null;
  }

  /* ===================== 2. 播放器 ===================== */
  var audio = null;
  var vol = 0.3;
  var playing = false;
  var curId = null;
  var loadErr = '';

  try {
    var v0 = parseFloat(localStorage.getItem(LS_VOL));
    if (isFinite(v0) && v0 >= 0 && v0 <= 1) vol = v0;
  } catch (e) {}

  function duckFx(on) {
    if (global.DDFX && global.DDFX.setAmbienceLevel) {
      try {
        global.DDFX.setAmbienceLevel(on ? 0.25 : 1);
      } catch (e) {}
    }
  }

  function ensureAudio() {
    if (audio) return audio;
    var A = global.Audio;
    if (!A) return null;
    audio = new A();
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = vol;
    audio.style.display = 'none';
    try {
      (document.body || document.documentElement).appendChild(audio);
    } catch (e) {}
    audio.addEventListener('error', function () {
      loadErr = '这首曲子没能加载，换个网再试';
      playing = false;
      paint();
    });
    audio.addEventListener('play', function () {
      duckFx(true);
      // 真的出声了才算「玩家用过音乐」：给引导提示一个可靠的信号
      try {
        localStorage.setItem('aiweb.music.played', '1');
      } catch (e) {}
      try {
        document.dispatchEvent(new CustomEvent('ddmusicplay'));
      } catch (e) {}
    });
    audio.addEventListener('pause', function () {
      duckFx(false);
    });
    return audio;
  }

  /* ===================== 3. 播放控制 ===================== */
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
    var a = ensureAudio();
    var tr = trackById(id);
    if (!a || !tr) return false;
    loadErr = '';
    var changed = curId !== id;
    curId = id;
    saveTrack(id);
    if (changed) {
      a.src = srcOf(tr);
      try {
        a.load();
      } catch (e) {}
    }
    a.volume = vol;
    playing = true;
    writeOn(true);
    var p = a.play();
    if (p && p.catch) {
      p.catch(function () {
        // 浏览器还没拿到用户手势，等 UI 再点一下
        playing = false;
        loadErr = '浏览器需要你再点一下页面才能出声';
        writeOn(false);
        paint();
      });
    }
    paint();
    return true;
  }

  function pause() {
    playing = false;
    writeOn(false);
    if (audio) {
      try {
        audio.pause();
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
    if (audio) audio.volume = vol;
  }

  function isPlaying() {
    return playing;
  }
  function current() {
    return trackById(curId);
  }

  /* ===================== 4. 面板 ===================== */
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
      if (loadErr) {
        now.innerHTML = '<b>提示</b> ' + loadErr;
      } else if (playing && tr) {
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
      var id = btn.getAttribute('data-track');
      if (id === curId && playing) {
        pause();
      } else {
        start(id);
      }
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
    if (readOn()) {
      curId = savedTrack();
      paint();
      // 上次是开着走的：等第一次点屏幕再恢复，绕开浏览器的自动播放限制
      var resume = function () {
        document.removeEventListener('pointerdown', resume, true);
        document.removeEventListener('keydown', resume, true);
        if (!playing && readOn()) start(curId || savedTrack());
      };
      document.addEventListener('pointerdown', resume, true);
      document.addEventListener('keydown', resume, true);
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})(window);
