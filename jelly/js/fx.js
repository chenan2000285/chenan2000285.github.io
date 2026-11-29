// 特效层：粒子池 + 屏幕震动
// 粒子绝对不挂 Matter 刚体，只存 x/y/vx/vy/life，纯数学更新，从池里取

const Particles = {
  pool: [],
  list: [],

  spawn(x, y, color, count, power) {
    for (let i = 0; i < count; i++) {
      let p = this.pool.pop();
      if (!p) p = {};
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random()) * power;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - power * 0.25;
      p.maxLife = 0.45 + Math.random() * 0.4;
      p.life = p.maxLife;
      p.size = 2 + Math.random() * 3;
      p.color = color;
      this.list.push(p);
    }
  },

  update() {
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= 1 / 60;
      if (p.life <= 0) {
        list[i] = list[list.length - 1];
        list.pop();
        this.pool.push(p);
        continue;
      }
      p.vy += 0.016;   // 重力（像素/帧²）
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.985;
      p.vy *= 0.985;
    }
  },

  draw(ctx) {
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      // 用 fillRect 而不是 arc，省掉路径构建
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  },

  clear() {
    for (const p of this.list) this.pool.push(p);
    this.list.length = 0;
  },
};

const Shake = {
  mag: 0,
  time: 0,

  add(m) {
    this.mag = Math.min(16, Math.max(this.mag, m));
    this.time = 0.25;
  },

  update() {
    if (this.time > 0) {
      this.time -= 1 / 60;
      this.mag *= 0.88;
      if (this.time <= 0) this.mag = 0;
    }
  },

  offset() {
    if (this.mag < 0.2) return { x: 0, y: 0 };
    return {
      x: (Math.random() * 2 - 1) * this.mag,
      y: (Math.random() * 2 - 1) * this.mag,
    };
  },
};
