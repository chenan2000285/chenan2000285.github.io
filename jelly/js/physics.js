// Matter.js 0.20.0 —— 物理世界初始化
// 逻辑坐标固定 360x640，任何屏幕上物理表现完全一致，参数不用改
const { Engine, Composite, Bodies, Body, Constraint, Events } = Matter;

const WORLD_W = 360;
const WORLD_H = 640;

const engine = Engine.create({
  // 静止堆叠的球不再参与积分，省 CPU
  enableSleeping: true,
  // 软体珠子环需要比默认值更高的迭代，否则珠子会被挤穿
  positionIterations: 8,
  velocityIterations: 6,
  // 默认 2 不够，珠子之间的相对位置会松垮，果冻变烂泥
  constraintIterations: 4,
});

engine.gravity.y = 1;
engine.gravity.scale = 0.001; // Matter 默认值，保持

// 墙：静态矩形，高摩擦 + 低弹性，让球堆得住不弹
const WALL_OPTS = {
  isStatic: true,
  friction: 0.8,
  frictionStatic: 1.0,
  restitution: 0.02,
  label: 'wall',
};

const walls = [
  Bodies.rectangle(WORLD_W / 2, WORLD_H + 40, WORLD_W + 120, 80, WALL_OPTS), // 地板
  Bodies.rectangle(-40, WORLD_H / 2, 80, WORLD_H * 2, WALL_OPTS),           // 左墙
  Bodies.rectangle(WORLD_W + 40, WORLD_H / 2, 80, WORLD_H * 2, WALL_OPTS),  // 右墙
];
Composite.add(engine.world, walls);
