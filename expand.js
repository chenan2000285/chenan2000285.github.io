/* =============================================================
   expand.js —— v6 扩展包
   1. 圣遗物：直接加属性（点击 / 自动 / 暴击 / 全产出）
   2. 异能伙伴：贵的特殊宠物，共振层数 / 累计点击给额外收益，能升好感度互动
   3. 每日任务：签到之外的日常 + 异星入侵
   4. 星际讨伐：点击打怪小游戏，掉落圣遗物
   5. 星球特性：太阳「日冕耀斑」、曜金「金库利息」
   6. 音效 + 共振层数特效（配合 style.css 的 body[data-reso]）
   7. 回访旧星球：常回家看看，每天每颗旧星球给一份回访礼

   设计原则：所有加成只做乘区，通过 window.DDX.mul() 交给 game.js，
   不写进 game.js 的基础公式；没加载这个文件时游戏和以前完全一样。
   ============================================================= */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const D = () => window.DD;
  const S = () => (window.DD ? window.DD.state : null);
  const num = v => Number(v) || 0;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fmt = n => (window.DD ? window.DD.fmt(n) : String(n));
  const toast = (t, ms) => window.DD && window.DD.toast(t, ms);
  const save = () => window.DD && window.DD.save();
  const render = () => window.DD && window.DD.render();
  const W = () => (window.DD ? window.DD.worlds[S().world] : null);
  const dayStr = () => {
    const d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  };

  /* ===================== 1. 存档 ===================== */
  function EX() {
    const st = S();
    if (!st) return null;
    if (!st.ex || typeof st.ex !== 'object') st.ex = {};
    const e = st.ex;
    if (!e.art || typeof e.art !== 'object') e.art = {}; // 槽位 → 背包里的 uid
    if (!Array.isArray(e.bag)) e.bag = [];
    e.frag = num(e.frag);
    if (!e.pals || typeof e.pals !== 'object') e.pals = {};
    if (!e.raid || typeof e.raid !== 'object') e.raid = { day: '', runs: 0, win: 0, best: 0 };
    if (!e.mech || typeof e.mech !== 'object') e.mech = {};
    if (!e.day || typeof e.day !== 'object') e.day = {};
    if (!e.daily || typeof e.daily !== 'object') e.daily = {};
    if (!e.daily.done || typeof e.daily.done !== 'object') e.daily.done = {};
    if (!e.daily.claim || typeof e.daily.claim !== 'object') e.daily.claim = {};
    if (!e.daily.inv || typeof e.daily.inv !== 'object') e.daily.inv = { n: 0, next: 0 };
    if (!e.visit || typeof e.visit !== 'object') e.visit = {};
    if (!e.shop || typeof e.shop !== 'object') e.shop = null;
    if (!e.potions || typeof e.potions !== 'object') e.potions = {};
    return e;
  }

  // 每日计数：跨天清空
  function ensureDay() {
    const st = S();
    if (!st) return null;
    const e = EX();
    const d = dayStr();
    if (e.day.d !== d) {
      e.day = { d: d, click: 0, reso: 0, raid: 0, pal: 0, inv: 0, visit: 0, craft: 0, equip: 0 };
      e.daily.done = {};
      e.daily.claim = {};
      e.daily.inv = { n: 0, next: 0 };
    }
    if (!e.week || typeof e.week !== 'object') {
      e.week = { w: '', click: 0, reso: 0, raid: 0, pal: 0, inv: 0, visit: 0, craft: 0, claim: {} };
    }
    const wNow = (function () {
      const d2 = new Date();
      const t0 = new Date(d2.getFullYear(), 0, 1);
      return String(d2.getFullYear() * 100 + Math.floor((d2 - t0) / 86400000 / 7));
    })();
    if (String(e.week.w) !== wNow) {
      e.week = { w: wNow, click: 0, reso: 0, raid: 0, pal: 0, inv: 0, visit: 0, craft: 0, claim: {} };
    }
    if (!e.week.claim || typeof e.week.claim !== 'object') e.week.claim = {};
    if (e.raid.day !== d) e.raid = { day: d, runs: 0, win: 0, best: num(e.raid.best) };
    return e;
  }

  // 统一计数：同时写今日与本周，任务池两种进度都能用
  function bump(key, n) {
    const e = ensureDay();
    if (!e) return;
    const k = num(n) || 1;
    e.day[key] = num(e.day[key]) + k;
    if (e.week) e.week[key] = num(e.week[key]) + k;
  }

  /* ===================== 2. 音效 ===================== */
  let ac = null;
  function audio() {
    if (ac) return ac;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try {
      ac = new C();
    } catch (e) {
      ac = null;
    }
    return ac;
  }
  function muted() {
    try {
      return localStorage.getItem('aiweb.sfx.mute') === '1';
    } catch (e) {
      return false;
    }
  }
  function tone(f, dur, type, gain, f2) {
    if (muted()) return;
    const a = audio();
    if (!a) return;
    if (a.state === 'suspended') {
      try {
        a.resume();
      } catch (e) {}
    }
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f, a.currentTime);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
    g.gain.setValueAtTime(gain || 0.12, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g);
    g.connect(a.destination);
    o.start();
    o.stop(a.currentTime + dur + 0.02);
  }
  const sfx = {
    hit: () => tone(180 + Math.random() * 60, 0.08, 'square', 0.08, 90),
    kill: () => {
      [0, 5, 9, 12].forEach((n, i) =>
        setTimeout(() => tone(300 * Math.pow(2, n / 12), 0.22, 'triangle', 0.1), i * 70)
      );
    },
    drop: () => {
      tone(880, 0.18, 'sine', 0.1, 1400);
      setTimeout(() => tone(1320, 0.24, 'sine', 0.08), 90);
    },
    invade: () => {
      tone(140, 0.5, 'sawtooth', 0.1, 70);
      setTimeout(() => tone(110, 0.6, 'sawtooth', 0.08, 60), 160);
    },
    buy: () => {
      tone(520, 0.12, 'triangle', 0.1, 780);
      setTimeout(() => tone(780, 0.16, 'triangle', 0.08, 1040), 80);
    },
    task: () => {
      tone(660, 0.1, 'sine', 0.09, 990);
      setTimeout(() => tone(990, 0.16, 'sine', 0.08, 1320), 90);
    },
    bond: () => {
      tone(740, 0.14, 'sine', 0.08, 1180);
      setTimeout(() => tone(1180, 0.2, 'sine', 0.06, 1480), 110);
    }
  };

  /* ===================== 3. 圣遗物 ===================== */
  const SLOTS = [
    { id: 'crown', name: '星冠', icon: '👑' },
    { id: 'armor', name: '星铠', icon: '🛡️' },
    { id: 'ring', name: '星戒', icon: '💍' },
    { id: 'charm', name: '星符', icon: '🔮' }
  ];
  const RARITY = [
    { r: 1, name: '普通', c: '#9aa6b8', mul: 1 },
    { r: 2, name: '稀有', c: '#6fa8ff', mul: 1.7 },
    { r: 3, name: '史诗', c: '#c78cff', mul: 2.9 },
    { r: 4, name: '传说', c: '#ffd479', mul: 4.6 }
  ];
  const AFFIX = [
    { id: 'click', name: '点击收益', base: 0.06 },
    { id: 'cps', name: '自动产出', base: 0.06 },
    { id: 'crit', name: '暴击率', base: 0.008 },
    { id: 'all', name: '全产出', base: 0.04 }
  ];
  const rarOf = r => RARITY.filter(x => x.r === r)[0] || RARITY[0];
  const artValue = a => num(a.base) * (num(a.lv) || 1) * (1 + 0.18 * ((num(a.lv) || 1) - 1));
  const artById = id => {
    const e = EX();
    for (let i = 0; i < e.bag.length; i++) if (e.bag[i].uid === id) return e.bag[i];
    return null;
  };
  // 抽一件：品质按最高星球提升，越往后越容易出高稀有度
  function rollArtifact(bonus) {
    const e = EX();
    const st = S();
    const lv = clamp(num(st.maxWorld), 0, 15);
    const roll = Math.random() + lv * 0.02 + num(bonus);
    let r = 1;
    if (roll > 1.35) r = 4;
    else if (roll > 1.1) r = 3;
    else if (roll > 0.62) r = 2;
    const q = rarOf(r);
    const aff = AFFIX[Math.floor(Math.random() * AFFIX.length)];
    const slot = SLOTS[Math.floor(Math.random() * SLOTS.length)];
    const a = {
      uid: 'a' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      slot: slot.id,
      r: r,
      aff: aff.id,
      base: aff.base * q.mul,
      lv: 1
    };
    e.bag.push(a);
    if (e.bag.length > 60) e.bag.shift();
    return a;
  }
  const affName = id => (AFFIX.filter(x => x.id === id)[0] || AFFIX[0]).name;
  const artLine = a => rarOf(a.r).name + ' · ' + affName(a.aff) + ' +' + (artValue(a) * 100).toFixed(1) + '%';

  /* ===================== 4. 异能伙伴 ===================== */
  const PALS = [
    {
      id: 'fox',
      name: '星辉狐',
      icon: '🦊',
      cost: 3000000,
      desc: '共振之友：每一层星核共振，全产出额外 +2%',
      color: '#ffb6e6',
      line: '共振的节拍，我听得见。'
    },
    {
      id: 'beast',
      name: '雷鸣兽',
      icon: '🐺',
      cost: 12000000,
      desc: '连击猎手：今日每点击 100 次，点击收益 +1.5%（最多 +150%）',
      color: '#9ad7ff',
      line: '手别停，我跟着你踩节奏。'
    },
    {
      id: 'whale',
      name: '金库鲸',
      icon: '🐋',
      cost: 60000000,
      desc: '守财之相：钱包里的星尘越多，自动产出越高（最多 ×1.8）',
      color: '#ffd479',
      line: '钱要放在会生钱的地方。'
    }
  ];
  const palOf = id => PALS.filter(p => p.id === id)[0] || null;
  const palLv = id => {
    const e = EX();
    const p = e.pals[id];
    if (!p) return 0;
    return clamp(Math.floor(num(p.aff) / 10), 0, 10);
  };
  const palOwned = id => !!(EX().pals[id] && EX().pals[id].owned);

  /* ===================== 5. 乘区 ===================== */
  const SUN_MULT = 3;
  const GOLD_MULT = 2;
  let mulCache = { click: 1, cps: 1, crit: 0 };
  let mulAt = 0;
  function mul() {
    const now = performance.now();
    if (now - mulAt < 150) return mulCache;
    mulAt = now;
    const st = S();
    if (!st) return mulCache;
    let click = 1;
    let cps = 1;
    let crit = 0;
    const e = st.ex;
    if (e && typeof e === 'object') {
      // 圣遗物：4 个槽位，直接加属性
      const eq = e.art || {};
      for (const slot in eq) {
        const a = (e.bag || []).filter(x => x && x.uid === eq[slot])[0];
        if (!a) continue;
        const v = artValue(a);
        if (a.aff === 'click') click += v;
        else if (a.aff === 'cps') cps += v;
        else if (a.aff === 'crit') crit += v;
        else {
          click += v;
          cps += v;
        }
      }
      // 异能伙伴
      const pals = e.pals || {};
      const bondMul = id => 1 + palLv(id) * 0.02;
      if (pals.fox && pals.fox.owned) {
        click += 0.02 * num(st.reso) * bondMul('fox');
        cps += 0.02 * num(st.reso) * bondMul('fox');
      }
      if (pals.beast && pals.beast.owned) {
        const todayClick = num(e.day && e.day.click);
        click += Math.min(1.5, Math.floor(todayClick / 100) * 0.015) * bondMul('beast');
      }
      if (pals.whale && pals.whale.owned) {
        const d = Math.max(0, num(st.dust));
        cps *= clamp(1 + Math.log10(1 + d) * 0.035, 1, 1.8) * bondMul('whale');
      }
      // 日冕 / 金库限时加成
      const m = e.mech || {};
      const nowMs = Date.now();
      if (num(m.sunUntil) > nowMs) click *= SUN_MULT;
      if (num(m.goldUntil) > nowMs) cps *= GOLD_MULT;
      // 星章商人的限时药水
      const po = potionMul();
      click *= po.click;
      cps *= po.cps;
      crit += po.crit;
    }
    mulCache = { click: click, cps: cps, crit: crit };
    return mulCache;
  }

  /* ===================== 6. 每日任务池 + 周任务 =====================
     v2.3：日常不再固定 5 条，改为从任务池按日期确定性抽 5 条（同一天刷新不变）。
     周任务每周一条，进度跨天累计，完成额外给一颗卫星。 */
  const TASK_POOL = [
    { id: 'click300', icon: '👆', name: '点星球 300 次', goal: 300, key: 'click', rw: { badge: 1, frag: 2 } },
    { id: 'click800', icon: '👆', name: '点星球 800 次', goal: 800, key: 'click', rw: { badge: 2, frag: 3 } },
    { id: 'reso5', icon: '⚡', name: '共振成功 5 次', goal: 5, key: 'reso', rw: { frag: 5 } },
    { id: 'reso12', icon: '⚡', name: '共振成功 12 次', goal: 12, key: 'reso', rw: { badge: 1, frag: 6 } },
    { id: 'raid3', icon: '⚔️', name: '讨伐胜利 3 场', goal: 3, key: 'raid', rw: { badge: 2, frag: 3 } },
    { id: 'raid5', icon: '⚔️', name: '讨伐胜利 5 场', goal: 5, key: 'raid', rw: { badge: 3, frag: 5 } },
    { id: 'pal2', icon: '💞', name: '和伙伴互动 2 次', goal: 2, key: 'pal', rw: { frag: 4 } },
    { id: 'pal4', icon: '💞', name: '和伙伴互动 4 次', goal: 4, key: 'pal', rw: { badge: 1, frag: 5 } },
    { id: 'inv1', icon: '👾', name: '击退 1 次入侵', goal: 1, key: 'inv', rw: { frag: 8 } },
    { id: 'inv2', icon: '👾', name: '击退 2 次入侵', goal: 2, key: 'inv', rw: { badge: 2, frag: 10 } },
    { id: 'visit1', icon: '🏠', name: '回访 1 颗旧星球', goal: 1, key: 'visit', rw: { badge: 1, frag: 3 } },
    { id: 'craft1', icon: '🛠️', name: '打造 1 件圣遗物', goal: 1, key: 'craft', rw: { frag: 6 } },
    { id: 'equip1', icon: '💎', name: '装备 1 件圣遗物', goal: 1, key: 'equip', rw: { badge: 1, frag: 2 } }
  ];
  const WEEK_POOL = [
    { id: 'wclick', icon: '👆', name: '本周点星球 5000 次', goal: 5000, key: 'click', rw: { badge: 6, frag: 12, sat: 1 } },
    { id: 'wraid', icon: '⚔️', name: '本周讨伐胜利 12 场', goal: 12, key: 'raid', rw: { badge: 6, frag: 12, sat: 1 } },
    { id: 'winv', icon: '👾', name: '本周击退 5 次入侵', goal: 5, key: 'inv', rw: { badge: 5, frag: 10, sat: 1 } },
    { id: 'wvisit', icon: '🏠', name: '本周回访 3 颗旧星球', goal: 3, key: 'visit', rw: { badge: 5, frag: 10, sat: 1 } },
    { id: 'wcraft', icon: '🛠️', name: '本周打造 5 件圣遗物', goal: 5, key: 'craft', rw: { badge: 5, frag: 15, sat: 1 } },
    { id: 'wreso', icon: '⚡', name: '本周共振成功 50 次', goal: 50, key: 'reso', rw: { badge: 6, frag: 12, sat: 1 } }
  ];
  const DAILY_N = 5;
  // 确定性随机：同一天抽到的任务固定，刷新页面不会变
  function seedRand(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  const dayNum = () => {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  };
  // 周号：按当年 1 月 1 日起每 7 天一周，跨年自然换周
  const weekNum = () => {
    const d = new Date();
    const t = new Date(d.getFullYear(), 0, 1);
    const days = Math.floor((d - t) / 86400000);
    return d.getFullYear() * 100 + Math.floor(days / 7);
  };
  function pickTasks(pool, n, seed, dedupeKey) {
    const rnd = seedRand(seed);
    const rest = pool.slice();
    const out = [];
    const used = {};
    while (out.length < n && rest.length) {
      const t = rest.splice(Math.floor(rnd() * rest.length), 1)[0];
      if (dedupeKey && used[t.key]) continue;
      used[t.key] = 1;
      out.push(t);
    }
    return out;
  }
  const dailyList = () => pickTasks(TASK_POOL, DAILY_N, dayNum() * 7919 + 13, true);
  const weekTask = () => pickTasks(WEEK_POOL, 1, weekNum() * 104729 + 7, false)[0];
  const dailyAll = () => dailyList().concat([weekTask()]);
  const taskProgress = t => {
    const e = ensureDay();
    if (!e) return 0;
    const src = String(t.id).charAt(0) === 'w' ? e.week : e.day;
    return clamp(num(src[t.key]), 0, t.goal);
  };
  // 奖励文案
  function rwText(rw) {
    const parts = [];
    if (rw.badge) parts.push('星章 +' + rw.badge);
    if (rw.frag) parts.push('碎片 +' + rw.frag);
    if (rw.sat) parts.push('卫星 ×1');
    return parts.join(' · ');
  }
  // 发奖励：星章进当前星球库存；卫星走 game.js 的签到卫星池
  function grantTaskReward(rw) {
    const st = S();
    if (!st) return '';
    if (rw.badge) window.DD.badgeStockAdd(st.world, rw.badge);
    const e = EX();
    if (rw.frag) e.frag = num(e.frag) + rw.frag;
    let sat = '';
    if (rw.sat && window.DD && typeof window.DD.grantSat === 'function') {
      try {
        sat = window.DD.grantSat() || '';
      } catch (_) {}
    }
    return sat;
  }

  /* ===================== 6b. 星章商人 =====================
     平时不露面：每点满 1000 下自动到访一次，卖 3 瓶限时药水，用当前星球星章结算。 */
  const SHOP_POOL = [
    { id: 'cps2', icon: '🌊', name: '星潮药水', desc: '自动产出 ×2，持续 5 分钟', key: 'cps', mul: 2, dur: 300000, price: 1 },
    { id: 'cps3', icon: '🌪️', name: '星暴药剂', desc: '自动产出 ×3，持续 3 分钟', key: 'cps', mul: 3, dur: 180000, price: 2 },
    { id: 'click4', icon: '👆', name: '跃迁精油', desc: '点击收益 ×4，持续 3 分钟', key: 'click', mul: 4, dur: 180000, price: 1 },
    { id: 'click6', icon: '🔥', name: '燃烧之血', desc: '点击收益 ×6，持续 2 分钟', key: 'click', mul: 6, dur: 120000, price: 2 },
    { id: 'crit45', icon: '⚡', name: '暴击膏', desc: '暴击率 +45%，持续 4 分钟', key: 'crit', add: 0.45, dur: 240000, price: 2 },
    { id: 'all2', icon: '💫', name: '全能灵药', desc: '点击与产出都 ×2，持续 4 分钟', key: 'all', mul: 2, dur: 240000, price: 2 }
  ];
  const shopById = id => SHOP_POOL.filter(x => x.id === id)[0] || null;
  const shopItems = () => {
    const e = EX();
    if (!e.shop || !Array.isArray(e.shop.items)) return [];
    return e.shop.items.map(shopById).filter(Boolean);
  };
  // 商人到访：随机 3 瓶，不重复
  function shopVisit() {
    const e = EX();
    const pool = SHOP_POOL.slice();
    const items = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      items.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
    }
    e.shop = { at: Date.now(), items: items, bought: {} };
    return e.shop;
  }
  function potionOf(key) {
    const e = EX();
    const p = e.potions && e.potions[key];
    if (!p) return null;
    if (num(p.until) <= Date.now()) return null;
    return p;
  }
  // 药水乘区：同类取最高，all 同时作用点击与产出
  function potionMul() {
    const out = { click: 1, cps: 1, crit: 0 };
    const e = EX();
    const ps = e.potions || {};
    const now = Date.now();
    for (const k in ps) {
      const p = ps[k];
      if (!p || num(p.until) <= now) continue;
      const mul = Math.max(1, num(p.mul) || 1);
      const add = Math.max(0, num(p.add) || 0);
      if (k === 'all') {
        out.click = Math.max(out.click, mul);
        out.cps = Math.max(out.cps, mul);
      } else if (k === 'click') out.click = Math.max(out.click, mul);
      else if (k === 'cps') out.cps = Math.max(out.cps, mul);
      else if (k === 'crit') out.crit = Math.max(out.crit, add);
    }
    return out;
  }
  // 把一瓶药水的效果写进存档；同类取更强，时间取更长
  function applyPotion(it) {
    const e = EX();
    if (!e.potions || typeof e.potions !== 'object') e.potions = {};
    const until = Date.now() + num(it.dur);
    const cur = e.potions[it.key] || { mul: 1, add: 0, until: 0 };
    if (num(cur.until) > Date.now()) {
      cur.mul = Math.max(num(cur.mul) || 1, num(it.mul) || 1);
      cur.add = Math.max(num(cur.add) || 0, num(it.add) || 0);
      cur.until = Math.max(num(cur.until), until);
    } else {
      cur.mul = num(it.mul) || 1;
      cur.add = num(it.add) || 0;
      cur.until = until;
    }
    cur.name = it.name;
    e.potions[it.key] = cur;
    return it.name;
  }
  // 白送一瓶（VIP 签到用）
  function grantPotion() {
    const it = SHOP_POOL[Math.floor(Math.random() * SHOP_POOL.length)];
    return applyPotion(it);
  }

  function buyShop(id) {
    const it = shopById(id);
    const st = S();
    const e = EX();
    if (!it || !st) return;
    if (e.shop && e.shop.bought && e.shop.bought[id]) return;
    if (!budgetLeft(it.price)) {
      toast('星章合计不够，需要 ' + it.price + ' 枚', 2400);
      return;
    }
    if (!(window.DD.badgeStockSpendTotal ? window.DD.badgeStockSpendTotal(it.price) : window.DD.badgeStockSpend(st.world, it.price))) return;
    applyPotion(it);
    if (!e.shop.bought) e.shop.bought = {};
    e.shop.bought[id] = 1;
    sfx.buy();
    toast('🧪 ' + it.name + ' 已生效：' + it.desc, 3000);
    save();
    renderShopModal();
    renderExp();
    render();
  }
  const budgetLeft = p => !!(S() && (window.DD.badgeStockTotal ? window.DD.badgeStockTotal() : window.DD.badgeStockOf(S().world)) >= p);
  function potionLine() {
    const ps = [];
    ['click', 'cps', 'crit', 'all'].forEach(k => {
      const p = potionOf(k);
      if (!p) return;
      const left = Math.max(0, Math.ceil((num(p.until) - Date.now()) / 1000));
      ps.push((p.name || k) + ' ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'));
    });
    return ps;
  }
  function buildShopModal() {
    // 注意：不能和 game.js 的「星章商店」共用 id（shopModal / shopList），
    // 否则商人面板会被跳过创建、货直接画进星章商店里，点按钮又被星章商店的
    // 委托接走（buyShopItem 认不出药水 id），表现就是「商人点不动」。
    if ($('exShopModal')) return;
    const m = document.createElement('div');
    m.id = 'exShopModal';
    m.className = 'modal hidden';
    m.innerHTML =
      '<div class="modal-box ex-shop-box">' +
      '<div class="ex-shop-head"><b>🧙 星章商人</b>' +
      '<button id="exShopClose" class="ghost tiny" type="button">✕</button></div>' +
      '<p class="ex-shop-tip">路过做生意的。药水从<b>星章合计</b>里扣（先扣当前星球，不够再用别的星球），每瓶限购一次，效果可叠加在不同类型上。</p>' +
      '<div id="exShopList" class="ex-shop-list"></div>' +
      '</div>';
    document.body.appendChild(m);
    const close = m.querySelector('#exShopClose');
    if (close) close.addEventListener('click', () => m.classList.add('hidden'));
    m.addEventListener('click', ev => {
      if (ev.target === m) { m.classList.add('hidden'); return; }
      const b = ev.target.closest('[data-exshop]');
      if (b) buyShop(b.dataset.exshop);
    });
  }
  function renderShopModal() {
    const box = $('exShopList');
    if (!box) return;
    const e = EX();
    const items = shopItems();
    const have = S() ? (window.DD.badgeStockTotal ? window.DD.badgeStockTotal() : window.DD.badgeStockOf(S().world)) : 0;
    if (!items.length) {
      box.innerHTML = '<p class="ex-shop-tip">商人已经走了，下次点满 1000 下再来。</p>';
      return;
    }
    box.innerHTML =
      '<p class="ex-shop-have">星章合计：<b>' + fmt(have) + '</b></p>' +
      items.map(it => {
        const sold = !!(e.shop.bought && e.shop.bought[it.id]);
        const ok = have >= it.price;
        return (
          '<div class="ex-shop-item' + (sold ? ' sold' : '') + '">' +
          '<span class="ex-shop-ico">' + it.icon + '</span>' +
          '<div class="ex-shop-line"><b>' + it.name + '</b><i>' + it.desc + '</i></div>' +
          (sold
            ? '<span class="ex-shop-sold">已售出</span>'
            : '<button type="button" data-exshop="' + it.id + '"' + (ok ? '' : ' disabled') + '>' +
              '<svg class="badge-ico" aria-hidden="true"><use href="#icoBadge"></use></svg>' + it.price + '</button>') +
          '</div>'
        );
      }).join('');
  }
  function openShop() {
    buildShopModal();
    renderShopModal();
    const m = $('exShopModal');
    if (m) m.classList.remove('hidden');
    sfx.drop();
  }
  function renderShop() {
    const box = $('exShop');
    if (!box) return;
    const e = EX();
    const ps = potionLine();
    const at = num(e.shop && e.shop.at);
    const has = shopItems().length > 0;
    box.innerHTML =
      '<div class="ex-shop-card">' +
      '<span class="ex-shop-emoji">🧙</span>' +
      '<div class="ex-shop-main"><b>星章商人</b><span>' +
      (ps.length ? '药水生效中：' + ps.join(' · ') : '平时不出现，每点满 1000 下到访一次') +
      '</span></div>' +
      (has
        ? '<button type="button" id="exShopOpen">看看货</button>'
        : '<span class="ex-shop-count">' + (S() ? (1000 - (num(e.day.click) % 1000)) : 1000) + ' 下后到访</span>') +
      '</div>';
    const b = $('exShopOpen');
    if (b) b.addEventListener('click', openShop);
  }

  /* ===================== 7. 星球特性：日冕 / 金库 ===================== */
  const SUN_WORLD = 3; // 太阳
  const GOLD_WORLD = 6; // 曜金星球
  const SUN_MAX = 100;
  const GOLD_MAX = 100;
  const sunOn = () => num(EX().mech.sunUntil) > Date.now();
  const goldOn = () => num(EX().mech.goldUntil) > Date.now();
  const mechVal = () => {
    const st = S();
    if (!st) return 0;
    const e = EX();
    if (st.world === SUN_WORLD) return clamp(num(e.mech.sun), 0, SUN_MAX);
    if (st.world === GOLD_WORLD) return clamp(num(e.mech.gold), 0, GOLD_MAX);
    return 0;
  };

  function renderMechChip() {
    const chip = $('exMech');
    if (!chip) return;
    const st = S();
    if (!st) return;
    const show = st.world === SUN_WORLD || st.world === GOLD_WORLD;
    chip.classList.toggle('hidden', !show);
    if (!show) return;
    const sun = st.world === SUN_WORLD;
    const v = mechVal();
    const max = sun ? SUN_MAX : GOLD_MAX;
    const on = sun ? sunOn() : goldOn();
    const icon = sun ? '☀️' : '💰';
    const name = sun ? '日冕耀斑' : '金库利息';
    const left = Math.max(
      0,
      Math.ceil(((sun ? num(EX().mech.sunUntil) : num(EX().mech.goldUntil)) - Date.now()) / 1000)
    );
    const fill = on ? 100 : (v / max) * 100;
    const ready = v >= max - 1;
    const val = on ? left + 's · ×' + (sun ? SUN_MULT : GOLD_MULT) : ready ? '点击释放' : Math.floor(fill) + '%';
    const mode = on ? 'active' : ready ? 'ready' : 'charge';
    if (chip.dataset.mode !== mode) chip.dataset.mode = mode;
    const io = $('exMechIcon');
    const nm = $('exMechName');
    const fl = $('exMechFill');
    const vl = $('exMechVal');
    if (io) io.textContent = icon;
    if (nm) nm.textContent = name;
    if (fl) fl.style.width = fill + '%';
    if (vl) vl.textContent = val;
    chip.setAttribute('aria-label', name + ' ' + val);
  }

  function releaseMech() {
    const st = S();
    if (!st) return;
    const e = EX();
    if (st.world === SUN_WORLD) {
      if (sunOn() || num(e.mech.sun) < SUN_MAX - 1) return;
      e.mech.sun = 0;
      e.mech.sunUntil = Date.now() + 12000;
      sfx.drop();
      toast('☀️ 日冕耀斑！12 秒内点击收益 ×' + SUN_MULT, 2800);
      if (window.DDFX) {
        try {
          DDFX.ring(innerWidth / 2, innerHeight * 0.45, '#ffb066');
        } catch (_) {}
      }
    } else if (st.world === GOLD_WORLD) {
      if (goldOn() || num(e.mech.gold) < GOLD_MAX) return;
      const gain = Math.max(1000, num(window.DD ? DD.cps : 0) * 60);
      e.mech.gold = 0;
      e.mech.goldUntil = Date.now() + 20000;
      st.dust += gain;
      st.total += gain;
      if (st.pdata && st.pdata[st.world]) st.pdata[st.world].total = st.total;
      sfx.drop();
      toast('💰 金库结算 +' + fmt(gain) + ' 星尘，20 秒自动产出 ×' + GOLD_MULT, 3000);
    }
    save();
    render();
  }

  // 每 500ms：给当前星球特性充能
  function mechTick(dt) {
    const st = S();
    if (!st) return;
    const e = EX();
    if (st.world === SUN_WORLD && !sunOn() && num(e.mech.sun) < SUN_MAX) {
      e.mech.sun = Math.min(SUN_MAX, num(e.mech.sun) + dt * 1.2);
    }
    if (st.world === GOLD_WORLD && !goldOn() && num(e.mech.gold) < GOLD_MAX) {
      e.mech.gold = Math.min(
        GOLD_MAX,
        num(e.mech.gold) + dt * (0.8 + Math.min(2.2, Math.log10(1 + num(st.dust)) * 0.12))
      );
    }
  }

  /* ===================== 8. 打怪（星际讨伐） ===================== */
  const RAID_MAX = 5; // 每天 5 次
  let raid = null;
  const RAID_MON = ['👾', '👹', '🦑', '🕷️', '🐙', '👻', '🦂', '🤖'];
  const RAID_NAME = ['虚空爬虫', '熔岩巨魔', '星海触手', '深渊蜘蛛', '混沌章鱼', '幽影', '毒蝎', '失控机兵'];

  const raidRunsLeft = () => Math.max(0, RAID_MAX - num((ensureDay() || EX()).raid.runs));

  function startRaid() {
    const st = S();
    if (!st || !window.DD) return;
    const e = ensureDay();
    if (raidRunsLeft() <= 0) {
      toast('今天的讨伐次数用完了，明天再来', 2200);
      return;
    }
    e.raid.runs = num(e.raid.runs) + 1;
    const lv = clamp(num(st.world), 0, 15);
    const hp = Math.max(50, DD.clickPower * (14 + lv * 0.8));
    raid = {
      hp: hp,
      max: hp,
      name: RAID_NAME[Math.floor(Math.random() * RAID_NAME.length)],
      emoji: RAID_MON[Math.floor(Math.random() * RAID_MON.length)],
      left: 30000,
      t0: Date.now(),
      done: ''
    };
    openRaid();
    save();
    renderExp();
  }
  function raidHit() {
    if (!raid || raid.done) return;
    const crit = Math.random() < 0.15;
    const dmg = (window.DD ? DD.clickPower : 1) * (crit ? 2 : 1);
    raid.hp = Math.max(0, raid.hp - dmg);
    sfx.hit();
    if (raid.hp <= 0) raidWin();
    paintRaid();
  }
  function raidWin() {
    if (!raid || raid.done) return;
    raid.done = 'win';
    const e = ensureDay();
    bump('raid');
    e.raid.win = num(e.raid.win) + 1;
    const gain = Math.max(1000, (window.DD ? DD.clickPower : 1) * 30);
    DD.addDust(gain);
    e.frag = num(e.frag) + 2;
    let got = '';
    if (Math.random() < 0.55) {
      const a = rollArtifact(0.05);
      got = ' · 掉落「' + rarOf(a.r).name + '」圣遗物';
      sfx.drop();
    }
    sfx.kill();
    toast('⚔️ 击败「' + raid.name + '」！+' + fmt(gain) + ' 星尘 · 碎片 +2' + got, 3400);
    save();
    paintRaid();
    renderExp();
    DD.render();
  }
  function raidLose() {
    if (!raid || raid.done) return;
    raid.done = 'lose';
    toast('⌛ 讨伐超时，怪物溜走了', 2400);
    paintRaid();
    renderExp();
  }
  function openRaid() {
    const m = $('raidModal');
    if (!m) return;
    m.classList.remove('hidden');
    paintRaid();
  }
  function closeRaid() {
    const m = $('raidModal');
    if (m) m.classList.add('hidden');
    raid = null;
  }
  function paintRaid() {
    if (!raid) return;
    const left = Math.max(0, raid.left - (Date.now() - raid.t0));
    if (left <= 0 && !raid.done) raidLose();
    const hp = $('raidHp');
    const info = $('raidInfo');
    const em = $('raidEmoji');
    if (em) em.textContent = raid.done === 'win' ? '💥' : raid.emoji;
    if (hp) hp.style.width = ((raid.hp / raid.max) * 100).toFixed(1) + '%';
    if (info) {
      info.innerHTML =
        '<b>' + raid.name + '</b>' +
        '<span>' +
        (raid.done === 'win' ? '已击败' : raid.done === 'lose' ? '已逃跑' : '剩余 ' + Math.ceil(left / 1000) + ' 秒 · 点我攻击') +
        '</span>' +
        '<i>' + fmt(raid.hp) + ' / ' + fmt(raid.max) + '</i>';
    }
    const foot = $('raidFoot');
    if (foot) {
      foot.innerHTML = raid.done
        ? '<button type="button" data-raid="again">再来一场（剩余 ' + raidRunsLeft() + ' 次）</button>'
        : '<button type="button" data-raid="quit">放弃</button>';
    }
  }

  /* ===================== 9. 异星入侵 ===================== */
  let invader = null;
  const invCount = () => num((ensureDay() || EX()).daily.inv.n);

  function spawnInvader() {
    const st = S();
    if (!st || !window.DD || invader) return;
    if (invCount() >= 3) return;
    invader = { hp: 24 + st.world * 3, max: 24 + st.world * 3, until: Date.now() + 60000, el: null };
    const layer = $('stage');
    if (!layer) return;
    const box = document.createElement('button');
    box.type = 'button';
    box.className = 'invader';
    box.innerHTML = '<span>👾</span><i></i>';
    box.style.left = 18 + Math.random() * 58 + '%';
    box.style.top = 26 + Math.random() * 34 + '%';
    box.addEventListener('click', e => {
      e.stopPropagation();
      hitInvader();
    });
    layer.appendChild(box);
    invader.el = box;
    sfx.invade();
    toast('👾 异星入侵！60 秒内点它 ' + invader.max + ' 下赶走', 3200);
  }
  function hitInvader() {
    if (!invader) return;
    invader.hp -= 1;
    sfx.hit();
    if (invader.el) {
      const bar = invader.el.querySelector('i');
      if (bar) bar.style.width = Math.max(0, (invader.hp / invader.max) * 100) + '%';
      invader.el.classList.add('hit');
      setTimeout(() => invader.el && invader.el.classList.remove('hit'), 120);
    }
    if (invader.hp <= 0) killInvader();
  }
  function killInvader() {
    const e = ensureDay();
    bump('inv');
    e.daily.inv.n = num(e.daily.inv.n) + 1;
    e.daily.inv.next = Date.now() + 180000;
    e.frag = num(e.frag) + 3;
    if (window.DD) DD.addDust(Math.max(2000, DD.clickPower * 20));
    sfx.kill();
    toast('🛡️ 入侵者被赶走了！碎片 +3', 2600);
    if (invader.el) invader.el.remove();
    invader = null;
    save();
    renderExp();
  }
  function tickInvader(now) {
    const e = ensureDay();
    if (invader) {
      if (now > invader.until) {
        if (invader.el) invader.el.remove();
        invader = null;
        toast('👾 入侵者自己走了…下次别放它跑', 2400);
      }
      return;
    }
    if (invCount() >= 3) return;
    const st = S();
    if (!st) return;
    if (now < num(e.daily.inv.next)) return;
    if (Math.random() < 0.28) spawnInvader();
    e.daily.inv.next = now + 150000;
  }

  /* ===================== 10. 面板渲染 ===================== */
  function mountPanel() {
    if ($('panel-exp')) return;
    const nav = document.querySelector('.tabs');
    const main = document.querySelector('main.game');
    if (!nav || !main) return;
    const btn = document.createElement('button');
    btn.className = 'tab';
    btn.dataset.tab = 'exp';
    btn.type = 'button';
    btn.textContent = '远征';
    nav.appendChild(btn);
    const sec = document.createElement('section');
    sec.className = 'panel';
    sec.id = 'panel-exp';
    sec.innerHTML =
      '<div class="sys-head">' +
      '<div><b id="exFrag">0</b><span>圣遗物碎片</span></div>' +
      '<div><b id="exDaily">0/5</b><span>今日任务</span></div>' +
      '<div><b id="exRaidLeft">0</b><span>今日讨伐</span></div>' +
      '</div>' +
      '<h2>每日任务</h2>' +
      '<ul id="exTasks" class="ex-tasks"></ul>' +
      '<h2>异星入侵</h2>' +
      '<div id="exInv" class="ex-inv"></div>' +
      '<h2>星际讨伐</h2>' +
      '<div id="exRaid" class="ex-raid"></div>' +
      '<h2>圣遗物</h2>' +
      '<div id="exArt" class="ex-art"></div>' +
      '<h2>异能伙伴</h2>' +
      '<div id="exPals" class="ex-pals"></div>' +
      '<h2>星章商人</h2>' +
      '<div id="exShop" class="ex-shop"></div>';
    nav.parentNode.insertBefore(sec, nav.nextSibling);

    btn.addEventListener('click', () => {
      if (window.DD) DD.switchTab('exp');
      sec.classList.add('active');
      // game.js 的 tabs 数组是启动时收集的，不含这枚后加的按钮，
      // 所以高亮要自己点，不然面板开了按钮却是不亮的
      btn.classList.add('active');
      renderExp();
    });
    document.querySelectorAll('.tabs .tab').forEach(t => {
      if (t.dataset.tab === 'exp') return;
      t.addEventListener('click', () => {
        sec.classList.remove('active');
        btn.classList.remove('active');
      });
    });
    bindPanel();
  }

  function renderExp() {
    if (!S() || !$('panel-exp')) return;
    ensureDay();
    const e = EX();
    const list = dailyList();
    const done = list.filter(t => num(e.daily.claim[t.id])).length;
    if ($('exFrag')) $('exFrag').textContent = fmt(e.frag);
    if ($('exDaily')) $('exDaily').textContent = done + '/' + list.length;
    if ($('exRaidLeft')) $('exRaidLeft').textContent = raidRunsLeft() + ' 次';
    renderTasks();
    renderInv();
    renderRaidBox();
    renderArt();
    renderPals();
    renderShop();
  }

  function taskLine(t, claim, cur) {
    const ok = cur >= t.goal;
    return (
      '<li class="ex-task' + (claim ? ' done' : ok ? ' ok' : '') + '">' +
      '<span class="ex-task-ico">' + t.icon + '</span>' +
      '<div class="ex-task-main"><b>' + t.name + '</b><i>' + rwText(t.rw) + '</i>' +
      '<span class="ex-task-bar"><s style="width:' + Math.min(100, (cur / t.goal) * 100) + '%"></s></span></div>' +
      '<span class="ex-task-num">' + fmt(cur) + '/' + fmt(t.goal) + '</span>' +
      (claim
        ? '<span class="ex-task-btn done">已领</span>'
        : '<button type="button" data-task="' + t.id + '"' + (ok ? '' : ' disabled') + '>' +
          (ok ? '领取' : '进行中') +
          '</button>') +
      '</li>'
    );
  }

  function renderTasks() {
    const box = $('exTasks');
    if (!box) return;
    const e = EX();
    let html = '';
    dailyList().forEach(t => {
      html += taskLine(t, !!e.daily.claim[t.id], taskProgress(t));
    });
    const w = weekTask();
    if (w) {
      const wClaim = !!e.week.claim[w.id];
      html +=
        '<li class="ex-task ex-week' + (wClaim ? ' done' : '') + '">' +
        '<span class="ex-task-ico">🗓️</span>' +
        '<div class="ex-task-main"><b>本周任务 · ' + w.name + '</b><i>' + rwText(w.rw) + '</i>' +
        '<span class="ex-task-bar"><s style="width:' +
        Math.min(100, (taskProgress(w) / w.goal) * 100) + '%"></s></span></div>' +
        '<span class="ex-task-num">' + fmt(taskProgress(w)) + '/' + fmt(w.goal) + '</span>' +
        (wClaim
          ? '<span class="ex-task-btn done">已领</span>'
          : '<button type="button" class="week-btn" data-task="' + w.id + '"' +
            (taskProgress(w) >= w.goal ? '' : ' disabled') + '>' +
            (taskProgress(w) >= w.goal ? '领奖' : '进行中') +
            '</button>') +
        '</li>';
    }
    box.innerHTML = html;
  }

  function renderInv() {
    const box = $('exInv');
    if (!box) return;
    const n = invCount();
    const left = invader ? Math.max(0, Math.ceil((invader.until - Date.now()) / 1000)) : 0;
    box.innerHTML =
      '<div class="ex-inv-card">' +
      '<span class="ex-inv-emoji">' + (invader ? '👾' : n >= 3 ? '🛡️' : '📡') + '</span>' +
      '<div class="ex-inv-main"><b>' +
      (invader ? '入侵进行中 · 剩 ' + left + ' 秒' : n >= 3 ? '今天已经打跑 3 波了' : '雷达扫描中，随时可能来') +
      '</b><span>每天最多 3 波，击退一波：碎片 +3 · 星尘奖励</span></div>' +
      '<span class="ex-inv-count">' + n + '/3</span>' +
      '</div>' +
      '<p class="panel-tip small">入侵者会跳到星球舞台上，60 秒内点它 ' +
      (invader ? invader.max : '一些') +
      ' 下就能打跑。它会自己走动，找不到就左右看看。</p>';
  }

  function renderRaidBox() {
    const box = $('exRaid');
    if (!box) return;
    const e = EX();
    box.innerHTML =
      '<div class="ex-raid-card">' +
      '<div class="ex-raid-head"><b>⚔️ 星际讨伐</b><span>今日 ' + num(e.raid.runs) + '/' + RAID_MAX + ' 次 · 已胜 ' + num(e.raid.win) + '</span></div>' +
      '<p class="panel-tip small">点怪物造成伤害，30 秒内打死算赢：星尘奖励 + 圣遗物碎片，有概率直接掉一件圣遗物。</p>' +
      '<button type="button" data-raid="start"' + (raidRunsLeft() > 0 ? '' : ' disabled') + '>' +
      (raidRunsLeft() > 0 ? '开始讨伐' : '明天再来') +
      '</button>' +
      '</div>';
  }

  function renderArt() {
    const box = $('exArt');
    if (!box) return;
    const e = EX();
    let html = '<div class="ex-slots">';
    SLOTS.forEach(s => {
      const a = e.bag.filter(x => x && x.uid === e.art[s.id])[0];
      html +=
        '<div class="ex-slot' + (a ? ' has r' + a.r : '') + '">' +
        '<span class="ex-slot-ico">' + (a ? '◆' : s.icon) + '</span>' +
        '<b>' + s.name + '</b>' +
        '<i>' + (a ? artLine(a) : '空着') + '</i>' +
        (a ? '<button type="button" data-unequip="' + s.id + '">卸下</button>' : '') +
        '</div>';
    });
    html += '</div>';
    html +=
      '<div class="ex-art-foot"><span>碎片 <b>' + fmt(e.frag) + '</b></span>' +
      '<button type="button" data-art="craft">用 20 碎片打造一件</button></div>';
    const bag = e.bag.slice().reverse().slice(0, 24);
    if (bag.length) {
      html += '<ul class="ex-bag">';
      bag.forEach(a => {
        const eq = e.art[a.slot] === a.uid;
        html +=
          '<li class="r' + a.r + (eq ? ' eq' : '') + '">' +
          '<span>' + SLOTS.filter(s => s.id === a.slot)[0].icon + '</span>' +
          '<div><b>' + artLine(a) + '</b><i>' + rarOf(a.r).name + '</i></div>' +
          (eq ? '<em>已装备</em>' : '<button type="button" data-equip="' + a.uid + '">装备</button>') +
          '<button type="button" class="ghost tiny" data-melt="' + a.uid + '">分解</button>' +
          '</li>';
      });
      html += '</ul>';
    } else {
      html += '<p class="panel-tip small">还没有圣遗物。打怪或者打造都能拿到。</p>';
    }
    box.innerHTML = html;
  }

  function renderPals() {
    const box = $('exPals');
    if (!box) return;
    const e = EX();
    let html = '';
    PALS.forEach(p => {
      const own = palOwned(p.id);
      const aff = own ? num((e.pals[p.id] || {}).aff) : 0;
      const lv = palLv(p.id);
      const cd = own ? Math.max(0, 3 * 3600000 - (Date.now() - num((e.pals[p.id] || {}).at))) : 0;
      html +=
        '<div class="ex-pal' + (own ? ' own' : '') + '">' +
        '<span class="ex-pal-ico" style="color:' + p.color + '">' + p.icon + '</span>' +
        '<div class="ex-pal-main"><b>' + p.name + '</b><i>' + p.desc + '</i>' +
        (own
          ? '<span class="ex-pal-bond"><s><u style="width:' + aff + '%"></u></s>好感 ' +
            Math.floor(aff) + '/100 · 羁绊 Lv.' + lv + '</span>'
          : '') +
        '</div>' +
        (own
          ? '<div class="ex-pal-acts"><button type="button" data-bond="' + p.id + '"' +
            (cd > 0 ? ' disabled' : '') + '>' +
            (cd > 0 ? '互动 ' + Math.ceil(cd / 3600000) + 'h' : '互动') +
            '</button></div>'
          : '<button type="button" class="ex-pal-buy" data-pal="' + p.id + '">' + fmt(p.cost) + '</button>') +
        '</div>';
    });
    box.innerHTML = html;
  }

  /* ===================== 11. 面板交互 ===================== */
  function bindPanel() {
    const sec = $('panel-exp');
    if (!sec) return;
    sec.addEventListener('click', e => {
      const t = e.target;
      const tk = t.closest('[data-task]');
      if (tk) return claimTask(tk.dataset.task);
      const rd = t.closest('[data-raid]');
      if (rd) {
        if (rd.dataset.raid === 'start') startRaid();
        return;
      }
      const eq2 = t.closest('[data-equip]');
      if (eq2) return equipArt(eq2.dataset.equip);
      const un = t.closest('[data-unequip]');
      if (un) {
        const ex = EX();
        delete ex.art[un.dataset.unequip];
        save();
        renderExp();
        render();
        return;
      }
      const me = t.closest('[data-melt]');
      if (me) return meltArt(me.dataset.melt);
      if (t.closest('[data-art="craft"]')) return craftArt();
      const pb = t.closest('[data-pal]');
      if (pb) return buyPal(pb.dataset.pal);
      const bd = t.closest('[data-bond]');
      if (bd) return bondPal(bd.dataset.bond);
    });

    const rm = $('raidModal');
    if (rm) {
      rm.addEventListener('click', ev => {
        if (ev.target.closest('#raidClose') || ev.target.id === 'raidModal') return closeRaid();
        const b = ev.target.closest('[data-raid]');
        if (b) {
          if (b.dataset.raid === 'again') {
            closeRaid();
            setTimeout(startRaid, 120);
          } else closeRaid();
          return;
        }
        if (ev.target.closest('#raidMon')) raidHit();
      });
    }
  }

  function claimTask(id) {
    const e = ensureDay();
    if (!e) return;
    const week = String(id).charAt(0) === 'w';
    const t = (week ? [weekTask()] : dailyList()).filter(x => x && x.id === id)[0];
    if (!t) return;
    const bucket = week ? e.week.claim : e.daily.claim;
    if (!bucket || bucket[id] || taskProgress(t) < t.goal) return;
    bucket[id] = 1;
    const sat = grantTaskReward(t.rw);
    sfx.task();
    toast(
      '✅ ' + (week ? '周任务' : '任务') + '完成：' + t.name + ' → ' + rwText(t.rw) +
      (sat ? ' · 卫星「' + sat + '」' : ''),
      3200
    );
    save();
    renderExp();
    render();
  }

  function equipArt(uid) {
    const a = artById(uid);
    if (!a) return;
    EX().art[a.slot] = a.uid;
    bump('equip');
    sfx.buy();
    save();
    renderExp();
    render();
  }
  function meltArt(uid) {
    const e = EX();
    const i = e.bag.findIndex(x => x && x.uid === uid);
    if (i < 0) return;
    const a = e.bag[i];
    if (e.art[a.slot] === a.uid) delete e.art[a.slot];
    e.bag.splice(i, 1);
    e.frag += a.r * 3;
    save();
    renderExp();
    render();
    toast('♻️ 分解成功：碎片 +' + a.r * 3, 1800);
  }
  function craftArt() {
    const e = EX();
    if (e.frag < 20) {
      toast('碎片不够，需要 20', 2000);
      return;
    }
    e.frag -= 20;
    bump('craft');
    const a = rollArtifact(0.2);
    sfx.drop();
    toast('🎁 打造出「' + rarOf(a.r).name + '」圣遗物：' + affName(a.aff), 2800);
    save();
    renderExp();
    render();
  }

  function buyPal(id) {
    const p = palOf(id);
    const st = S();
    if (!p || !st || palOwned(id)) return;
    if (st.dust < p.cost) {
      toast('星尘不够，要 ' + fmt(p.cost), 2200);
      return;
    }
    st.dust -= p.cost;
    EX().pals[id] = { owned: 1, aff: 0, at: 0 };
    sfx.buy();
    toast('🐾 ' + p.name + ' 加入了！' + p.line, 3200);
    save();
    renderExp();
    render();
  }

  function bondPal(id) {
    const e = ensureDay();
    const p = palOf(id);
    if (!p || !palOwned(id)) return;
    const rec = e.pals[id];
    if (Date.now() - num(rec.at) < 3 * 3600000) {
      toast('它有点累了，3 小时后再来', 2200);
      return;
    }
    rec.at = Date.now();
    rec.aff = clamp(num(rec.aff) + 12, 0, 100);
    bump('pal');
    if (window.DDPets) {
      try {
        DDPets.speak('big');
      } catch (_) {}
    }
    sfx.bond();
    const lv = clamp(Math.floor(rec.aff / 10), 0, 10);
    toast('💞 ' + p.name + ' 好感 +12（' + Math.floor(rec.aff) + '/100）· 羁绊 Lv.' + lv, 2800);
    if (rec.aff >= 100) toast('💖 ' + p.name + ' 好感满了，它会一直陪着你', 2600);
    save();
    renderExp();
    render();
  }

  /* ===================== 12. 钩子：点击 / 渲染 / 换星球 ===================== */
  function onClick(gain, crit, x, y) {
    const e = ensureDay();
    if (!e) return;
    bump('click');
    // 每点满 1000 下，星章商人到访一次
    if (num(e.day.click) % 1000 === 0) {
      shopVisit();
      setTimeout(openShop, 260);
    }
    const st = S();
    if (st && st.world === SUN_WORLD && !sunOn()) {
      e.mech.sun = Math.min(SUN_MAX, num(e.mech.sun) + 2);
    }
    // 共振成功：靠层数变化兜底计数（不受共振失败掉层影响）
    if (st) {
      if (num(st.reso) > num(e.lastReso)) bump('reso');
      e.lastReso = num(st.reso);
    }
    if (e.day.click % 100 === 0 && palOwned('beast')) {
      toast('🐺 雷鸣兽：今日点击 ' + e.day.click + ' 次，点击收益又高了一点', 1800);
    }
  }

  let lastRender = 0;
  function onRender() {
    const now = performance.now();
    if (now - lastRender < 420) return;
    lastRender = now;
    renderMechChip();
    const sec = $('panel-exp');
    if (sec && sec.classList.contains('active')) renderExp();
  }

  let lastWorld = -1;
  function onWorldChange() {
    const st = S();
    if (!st) return;
    if (st.world === lastWorld) return;
    const from = lastWorld;
    lastWorld = st.world;
    if (from < 0) return;
    // 常回家看看：回到已经通关的旧星球，每天每颗给一份回访礼
    if (st.world < num(st.maxWorld)) {
      const e = EX();
      const key = dayStr() + '#' + st.world;
      if (!e.visit[key]) {
        e.visit[key] = 1;
        bump('visit');
        const bonus = Math.max(1000, num(st.total) * 0.01);
        DD.addDust(bonus);
        save();
        const nm = W() ? W().name : '老家';
        setTimeout(() => toast('🏠 常回家看看：' + nm + ' 的居民送来 ' + fmt(bonus) + ' 星尘', 3000), 900);
      }
    }
    renderMechChip();
    renderExp();
  }

  /* ===================== 13. 启动 ===================== */
  function buildRaidModal() {
    if ($('raidModal')) return;
    const m = document.createElement('div');
    m.id = 'raidModal';
    m.className = 'modal hidden';
    m.innerHTML =
      '<div class="modal-box raid-box">' +
      '<div class="raid-head"><b>⚔️ 星际讨伐</b>' +
      '<button id="raidClose" class="ghost tiny" type="button">✕</button></div>' +
      '<div id="raidMon" class="raid-mon">' +
      '<div class="raid-emoji" id="raidEmoji">👾</div>' +
      '<div class="raid-hpbar"><i id="raidHp"></i></div>' +
      '<div class="raid-info" id="raidInfo"></div>' +
      '</div>' +
      '<div class="raid-foot" id="raidFoot"></div>' +
      '</div>';
    document.body.appendChild(m);
  }

  function buildMechChip() {
    if ($('exMech')) return;
    const stage = $('stage');
    if (!stage) return;
    const chip = document.createElement('button');
    chip.id = 'exMech';
    chip.type = 'button';
    chip.className = 'mech-chip ex-mech hidden';
    chip.innerHTML =
      '<span id="exMechIcon">☀️</span>' +
      '<span id="exMechName">日冕耀斑</span>' +
      '<i class="mech-bar"><s id="exMechFill"></s></i>' +
      '<em id="exMechVal">0%</em>';
    chip.addEventListener('click', releaseMech);
    stage.appendChild(chip);
  }

  function boot() {
    if (!window.DD) {
      setTimeout(boot, 200);
      return;
    }
    // 先建讨伐弹窗，再挂面板：bindPanel 里要给 #raidModal 绑点击，
    // 反过来就永远绑不上，怪物点了不掉血（v2.1.00 的老 bug）
    buildRaidModal();
    buildMechChip();
    mountPanel();
    ensureDay();
    lastWorld = S().world;
    setInterval(() => {
      if (!S()) return;
      ensureDay();
      mechTick(0.5);
      tickInvader(Date.now());
      onWorldChange();
      if (raid && !raid.done) paintRaid();
      renderMechChip();
    }, 500);
    setInterval(() => {
      const sec = $('panel-exp');
      if (sec && sec.classList.contains('active')) renderExp();
    }, 1200);
    renderExp();
    document.addEventListener(
      'pointerdown',
      () => {
        const a = audio();
        if (a && a.state === 'suspended') {
          try {
            a.resume();
          } catch (e) {}
        }
      },
      { once: true, passive: true }
    );
  }

  window.DDX = {
    mul: mul,
    onClick: onClick,
    onRender: onRender,
    renderExp: renderExp,
    EX: EX,
    tasks: dailyAll,
    weekTask: weekTask,
    shopVisit: shopVisit,
    openShop: openShop,
    grantPotion: grantPotion,
    potionMul: potionMul,
    PALS: PALS,
    SLOTS: SLOTS,
    startRaid: startRaid,
    releaseMech: releaseMech,
    sfx: sfx
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
