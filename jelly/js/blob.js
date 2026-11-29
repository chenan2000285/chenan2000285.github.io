// 软体果冻（Blob）：珠子环方案
// 每个果冻 = 16 个圆珠子围一圈 + 圆心锚点 + 弹簧约束
// 这不是"多边形刚体"，圆-圆碰撞是最便宜的碰撞检测，手机才跑得动

const BLOB_LEVELS = [
  { r: 16, color: '#63e6ff', glow: '#b8f5ff' },
  { r: 21, color: '#6effc0', glow: '#bfffdf' },
  { r: 27, color: '#ffe066', glow: '#fff3b8' },
  { r: 35, color: '#ffb057', glow: '#ffd7a8' },
  { r: 45, color: '#ff7a9c', glow: '#ffc3d2' },
  { r: 57, color: '#c07bff', glow: '#e3c6ff' },
  { r: 70, color: '#7d9bff', glow: '#c3cfff' },
  { r: 84, color: '#ff6b6b', glow: '#ffc0c0' },
];
const MAX_LEVEL = BLOB_LEVELS.length - 1;
let BEAD_COUNT = 14;
const BEAD_RATIO = 0.25; // 珠子半径 = 整体半径的 25%
// 是否加"隔一个的对角"约束。实测：+33% 约束，形状更挺但手机开销明显，默认关
let USE_DIAGONAL = false;

// 供基准测试调参用
function __setCfg(beads, diag) { BEAD_COUNT = beads; USE_DIAGONAL = diag; }

let blobUid = 0;

function createBlob(level, x, y) {
  const cfg = BLOB_LEVELS[level];
  const R = cfg.r;
  const beadR = Math.max(3, R * BEAD_RATIO);
  const group = -(++blobUid); // 负数 group：同一果冻内部的珠子互不碰撞

  const blob = {
    id: blobUid,
    level,
    radius: R,
    color: cfg.color,
    glow: cfg.glow,
    beads: [],
    center: null,
    constraints: [],
    x,
    y,
    ghostFrames: 0,   // >0 时不参与碰撞（合成后防爆用）
    isMerging: false,
    dead: false,
  };

  for (let i = 0; i < BEAD_COUNT; i++) {
    const a = (i / BEAD_COUNT) * Math.PI * 2 - Math.PI / 2;
    const bead = Bodies.circle(x + Math.cos(a) * R, y + Math.sin(a) * R, beadR, {
      friction: 0.5,
      frictionStatic: 0.6,
      restitution: 0.05,
      density: 0.001,
      sleepThreshold: 40, // 默认 60 太迟钝，静止 0.7 秒就该睡了
      // 只有内部珠子不互撞；和别的果冻、墙正常碰撞
      collisionFilter: { group, category: 0x0001, mask: 0xFFFFFFFF },
      label: 'bead',
    });
    bead.blob = blob;
    blob.beads.push(bead);
  }

  // 圆心锚点：隐形、不参与碰撞响应，只用来"撑开体积"
  const center = Bodies.circle(x, y, 1, {
    isSensor: true,
    frictionAir: 0.2, // 关键：不加这个中心点会被弹得到处乱窜，整颗果冻像触电
    collisionFilter: { group, category: 0x0002, mask: 0 },
    label: 'anchor',
  });
  // 圆心质量和整颗果冻的总质量接近，才不会反过来把珠子吸成一团
  Body.setMass(center, 1);
  center.blob = blob;
  blob.center = center;

  const chord1 = 2 * R * Math.sin(Math.PI / BEAD_COUNT);      // 相邻珠子
  const chord2 = 2 * R * Math.sin((2 * Math.PI) / BEAD_COUNT); // 隔一个的对角珠子

  for (let i = 0; i < BEAD_COUNT; i++) {
    const a = blob.beads[i];
    const b = blob.beads[(i + 1) % BEAD_COUNT];
    const c = blob.beads[(i + 2) % BEAD_COUNT];

    blob.constraints.push(Constraint.create({
      bodyA: a, bodyB: b, length: chord1, stiffness: 0.8, damping: 0.1,
    }));
    if (USE_DIAGONAL) {
      blob.constraints.push(Constraint.create({
        bodyA: a, bodyB: c, length: chord2, stiffness: 0.4, damping: 0.1,
      }));
    }
    // 到圆心的约束刚度必须低（0.2），太高会锁死形变，果冻就变石头
    blob.constraints.push(Constraint.create({
      bodyA: center, bodyB: a, length: R, stiffness: 0.2, damping: 0.1,
    }));
  }

  Composite.add(engine.world, [...blob.beads, center, ...blob.constraints]);
  return blob;
}

// 复用池里取出的果冻时，把珠子摆回圆周上的初始位置
function resetBlobPosition(blob, x, y) {
  blob.x = x;
  blob.y = y;
  Body.setPosition(blob.center, { x, y });
  Body.setVelocity(blob.center, { x: 0, y: 0 });
  Body.setAngularVelocity(blob.center, 0);

  const R = blob.radius;
  for (let i = 0; i < blob.beads.length; i++) {
    const a = (i / BEAD_COUNT) * Math.PI * 2 - Math.PI / 2;
    const bead = blob.beads[i];
    Body.setPosition(bead, { x: x + Math.cos(a) * R, y: y + Math.sin(a) * R });
    Body.setVelocity(bead, { x: 0, y: 0 });
    Body.setAngularVelocity(bead, 0);
  }
}

// 幽灵状态：珠子暂时不参与碰撞
function setGhost(blob, on) {
  for (const bead of blob.beads) {
    bead.collisionFilter.mask = on ? 0 : 0xFFFFFFFF;
    bead.isSensor = on;
  }
}

// 果冻当前的真实中心 = 所有珠子坐标的平均，比锚点更准
function blobCenter(blob) {
  let sx = 0, sy = 0;
  for (const b of blob.beads) { sx += b.position.x; sy += b.position.y; }
  const n = blob.beads.length;
  blob.x = sx / n;
  blob.y = sy / n;
  return { x: blob.x, y: blob.y };
}
