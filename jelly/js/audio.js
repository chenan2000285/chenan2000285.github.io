// 音频：Web Audio API + AudioBufferSourceNode
// 音效不是加载文件，而是启动时用 Float32Array 现场合成 AudioBuffer——
// 零素材、零版权，而且音高能跟着果冻大小/碰撞力度变
const Sfx = {
  ctx: null,
  master: null,
  buffers: {},
  last: {},          // 每类音效的上次播放时间，用来节流
  THROTTLE: 50,      // ms：连续碰撞时同一音效 50ms 内只响一次，否则爆音

  // 必须在用户第一次点击/触摸后调用，浏览器才允许出声
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.buildBuffers();
  },

  // 把一段合成函数渲染成 AudioBuffer
  // sampler(t, state) 自己维护相位，返回 -1..1 的样本值
  render(dur, sampler) {
    const sr = this.ctx.sampleRate;
    const n = Math.max(1, Math.floor(sr * dur));
    const buf = this.ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    const st = { sr, ph1: 0, ph2: 0, lp: 0 };
    for (let i = 0; i < n; i++) {
      const v = sampler(i / sr, st);
      d[i] = v > 1 ? 1 : v < -1 ? -1 : v; // 钳制，防削波
    }
    return buf;
  },

  buildBuffers() {
    const B = this.buffers;
    const TWO_PI = Math.PI * 2;

    // 落球：短促下滑音
    B.drop = this.render(0.12, (t, st) => {
      const f = 620 * Math.exp(-t * 9) + 260;
      st.ph1 += (TWO_PI * f) / st.sr;
      return Math.sin(st.ph1) * Math.exp(-t * 26) * 0.5;
    });

    // 弹跳：正弦 + 快速下滑
    B.bounce = this.render(0.2, (t, st) => {
      const f = 300 * Math.exp(-t * 7) + 110;
      st.ph1 += (TWO_PI * f) / st.sr;
      return Math.sin(st.ph1) * Math.exp(-t * 18) * 0.45;
    });

    // 合成：两个音高滑到一起 + tanh 软失真，就是"吸溜"合体声
    B.merge = this.render(0.38, (t, st) => {
      const glide = 1 - Math.exp(-t * 12);
      const f1 = 200 + 180 * glide;
      const f2 = 320 - 120 * glide;
      st.ph1 += (TWO_PI * f1) / st.sr;
      st.ph2 += (TWO_PI * f2) / st.sr;
      const env = Math.min(1, t * 40) * Math.exp(-t * 7);
      return Math.tanh((Math.sin(st.ph1) + Math.sin(st.ph2)) * 0.9) * env * 0.4;
    });

    // 破碎 / 满级：白噪声 + 一阶低通，短促炸开
    B.pop = this.render(0.3, (t, st) => {
      const noise = Math.random() * 2 - 1;
      st.lp += (noise - st.lp) * 0.25;
      return st.lp * Math.exp(-t * 16) * 0.7;
    });
  },

  play(name, opts = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const buf = this.buffers[name];
    if (!buf) return;

    // 节流：同一音效 50ms 内只响一次
    const now = performance.now();
    if (now - (this.last[name] || 0) < this.THROTTLE) return;
    this.last[name] = now;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate || 1; // 果冻越大越低沉
    const g = ctx.createGain();
    g.gain.value = Math.max(0, Math.min(1, opts.vol == null ? 1 : opts.vol));
    src.connect(g);
    g.connect(this.master);
    src.start();
  },
};
