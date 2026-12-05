// 点点星球 v6 —— 每星球独立数值 / 星核共振 / 星尘连锁 / 独立成就
// 阅读顺序：1 配置 → 2 状态 → 3 计算 → 4 存档 → 5 天气时间
//          → 6 场景与点击（含连锁） → 7 列表与图鉴 → 8 购买/身份/跃迁
//          → 9 星核共振 → 10 成就 → 11 渲染 → 12 启动
(() => {
  'use strict';

  // 数字单位表：必须放在最前面，fmt() 在构建星球数据时就会被调用
  // 一直排到「极」，再往上用科学计数（双精度能表示到 1.8e308）
  const BIG_UNITS = [
    [1e48, '极'],
    [1e44, '载'],
    [1e40, '正'],
    [1e36, '涧'],
    [1e32, '沟'],
    [1e28, '穰'],
    [1e24, '秭'],
    [1e20, '垓'],
    [1e16, '京'],
    [1e12, '万亿']
  ];

  /* ===================== 1. 配置 ===================== */

  const SAVE_KEY = 'aiweb.clicker.v4';
  const SAVE_BAK = 'aiweb.clicker.v4.bak'; // 上一次的完整存档，主存档坏了能退回去
  const SAVE_BAD = 'aiweb.clicker.v4.broken'; // 解析失败的原始文本，留着人工抢救
  // 读档按顺序找，新版本永远不要改 SAVE_KEY，只往这个列表前面加
  const SAVE_KEYS = [
    'aiweb.clicker.v6',
    'aiweb.clicker.v5',
    'aiweb.clicker.v4',
    'aiweb.clicker.v3',
    'aiweb.clicker.v2',
    'aiweb.clicker.v1'
  ];
  const WX_KEY = 'aiweb.clicker.wx.v1';
  const CITY_KEY = 'aiweb.clicker.city.v1';
  const LOC_KEY = 'aiweb.clicker.loc.v1';
  const INTRO_KEY = 'aiweb.clicker.intro.v1';
  // 玩家群：换群只改这一行，群号、复制、跳转、推广条都跟着走
  // join 留空会自动用 QQ 的加群深链；如果有 qm.qq.com 的短链就填这里
  const QQ_GROUP = { num: '1130477466', join: '' };
  const QQ_PROMO_KEY = 'aiweb.clicker.qqpromo.v1';

  // 数值版本：曲线大改时 +1，旧档会重置本星球进度（跨星球资产保留）
  const NUM_VER = 2;
  const AUTOSAVE_MS = 5000;
  const OFFLINE_CAP_MS = 12 * 3600 * 1000;
  const CRIT_MULTI = 3; // 暴击倍率
  // 身份是整条成长线的骨架，之前给得太保守（×1.5 / +25%），
  // 9 个身份走下来只 ×38，玩家感觉「升了身份没感觉」。整体上调：
  const RANK_CLICK = 1.75; // 晋升后点击力乘多少（9 级 ≈ ×88）
  const RANK_CPS = 0.3; // 晋升后自动产出加多少（满身份 +240%，原来 +378%）
  const CRIT_CAP = 0.35; // 暴击率上限
  const CLICK_LIMIT = 16; // 每秒最多算这么多次点击（防连点器）
  const CHAIN_WINDOW = 1500; // 连击窗口（毫秒）
  const RESO_MAX = 8; // 星核共振最高层数
  const RESO_STEP = 0.05; // 每层共振的全产出加成（8 层 ×1.4，原来 ×1.56）
  const RESO_DECAY_MS = 22000; // 多久没共振成功掉一层
  const WX_TTL = 8 * 60 * 1000; // 天气缓存有效期

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // 每颗星球：gain 收益倍率；升级/资产/共振门槛/成就全部独立
  // kind: click 点击 / cps 每秒 / crit 暴击率 / mult 全部产出加成
  /* ===================== 1.5 星球数据 =====================
     十颗星球 × 9 个身份 × 10 项升级。每颗星球的「收益倍率」和
     「物价」一起翻倍，所以节奏一致，只换皮和绝对数字。
     ======================================================= */

  const RANK_SETS = [
    [
      { name: '拾尘者', icon: '🌫️' },
      { name: '星尘学徒', icon: '🌱' },
      { name: '街角名人', icon: '✨' },
      { name: '有车一族', icon: '🚗' },
      { name: '有房一族', icon: '🏠' },
      { name: '星际商人', icon: '💼' },
      { name: '星系名流', icon: '🌟' },
      { name: '月面巨富', icon: '💎' },
      { name: '星尘君王', icon: '👑' }
    ],
    [
      { name: '火花', icon: '🔥' },
      { name: '熔炉工', icon: '⚒️' },
      { name: '星火骑士', icon: '🐉' },
      { name: '火焰车神', icon: '🏎️' },
      { name: '熔岩豪宅主', icon: '🏡' },
      { name: '火山大亨', icon: '🌋' },
      { name: '星火之王', icon: '👑' },
      { name: '不灭薪王', icon: '♨️' },
      { name: '太阳领主', icon: '☀️' }
    ],
    [
      { name: '冰晶', icon: '❄️' },
      { name: '雪原旅人', icon: '🧊' },
      { name: '寒霜骑士', icon: '🗡️' },
      { name: '极光车手', icon: '🌌' },
      { name: '冰宫主人', icon: '🏰' },
      { name: '寒霜女皇', icon: '👸' },
      { name: '永夜守望', icon: '🌑' },
      { name: '极地星神', icon: '🧿' },
      { name: '永冻之主', icon: '🪙' }
    ],
    [
      { name: '孢子', icon: '🍃' },
      { name: '林间行者', icon: '🚶' },
      { name: '藤蔓术士', icon: '🌿' },
      { name: '兽群之主', icon: '🐾' },
      { name: '绿洲城主', icon: '🌳' },
      { name: '生命贤者', icon: '🧙' },
      { name: '世界树使', icon: '🌍' },
      { name: '森罗万象', icon: '🪷' },
      { name: '丛林星神', icon: '🐲' }
    ]
  ];

  const UP_NAMES = [
    [
      '星尘手指',
      '采集无人机',
      '幸运符',
      '星核反应堆',
      '引力透镜',
      '共鸣棱镜',
      '反物质引擎',
      '星尘矩阵',
      '恒星熔炉',
      '奇点反应堆'
    ],
    [
      '熔岩指尖',
      '火种无人机',
      '烈焰幸运符',
      '熔炉反应堆',
      '岩浆透镜',
      '火山共鸣',
      '等离子引擎',
      '烈焰矩阵',
      '恒星锻炉',
      '超新星核心'
    ],
    [
      '冰锥指尖',
      '霜翼无人机',
      '极光幸运符',
      '冰核反应堆',
      '寒冰透镜',
      '极光共鸣',
      '零度引擎',
      '霜蓝矩阵',
      '寒潮熔炉',
      '绝对零度核心'
    ],
    [
      '藤蔓指尖',
      '叶脉无人机',
      '生命幸运符',
      '生命树反应堆',
      '光合透镜',
      '翡翠共鸣',
      '年轮引擎',
      '翡翠矩阵',
      '世界树熔炉',
      '创世种子'
    ]
  ];

  // base 是本星球 need0 的比例；amount 是本档位每级加多少产出。
  // 全产出加成两档合计最多约 ×7，不再出现 ×100 的逆天倍率。
  const UP_TIERS = [
    // 前三级单独便宜：新星球第一级大概 20~30 下点击就能买，不至于开局就卡死
    { kind: 'click', amount: 1, base: 0.012, growth: 1.16, max: 600 },
    { kind: 'cps', amount: 1, base: 0.06, growth: 1.17, max: 2500 },
    { kind: 'crit', amount: 0.03, base: 0.36, growth: 3.0, max: 8 },
    { kind: 'cps', amount: 4, base: 1.6, growth: 1.18, max: 2500 },
    { kind: 'cps', amount: 20, base: 12, growth: 1.19, max: 2500 },
    { kind: 'mult', amount: 0.04, base: 45, growth: 1.42, max: 30 },
    { kind: 'cps', amount: 120, base: 160, growth: 1.2, max: 2500 },
    { kind: 'mult', amount: 0.06, base: 600, growth: 1.48, max: 20 },
    { kind: 'cps', amount: 700, base: 2200, growth: 1.21, max: 2500 },
    { kind: 'cps', amount: 4000, base: 8000, growth: 1.22, max: 2500 }
  ];

  const ASSET_SETS = [
    [
      { name: '小汽车', icon: '🚗', rep: 10 },
      { name: '跑车', icon: '🏎️', rep: 30 },
      { name: '公寓', icon: '🏢', rep: 60 },
      { name: '豪华跑车', icon: '🚙', rep: 120 },
      { name: '别墅', icon: '🏡', rep: 400 },
      { name: '星际豪宅', icon: '🛸', rep: 1500 },
      { name: '私人空间站', icon: '🛰️', rep: 4000 }
    ],
    [
      { name: '熔岩摩托', icon: '🏍️', rep: 10 },
      { name: '火焰跑车', icon: '🏎️', rep: 30 },
      { name: '熔岩公寓', icon: '🏢', rep: 60 },
      { name: '火山飞机', icon: '✈️', rep: 120 },
      { name: '岩浆别墅', icon: '🏡', rep: 400 },
      { name: '火山宫殿', icon: '🏰', rep: 1500 },
      { name: '恒星级熔炉', icon: '🌋', rep: 4000 }
    ],
    [
      { name: '冰原雪橇', icon: '🛷', rep: 10 },
      { name: '极光跑车', icon: '🚘', rep: 30 },
      { name: '冰晶公寓', icon: '🧊', rep: 60 },
      { name: '霜翼飞机', icon: '🛩️', rep: 120 },
      { name: '冰宫', icon: '🏰', rep: 400 },
      { name: '极光城堡', icon: '🌌', rep: 1500 },
      { name: '永冻方舟', icon: '🚢', rep: 4000 }
    ],
    [
      { name: '藤蔓滑板', icon: '🛹', rep: 10 },
      { name: '森林飞车', icon: '🚙', rep: 30 },
      { name: '树屋公寓', icon: '🌳', rep: 60 },
      { name: '翡翠飞船', icon: '🛸', rep: 120 },
      { name: '树冠圣殿', icon: '🏛️', rep: 400 },
      { name: '世界树宫殿', icon: '🌍', rep: 1500 },
      { name: '生命方舟', icon: '🌱', rep: 4000 }
    ]
  ];

  // 资产：买一件一个价，价格恒定不变，件数也不设上限（0 = 无限）。
  // 声望需求后期很大，靠「每件固定 +N 声望」慢慢买就行，不会卡在 10 件。
  const ASSET_COST_SHARE = [0.0001, 0.0004, 0.0009, 0.002, 0.004, 0.009, 0.02];
  const ASSET_REP_SHARE = [0.01, 0.02, 0.035, 0.055, 0.08, 0.11, 0.16];
  const ASSET_MAX = 0;
  // 声望门槛的形状（第 8 个身份归一为 1），再按星球的资产购买力缩放，
  // 这样每颗星球「要买多少资产」的比例一致，不会因为数值变小而买不起。
  const REP_SHAPE = [0, 0.0007, 0.003, 0.01, 0.03, 0.08, 0.2, 0.47, 1];
  const repNeed = (i, meta) =>
    Math.max(0, Math.round(0.04 * Math.pow(meta.ratio, 8) * REP_SHAPE[i]));
  const RESO_SETS = [
    [0, 0, 1, 1, 2, 2, 3, 4, 5],
    [0, 1, 1, 2, 2, 3, 4, 5, 6],
    [0, 1, 2, 2, 3, 4, 5, 6, 7],
    [0, 1, 2, 3, 3, 4, 5, 6, 8]
  ];
  // 宠物战力门槛：第 1 颗星球为 0，之后每颗星球的后期身份要用宠物战力
  const PET_NEED = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 30, 90, 240],
    [0, 0, 0, 0, 0, 180, 480, 960, 1800],
    [0, 0, 0, 0, 0, 540, 1500, 3600, 7200],
    [0, 0, 0, 0, 0, 960, 2500, 5400, 10800],
    [0, 0, 0, 0, 0, 1440, 3600, 7800, 15600]
  ];
  // 星章门槛：小游戏打出来的
  const BADGE_NEED = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 2, 3, 4],
    [0, 0, 0, 0, 0, 3, 5, 8, 12]
  ];

  /* ---- 第 5、6 颗星球：量子 / 虚空 ---- */
  RANK_SETS.push(
    [
      { name: '量子沫', icon: '⚛️' },
      { name: '观测者', icon: '🔭' },
      { name: '纠缠行者', icon: '🌀' },
      { name: '超导骑士', icon: '⚡' },
      { name: '虫洞领航', icon: '🕳️' },
      { name: '量子富豪', icon: '💠' },
      { name: '时空织者', icon: '🧵' },
      { name: '薛定谔之主', icon: '🐈' },
      { name: '量子之神', icon: '🌌' }
    ],
    [
      { name: '虚无', icon: '🕳️' },
      { name: '熵之信徒', icon: '🌫️' },
      { name: '寂静行者', icon: '👤' },
      { name: '暗物质君王', icon: '🖤' },
      { name: '黑洞领主', icon: '⚫' },
      { name: '维度吞噬者', icon: '🐙' },
      { name: '终焉守望', icon: '🕯️' },
      { name: '虚空主宰', icon: '👁️' },
      { name: '万有归零', icon: '♾️' }
    ]
  );
  UP_NAMES.push(
    [
      '量子指尖',
      '概率无人机',
      '纠缠幸运符',
      '量子反应堆',
      '观测透镜',
      '退相干棱镜',
      '虫洞引擎',
      '叠加矩阵',
      '时空熔炉',
      '量子奇点'
    ],
    [
      '虚空触须',
      '熵流无人机',
      '寂静幸运符',
      '虚无反应堆',
      '黑洞透镜',
      '终焉共鸣',
      '维度引擎',
      '虚空矩阵',
      '永恒熔炉',
      '归零核心'
    ]
  );
  ASSET_SETS.push(
    [
      { name: '量子滑板', icon: '🛹', rep: 10 },
      { name: '纠缠机车', icon: '🏍️', rep: 30 },
      { name: '叠加公寓', icon: '🏢', rep: 60 },
      { name: '概率飞机', icon: '✈️', rep: 120 },
      { name: '虫洞别墅', icon: '🏡', rep: 400 },
      { name: '时空城堡', icon: '🏰', rep: 1500 },
      { name: '量子方舟', icon: '🚀', rep: 4000 }
    ],
    [
      { name: '虚空浮舟', icon: '🛶', rep: 10 },
      { name: '熵流战车', icon: '🚙', rep: 30 },
      { name: '寂灭居所', icon: '⬛', rep: 60 },
      { name: '维度穿梭机', icon: '🛸', rep: 120 },
      { name: '黑洞宫殿', icon: '🏯', rep: 400 },
      { name: '终焉圣殿', icon: '⛩️', rep: 1500 },
      { name: '万有归零环', icon: '♾️', rep: 4000 }
    ]
  );
  /* ---- 第 7–8 颗星球：曜金 / 终焉（第一宇宙收尾，删掉幻梦与时序） ---- */
  RANK_SETS.push(
    [
      { name: '铜板', icon: '🪙' },
      { name: '星尘囊', icon: '👝' },
      { name: '账房先生', icon: '🧮' },
      { name: '商号掌柜', icon: '🏪' },
      { name: '银行东家', icon: '🏦' },
      { name: '金库主人', icon: '🔐' },
      { name: '黄金公爵', icon: '👑' },
      { name: '财富之神', icon: '💎' },
      { name: '曜金之主', icon: '🌟' }
    ],
    [
      { name: '微尘', icon: '✨' },
      { name: '余烬', icon: '🔥' },
      { name: '拾荒者', icon: '🧺' },
      { name: '边界行者', icon: '🚶' },
      { name: '归零信徒', icon: '🕯️' },
      { name: '寂静之王', icon: '🤫' },
      { name: '终末观测者', icon: '🔭' },
      { name: '万物终章', icon: '📖' },
      { name: '无始无终', icon: '♾️' }
    ]
  );
  UP_NAMES.push(
    [
      '铜币指尖',
      '金蚁无人机',
      '财运护符',
      '金库反应堆',
      '水晶透镜',
      '金脉共鸣',
      '熔金引擎',
      '黄金矩阵',
      '财富熔炉',
      '聚宝奇点'
    ],
    [
      '余烬指尖',
      '灰烬无人机',
      '残页护符',
      '终结反应堆',
      '黑镜透镜',
      '静默共鸣',
      '终焉引擎',
      '终焉矩阵',
      '终末熔炉',
      '无始核心'
    ]
  );
  ASSET_SETS.push(
    [
      { name: '铜板袋', icon: '👝', rep: 10 },
      { name: '账房马车', icon: '🐎', rep: 30 },
      { name: '商号大楼', icon: '🏦', rep: 60 },
      { name: '私人飞机', icon: '✈️', rep: 120 },
      { name: '金库别墅', icon: '🏡', rep: 400 },
      { name: '黄金城堡', icon: '🏰', rep: 1500 },
      { name: '曜金浮岛', icon: '🏝️', rep: 4000 }
    ],
    [
      { name: '纸船', icon: '⛵', rep: 10 },
      { name: '灰烬战车', icon: '🚙', rep: 30 },
      { name: '寂静小居', icon: '🏚️', rep: 60 },
      { name: '黑洞飞船', icon: '🛸', rep: 120 },
      { name: '终焉宫殿', icon: '🏯', rep: 400 },
      { name: '归零圣所', icon: '🕯️', rep: 1500 },
      { name: '无始之环', icon: '♾️', rep: 4000 }
    ]
  );
  /* ---- 第 9–10 颗星球：星云 / 永恒（第一宇宙新收尾） ---- */
  RANK_SETS.push(
    [
      { name: '星云拾荒者', icon: '🌫️' },
      { name: '气态矿工', icon: '⛏️' },
      { name: '云海领航', icon: '⛵' },
      { name: '星尘织梦', icon: '🧶' },
      { name: '极光牧者', icon: '🦌' },
      { name: '星云商人', icon: '🛒' },
      { name: '幻彩公爵', icon: '🎭' },
      { name: '星海诗人', icon: '📜' },
      { name: '星云之主', icon: '🌌' }
    ],
    [
      { name: '第一缕光', icon: '🌅' },
      { name: '时间旅人', icon: '⏳' },
      { name: '光之记录者', icon: '📖' },
      { name: '永恒工匠', icon: '🔨' },
      { name: '回响守望', icon: '🔔' },
      { name: '光年行者', icon: '🚀' },
      { name: '永恒领主', icon: '👑' },
      { name: '万古长明', icon: '🕯️' },
      { name: '永恒之主', icon: '♾️' }
    ]
  );
  UP_NAMES.push(
    [
      '星云指尖',
      '气体采集机',
      '星云护符',
      '涌动反应堆',
      '极光透镜',
      '星尘共鸣',
      '云海引擎',
      '星云矩阵',
      '幻彩熔炉',
      '星海奇点'
    ],
    [
      '永恒指尖',
      '光尘无人机',
      '回响护符',
      '永动反应堆',
      '时光透镜',
      '回响共鸣',
      '永恒引擎',
      '时间矩阵',
      '长明熔炉',
      '永恒核心'
    ]
  );
  ASSET_SETS.push(
    [
      { name: '云帆小艇', icon: '⛵', rep: 10 },
      { name: '星尘滑翔翼', icon: '🪂', rep: 30 },
      { name: '气态浮岛', icon: '🏝️', rep: 60 },
      { name: '星云飞船', icon: '🚀', rep: 120 },
      { name: '极光别墅', icon: '🏡', rep: 400 },
      { name: '星海城堡', icon: '🏰', rep: 1500 },
      { name: '星云方舟', icon: '🛸', rep: 4000 }
    ],
    [
      { name: '时光沙漏', icon: '⏳', rep: 10 },
      { name: '光年战车', icon: '🚙', rep: 30 },
      { name: '永恒居所', icon: '🏠', rep: 60 },
      { name: '回响飞船', icon: '🛰️', rep: 120 },
      { name: '长明宫殿', icon: '🏯', rep: 400 },
      { name: '永昼圣殿', icon: '⛩️', rep: 1500 },
      { name: '永恒之环', icon: '💫', rep: 4000 }
    ]
  );
  RESO_SETS.push(
    [0, 1, 2, 3, 3, 4, 5, 6, 7],
    [0, 1, 2, 3, 4, 4, 5, 6, 7],
    [0, 1, 2, 3, 4, 5, 5, 6, 7],
    [0, 1, 2, 3, 4, 5, 6, 7, 8]
  );
  BADGE_NEED.push(
    [0, 0, 0, 0, 0, 4, 7, 10, 14],
    [0, 0, 0, 0, 0, 5, 9, 13, 18],
    [0, 0, 0, 0, 0, 5, 8, 12, 16],
    [0, 0, 0, 0, 0, 7, 11, 16, 22]
  );
  PET_NEED.push(
    [0, 0, 0, 0, 0, 1800, 4200, 9000, 18000],
    [0, 0, 0, 0, 0, 2700, 6300, 13500, 27000]
  );

  RESO_SETS.push(
    [0, 1, 2, 3, 4, 4, 5, 6, 8],
    [0, 1, 2, 3, 4, 5, 5, 6, 8]
  );
  BADGE_NEED.push(
    [0, 0, 0, 0, 0, 8, 12, 17, 24],
    [0, 0, 0, 0, 0, 9, 14, 20, 28]
  );
  PET_NEED.push(
    [0, 0, 0, 0, 0, 2200, 5400, 12000, 24000],
    [0, 0, 0, 0, 0, 3300, 8000, 17000, 34000]
  );

  /* 十颗星球。三件事决定节奏：
     - need0 本星球第一个身份的星尘门槛（每颗星球数字都不同）
     - ratio 每升一个身份，门槛乘多少（越大越慢）
     - gain  内部物价与收入系数（不对外显示，只用来换算绝对值）
     目标：第 1 颗约 30 分钟，十颗全部约 30 小时（积极点击，不含挂机）。 */
  /* ---- 第二宇宙：六颗星球各带一条「法则」，改变的是打法而不是数字 ----
     法则是乘区，不改基础公式；所以第一宇宙的一切数据照旧。 */
  const LAWS = {
    gravity: {
      name: '引力法则',
      icon: '🌑',
      desc: '自动产出 ×3，手动点击 ×0.4 —— 想赢就把手指放下'
    },
    entropy: {
      name: '熵增法则',
      icon: '🔥',
      desc: '自动产出 ×3.5，但每秒烧掉 0.5% 手上的星尘，攒不住星尘'
    },
    tide: {
      name: '潮汐法则',
      icon: '🌊',
      desc: '所有收益按 45 秒周期在 0.35~1.9 倍之间起伏'
    },
    mirror: {
      name: '镜像法则',
      icon: '🪞',
      desc: '自动产出 ×2.6，但升级和资产都贵 60%'
    },
    negentropy: {
      name: '逆熵法则',
      icon: '❄️',
      desc: '星核共振门槛减半，自动产出 ×0.8 —— 靠共振翻盘'
    },
    colony: {
      name: '殖民法则',
      icon: '🛰️',
      desc: '自动产出 ×1.2，殖民加成翻倍（每级 +24%）'
    }
  };

  /* v2.2 数值重做（2026-12）。
     上一版的问题：升级收益用 need0/300 的基准，太肥，第一颗星球 6.7 分钟就刷满
     8 个身份，十颗走完只要一两个小时；同时身份之间 ×4.8~×13.8，几秒就从「万」
     跳到「京」，观感直接崩。

     这一版把四件事拆开、一个参数管一件事：
       need0  本星球第一个身份的门槛，只决定「数字看起来多大」
       ratio  身份之间的倍数（2.0~2.6，原来 4.8~13.8）→ 单颗内不再爆炸
       slow   整颗星球的整体门槛系数（第一颗 3.2，第 13 颗 26.0）
              → 越往后越需要认真发育
       end    后 4 个身份的额外加码（6~18，原来 5~13 万）→ 收尾不失控
       G      收益基准 gain = need0 / G（14618~11046）
              gain 越小，同样门槛要攒越久 → 这是「节奏」唯一的旋钮

     实测（5 次/秒点击、贪心购买升级）：
       第 1 颗 45 分钟，第 13 颗 129 分钟，全线约 19 小时；
       dust8 跨度 6.1e5 倍（原来 1e12 量级），cps 跨度 2.2e5 倍。
     真实玩家还有声望/宠物/星章/机制门槛，实际会更长。

     v2.3（2026-12）：玩家反馈「第一颗挺长，后面反而越玩越快」。
     原因是后几颗星的收入乘区（宠物 / 股票 / 天赋 / 星章 / 卫星）会跨星球累积，
     收益涨得比身份门槛快。所以从第 2 颗起给 slow 叠一个 2.0→4.2 倍的慢化系数
     （时长大约 ×2 ~ ×4.2，第一颗完全不动，新玩家开局手感不变）：
       地球 ×2.0  土星 ×2.2  太阳 ×2.4  中子星 ×2.6  黑洞 ×2.8  曜金 ×3.0
       终焉 ×3.2  星云 ×3.4  永恒 ×3.6  熔核 ×3.8  晶体 ×4.0  幽灵 ×4.2
     只抬高身份/声望/资产这一条线，升级成本与收入不动，所以不会卡开局。 */
  const WORLD_META = [
    { name: '月亮', c1: '#eef0dc', c2: '#7d7563', emoji: '🌕', need0: 1000000, ratio: 2.0, slow: 3.2, end: 6, G: 390528 },
    { name: '地球', c1: '#8fd6ff', c2: '#12538f', emoji: '🌍', need0: 2200000, ratio: 2.05, slow: 6.9, end: 7, G: 382924 },
    { name: '土星', c1: '#ffe9b8', c2: '#a76b26', emoji: '🪐', need0: 4840000, ratio: 2.1, slow: 8.1, end: 8, G: 370909 },
    { name: '太阳', c1: '#fff7c4', c2: '#ff7a17', emoji: '☀️', need0: 10650000, ratio: 2.15, slow: 9.5, end: 9, G: 358258 },
    { name: '中子星', c1: '#e2fbff', c2: '#2f7fbf', emoji: '💫', need0: 23430000, ratio: 2.2, slow: 10.9, end: 10, G: 346452 },
    { name: '黑洞', c1: '#8b7cf0', c2: '#090611', emoji: '🕳️', need0: 51540000, ratio: 2.25, slow: 12.5, end: 11, G: 337164 },
    { name: '曜金星球', c1: '#ffe79a', c2: '#a97612', emoji: '💰', need0: 113380000, ratio: 2.3, slow: 14.1, end: 12, G: 327489 },
    { name: '终焉星球', c1: '#a8f0e2', c2: '#123f45', emoji: '♾️', need0: 249440000, ratio: 2.35, slow: 15.8, end: 13, G: 318248 },
    { name: '星云星球', c1: '#f3c6ff', c2: '#6a2f9c', emoji: '🌫️', need0: 548760000, ratio: 2.4, slow: 17.7, end: 14, G: 308351 },
    { name: '永恒星球', c1: '#b3ecff', c2: '#1f6a99', emoji: '💫', need0: 1207270000, ratio: 2.45, slow: 19.6, end: 15, G: 299648 },
    { name: '熔核星', c1: '#ffd6a6', c2: '#b52d06', emoji: '🔥', need0: 2655990000, ratio: 2.5, slow: 21.7, end: 16, G: 303057, mech: 'melt' },
    { name: '晶体星', c1: '#e6ccff', c2: '#5b2fbf', emoji: '💎', need0: 5843180000, ratio: 2.55, slow: 23.8, end: 17, G: 434760, mech: 'crystal' },
    { name: '幽灵星', c1: '#d8ffe9', c2: '#2d6656', emoji: '👻', need0: 12855000000, ratio: 2.6, slow: 26.0, end: 18, G: 209533, mech: 'void' }
  ];
  // 第二宇宙整体后移 3 位（原来从第 11 颗起），入口仍然关闭
  const UNI2_FIRST = 13;
  const MAIN_LAST = 12;  // 第一宇宙主线最后一颗：幽灵星
  const isUni2 = wi => wi >= UNI2_FIRST;

  /* ===================== 第二宇宙：两颗星洞 =====================
     轮回之后才会开启。它们不是「换色的星球」，而是两个能吃下整个宇宙的星洞：
       噬星深渊  毕业要求累计星尘 1000 京
       双生虫洞  毕业要求累计星尘 10 万京（= 1e21）
     星洞的进度不再靠「身份门槛」一条线硬熬，而是在原来的点击/升级之上，
     多了一套「引力共振 + 奇点爆发」的主动玩法（见 20. 星洞核心）：
       点亮的引力节点 → 命中给质量、攒能量、叠共振
       能量满 → 奇点爆发，15 秒内全产出 ×6
       双生虫洞额外有「同步率」：交替命中左右节点才能维持 ×2 产出
     =============================================================== */
  const HOLE_FIRST = 13;
  const HOLE_LAST = 14;
  const isHole = wi => wi >= HOLE_FIRST;
  const HOLE_META = [
    {
      name: '噬星深渊',
      emoji: '🕳️',
      c1: '#ffb45a',
      c2: '#130420',
      target: 1e19, // 1000 京
      gainDiv: 140000,
      desc: '吸积盘永不停转，落进去的光再也出不来。'
    },
    {
      name: '双生虫洞',
      emoji: '🌀',
      c1: '#8ff2ff',
      c2: '#0a0420',
      target: 1e21, // 10 万京
      gainDiv: 160000,
      desc: '两个视界彼此吞噬，只有保持同步才能撕开出口。'
    }
  ];
  // 身份门槛占毕业目标的比例：9 个身份从 0.18% 一路涨到 100%
  const HOLE_PCT = [0.00182, 0.004, 0.0088, 0.01936, 0.04259, 0.0937, 0.20614, 0.45351, 1];

  /* 金曜星是 VIP 的「卫星」，不是第 11 颗星球：
     它不占星球序号、不改主线进度，只给整个星系一层 ×GOLD_SAT_RATE 的收益，
     再挂一座用金曜星星章升级的祭坛（见 goldProdMul / goldExpMul）。
     倍率收敛：原来 ×10 一颗卫星就顶十颗星球，改成 ×2。 */
  const GOLD_SAT_RATE = 1.3;
  const GOLD_KEY = 'gold'; // 金曜星星章在 badgeStock 里的独立槽位

  // 第 i 个身份要的累计星尘：need0 × ratio^i
  const DUST_NEED = (i, meta) => Math.round(meta.need0 * Math.pow(meta.ratio, i));

  // 每颗星球自己的整体门槛系数（world.slow），不再用一张全局表
  const RANK_SLOW = WORLD_META.map(m => m.slow);

  /* ---- 第 11–13 颗星球：熔核 / 晶体 / 幽灵（v2.2 新增） ----
     三颗都带一条只属于自己星球的机制，见 MECh 段：
       熔核星  熔核过载：热量条，越热产出越高，满格过热停机
       晶体星  晶簇结晶：自动凝出晶簇，攒着是永久加成，炸掉是限时爆发
       幽灵星  暗面契约：一半产出沉进暗面，主动提取才拿得到，提完短暂虚弱 */
  RANK_SETS[10] = [
    { name: '火星尘', icon: '🔥' },
    { name: '点火工', icon: '🕯️' },
    { name: '熔岩骑士', icon: '⚔️' },
    { name: '热核工程师', icon: '🛠️' },
    { name: '熔炉大亨', icon: '🏭' },
    { name: '地心领主', icon: '🌋' },
    { name: '熔核贵族', icon: '👑' },
    { name: '炽白星神', icon: '⚪' },
    { name: '熔核之主', icon: '☄️' }
  ];
  RANK_SETS[11] = [
    { name: '晶屑', icon: '✨' },
    { name: '切割匠', icon: '🔪' },
    { name: '棱面学徒', icon: '🔷' },
    { name: '晶格工程师', icon: '📐' },
    { name: '晶簇商人', icon: '🛒' },
    { name: '晶体领主', icon: '💠' },
    { name: '棱镜公爵', icon: '🎭' },
    { name: '晶核圣者', icon: '🔮' },
    { name: '晶体之主', icon: '💎' }
  ];
  RANK_SETS[12] = [
    { name: '幽影', icon: '🌫️' },
    { name: '低语者', icon: '🤫' },
    { name: '暗面行者', icon: '🚶' },
    { name: '魂火骑士', icon: '🔥' },
    { name: '冥河摆渡', icon: '⛵' },
    { name: '幽都领主', icon: '🏯' },
    { name: '暗面公爵', icon: '👑' },
    { name: '无光圣者', icon: '🕯️' },
    { name: '幽灵之主', icon: '👻' }
  ];
  UP_NAMES[10] = ['燧石指尖', '岩浆无人机', '余烬护符', '熔核反应堆', '热浪透镜', '熔火共鸣', '喷发引擎', '热核矩阵', '白炽熔炉', '熔核奇点'];
  UP_NAMES[11] = ['晶簇指尖', '晶尘无人机', '折射护符', '晶核反应堆', '棱镜透镜', '晶格共鸣', '晶簇引擎', '晶体矩阵', '结晶熔炉', '晶核奇点'];
  UP_NAMES[12] = ['幽影指尖', '魂火无人机', '骨铃护符', '冥河反应堆', '暗镜透镜', '魂语共鸣', '幽影引擎', '暗面矩阵', '冥火熔炉', '虚无奇点'];
  ASSET_SETS[10] = [
    { name: '火把', icon: '🕯️', rep: 10 }, { name: '熔岩滑板', icon: '🛹', rep: 30 },
    { name: '熔岩小屋', icon: '🏚️', rep: 60 }, { name: '熔火跑车', icon: '🏎️', rep: 120 },
    { name: '熔岩别墅', icon: '🏡', rep: 400 }, { name: '熔核要塞', icon: '🏰', rep: 1500 },
    { name: '不灭熔炉', icon: '🌋', rep: 4000 }
  ];
  ASSET_SETS[11] = [
    { name: '晶石', icon: '💠', rep: 10 }, { name: '晶簇滑板', icon: '🛹', rep: 30 },
    { name: '水晶小屋', icon: '🏠', rep: 60 }, { name: '棱镜跑车', icon: '🚘', rep: 120 },
    { name: '晶宫', icon: '🏰', rep: 400 }, { name: '晶核要塞', icon: '🔮', rep: 1500 },
    { name: '晶城方舟', icon: '🛸', rep: 4000 }
  ];
  ASSET_SETS[12] = [
    { name: '纸灯笼', icon: '🏮', rep: 10 }, { name: '幽影小船', icon: '🛶', rep: 30 },
    { name: '暗面小屋', icon: '🏚️', rep: 60 }, { name: '魂火马车', icon: '🐎', rep: 120 },
    { name: '冥河别墅', icon: '🏡', rep: 400 }, { name: '无光城堡', icon: '🏯', rep: 1500 },
    { name: '幽都方舟', icon: '⛵', rep: 4000 }
  ];
  RESO_SETS[10] = [0, 1, 2, 3, 4, 5, 5, 6, 7];
  RESO_SETS[11] = [0, 1, 2, 3, 4, 5, 6, 6, 7];
  RESO_SETS[12] = [0, 1, 2, 3, 4, 5, 6, 7, 7];
  BADGE_NEED[10] = [0, 0, 0, 0, 0, 10, 15, 21, 28];
  BADGE_NEED[11] = [0, 0, 0, 0, 0, 11, 16, 22, 30];
  BADGE_NEED[12] = [0, 0, 0, 0, 0, 12, 17, 24, 32];
  PET_NEED[10] = [0, 0, 0, 0, 0, 4000, 9500, 20000, 40000];
  PET_NEED[11] = [0, 0, 0, 0, 0, 4500, 10500, 22000, 44000];
  PET_NEED[12] = [0, 0, 0, 0, 0, 5000, 11500, 24000, 48000];

  /* 第二宇宙六颗星各有一套身份/升级/资产名字：
     和第一宇宙一样，每颗星落地就能看出「这次是个什么地方」，
     但功能位一一对应（第 2/3/4 项永远是三级转化器），玩法不变。 */
  const UNI2_RANK_SETS = [
    // 引力星
    [
      { name: '观测者', icon: '🔭' }, { name: '轨道测绘员', icon: '📐' },
      { name: '引力工程师', icon: '🧲' }, { name: '吸积管理者', icon: '🌀' },
      { name: '奇点巡视员', icon: '🕳️' }, { name: '视界守门人', icon: '🚪' },
      { name: '时空弯曲官', icon: '🪢' }, { name: '引力领主', icon: '👑' },
      { name: '引力之主', icon: '♾️' }
    ],
    // 熵增星
    [
      { name: '测温者', icon: '🌡️' }, { name: '废热回收员', icon: '♻️' },
      { name: '熵流调度', icon: '🔀' }, { name: '热寂清道夫', icon: '🧹' },
      { name: '耗散工程师', icon: '⚙️' }, { name: '烈焰管事', icon: '🔥' },
      { name: '熵皇', icon: '👑' }, { name: '熵之领主', icon: '💀' },
      { name: '熵增之主', icon: '♾️' }
    ],
    // 潮汐星
    [
      { name: '观潮人', icon: '👀' }, { name: '浪谱记录员', icon: '📖' },
      { name: '潮汐引航员', icon: '⛵' }, { name: '波峰管理者', icon: '🌊' },
      { name: '深海舰长', icon: '🚢' }, { name: '潮汐总督', icon: '🔱' },
      { name: '月相议员', icon: '🌗' }, { name: '潮汐领主', icon: '👑' },
      { name: '潮汐之主', icon: '♾️' }
    ],
    // 镜像星
    [
      { name: '照镜人', icon: '🪞' }, { name: '光影测绘', icon: '📐' },
      { name: '折射技师', icon: '🔬' }, { name: '棱镜设计师', icon: '🔺' },
      { name: '对称审计官', icon: '⚖️' }, { name: '镜像执政官', icon: '🏛️' },
      { name: '反射议员', icon: '💠' }, { name: '镜像领主', icon: '👑' },
      { name: '镜像之主', icon: '♾️' }
    ],
    // 逆熵星
    [
      { name: '拾晶人', icon: '💎' }, { name: '结晶培育师', icon: '🌱' },
      { name: '低温工程师', icon: '❄️' }, { name: '秩序编织者', icon: '🧶' },
      { name: '晶格总督', icon: '🔷' }, { name: '零度守望', icon: '🧊' },
      { name: '熵减议员', icon: '📉' }, { name: '逆熵领主', icon: '👑' },
      { name: '逆熵之主', icon: '♾️' }
    ],
    // 殖民星
    [
      { name: '拓荒者', icon: '⛏️' }, { name: '基建队长', icon: '🏗️' },
      { name: '轨道工程主管', icon: '🛠️' }, { name: '殖民总督', icon: '📜' },
      { name: '星环执政官', icon: '🛰️' }, { name: '戴森总管', icon: '☀️' },
      { name: '星系议员', icon: '🏛️' }, { name: '殖民领主', icon: '👑' },
      { name: '殖民之主', icon: '♾️' }
    ]
  ];

  // 10 项升级位对应：点击 / 星尘产出 / 凝聚 / 湮灭 / 奇点炉 / 溢流 / 暗物质仓 / 反物质仓 / 全链 / 奇点
  const UNI2_UP_SETS = [
    ['引力指尖', '轨道无人机', '引力凝聚器', '潮汐撕裂环', '事件视界炉', '逃逸阀', '吸积仓', '视界仓', '时空透镜', '引力奇点'],
    ['燃指', '热流无人机', '废热凝聚器', '耗散环', '灰烬炉', '泄压阀', '余热仓', '灰烬仓', '熵流回路', '熵增奇点'],
    ['潮指', '浪涌无人机', '潮汐凝聚器', '回流环', '深渊炉', '溢流闸', '浪仓', '深仓', '月潮回路', '潮汐奇点'],
    ['镜像指', '折射无人机', '镜像凝聚器', '对映环', '棱镜炉', '对称阀', '影像仓', '倒影仓', '双生回路', '镜像奇点'],
    ['霜指', '寒流无人机', '结晶凝聚器', '凝华环', '晶核炉', '缓释阀', '晶仓', '霜仓', '秩序回路', '逆熵奇点'],
    ['星港指', '货运无人机', '殖民凝聚器', '轨道环', '戴森炉', '调度阀', '货舱', '星港仓', '殖民回路', '殖民奇点']
  ];

  const UNI2_ASSET_SETS = [
    [
      { name: '轨道舱', icon: '🛸', rep: 10 }, { name: '引力滑翔机', icon: '🛩️', rep: 30 },
      { name: '吸积公寓', icon: '🏢', rep: 60 }, { name: '奇点游艇', icon: '⛵', rep: 120 },
      { name: '视界别墅', icon: '🏡', rep: 400 }, { name: '引力要塞', icon: '🏰', rep: 1500 },
      { name: '黑洞方舟', icon: '🌌', rep: 4000 }
    ],
    [
      { name: '热气球', icon: '🎈', rep: 10 }, { name: '燃焰机车', icon: '🏍️', rep: 30 },
      { name: '余热小屋', icon: '🏚️', rep: 60 }, { name: '烈焰游轮', icon: '🚢', rep: 120 },
      { name: '灰烬庄园', icon: '🏡', rep: 400 }, { name: '熔炉城堡', icon: '🔥', rep: 1500 },
      { name: '烈焰方舟', icon: '🌋', rep: 4000 }
    ],
    [
      { name: '纸船', icon: '⛵', rep: 10 }, { name: '浪板', icon: '🏄', rep: 30 },
      { name: '海崖居', icon: '🏖️', rep: 60 }, { name: '潮汐游轮', icon: '🚢', rep: 120 },
      { name: '深海别墅', icon: '🐚', rep: 400 }, { name: '月潮城堡', icon: '🏰', rep: 1500 },
      { name: '海洋方舟', icon: '🌊', rep: 4000 }
    ],
    [
      { name: '镜厅', icon: '🪞', rep: 10 }, { name: '倒影车', icon: '🚗', rep: 30 },
      { name: '对称公寓', icon: '🏢', rep: 60 }, { name: '棱镜游轮', icon: '🚢', rep: 120 },
      { name: '镜像庄园', icon: '🏡', rep: 400 }, { name: '双生城堡', icon: '🏰', rep: 1500 },
      { name: '反射方舟', icon: '💠', rep: 4000 }
    ],
    [
      { name: '冰屋', icon: '🧊', rep: 10 }, { name: '雪橇', icon: '🛷', rep: 30 },
      { name: '霜居', icon: '🏠', rep: 60 }, { name: '冰晶游轮', icon: '🚢', rep: 120 },
      { name: '极光别墅', icon: '🌌', rep: 400 }, { name: '永冻城堡', icon: '🏰', rep: 1500 },
      { name: '冰封方舟', icon: '❄️', rep: 4000 }
    ],
    [
      { name: '殖民舱', icon: '🛸', rep: 10 }, { name: '货运船', icon: '🚀', rep: 30 },
      { name: '轨道公寓', icon: '🏢', rep: 60 }, { name: '星际邮轮', icon: '🛳️', rep: 120 },
      { name: '星环别墅', icon: '💫', rep: 400 }, { name: '戴森城堡', icon: '☀️', rep: 1500 },
      { name: '殖民方舟', icon: '🌌', rep: 4000 }
    ]
  ];
  const UNI2_RESO = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const UNI2_BADGE = [0, 0, 0, 0, 0, 8, 12, 17, 23];
  const UNI2_PET = [0, 0, 0, 0, 0, 3000, 7000, 15000, 30000];

  /* ---- 第二宇宙的身份门槛：不看累计星尘，看「每秒等效星尘吞吐」 ----
     吞吐 = 奇点×10^9 + 反物质×10^6 + 暗物质×10^3，三级一起折算。
     每颗星起点 ×10，身份之间 ×4~5，第 6 颗末级落在「几千京/秒」这个量级。 */
  const UNI2_POW0 = [6e12, 6e14, 6e16, 6e18, 6e20, 6e22];
  // 身份之间的涨幅逐级放缓：前几个身份很快，最后一级才需要认真配平。
  const UNI2_POW_MUL = [1, 1.4, 2, 2.8, 3.9, 5.4, 7, 9.5, 12];
  const powNeed = (i, wi2) => Math.round(UNI2_POW0[wi2] * UNI2_POW_MUL[i]);

  /* ---- 第二宇宙的 10 个升级槽：语义整体换掉，槽位数和商店 UI 都不变 ----
     0 点击、1 星尘产出、2~4 三级转化、5~7 三座仓库、8 全链效率、9 大头产出。
     转化链是 1000 : 1 : 1 : 2，所以每过一级数字就往上翻三个数量级。 */
  const LOOM_UP_TIERS = [
    {
      name: '宇宙指尖', kind: 'click', amount: 1, base: 0.03, growth: 1.16, max: 600,
      desc: () => '每次点击 +1 星尘（再乘本星球系数）'
    },
    {
      name: '曲率无人机', kind: 'cps', amount: 1, base: 0.15, growth: 1.12, max: 2500,
      desc: () => '每秒 +1 星尘 · 每升 1 级多 1 架采集无人机（最多 8 架亮相）'
    },
    {
      name: '凝聚器', kind: 'conv', amount: 0, base: 6, growth: 1.12, max: 800,
      desc: () => '把自动产出的 80% 压成暗物质（1000 星尘 → 1）；每级 +1 单位/秒，喂不饱就空转'
    },
    {
      name: '湮灭环', kind: 'conv', amount: 0, base: 3, growth: 1.12, max: 800,
      desc: () => '暗物质 → 反物质（1 : 1）；每级 +1 单位/秒，跟不上凝聚器就把仓堆满'
    },
    {
      name: '奇点炉', kind: 'conv', amount: 0, base: 45, growth: 1.14, max: 400,
      desc: () => '反物质 → 奇点（2 : 1）；每级 +0.5 奇点/秒，全链最慢的一环'
    },
    {
      name: '溢流阀', kind: 'eat', amount: 0, base: 12, growth: 1.19, max: 400,
      desc: () => '每级 +0.2% 可转化比例（80% 起，最多 98%）；想更快就把产出往链里推'
    },
    {
      name: '暗物质仓', kind: 'cap', amount: 0, base: 160, growth: 1.2, max: 400,
      desc: () => '提高暗物质仓储；仓满了凝聚器立刻停摆'
    },
    {
      name: '反物质仓', kind: 'cap', amount: 0, base: 600, growth: 1.21, max: 400,
      desc: () => '提高反物质仓储；仓满了湮灭环立刻停摆'
    },
    {
      name: '全链效率', kind: 'mult', amount: 0.08, base: 2200, growth: 1.42, max: 120,
      desc: () => '全部产出 +8%（每级），转化速度也 +12%，配平之后再加它'
    },
    {
      name: '第二宇宙奇点', kind: 'cpsMul', amount: 0.04, base: 2000, growth: 1.13, max: 300,
      desc: () => '星尘产出 ×1.04（每级，乘算），越往上翻得越猛'
    }
  ];

  const ranksOf = wi => (isUni2(wi) ? UNI2_RANK_SETS[wi - UNI2_FIRST] : RANK_SETS[wi]);
  const upsOf = wi => (isUni2(wi) ? UNI2_UP_SETS[wi - UNI2_FIRST] : UP_NAMES[wi]);
  const assetsOf = wi => (isUni2(wi) ? UNI2_ASSET_SETS[wi - UNI2_FIRST] : ASSET_SETS[wi]);
  const resoOf = wi => (isUni2(wi) ? UNI2_RESO : RESO_SETS[wi]);
  const badgeNeedOf = wi => (isUni2(wi) ? UNI2_BADGE : BADGE_NEED[wi]);
  const petNeedOf = wi => (isUni2(wi) ? UNI2_PET : PET_NEED[wi]);
  const slowOf = wi => (WORLD_META[wi] || WORLD_META[WORLD_META.length - 1]).slow;

  /* 后期身份加码：前 5 个身份（i ≤ 4）门槛完全不动，第 6 个起按 (i-4)/4 的
     1.8 次方向上抬，一直到第 9 个身份。
     END_SCALE = 5 × 2.8^wi：第 1 颗末级只放大 5 倍，第 10 颗放大到 5.3 万倍，
     所以终焉星球的最后一个身份落在几十「京」这个量级，而前期手感不受影响。
     资产价格、股市门槛、跃迁门槛都不吃这个系数，声望另用 rankRepBoost 压住。 */
  // 第二宇宙从第 11 颗起不沿用 2.8^wi（会翻到上亿倍），改用 1.7 的温和斜率
  const rankEndScale = wi =>
    wi >= UNI2_FIRST
      ? 5 * Math.pow(2.8, UNI2_FIRST - 1) * Math.pow(1.7, wi - (UNI2_FIRST - 1))
      : (WORLD_META[wi] || WORLD_META[0]).end;
  const rankBoost = (i, wi) => {
    const t = Math.max(0, Math.min(1, (i - 4) / 4));
    return 1 + (rankEndScale(wi) - 1) * Math.pow(t, 1.8);
  };
  // 声望只能靠买资产凑（上限约为基础 rep8 的 4.7 倍），所以声望门槛单独压到 4 倍以内，
  // 否则后期会变成「星尘够了、声望永远买不满」的死锁。
  const rankRepBoost = b => Math.min(4.0, Math.pow(b, 0.35));

  /* 玩法按星球逐步开放：一开始只有点击、升级、资产、身份，
     越往后才出现共振、小游戏、股市、宠物、挂机。 */
  // 玩法按星球依次开放：宠物从开局就带着（每颗星球都有自己的伙伴），
  // 其余玩法依次在第 2/3/4 颗解锁，第 6 颗解锁挂机后全部开放。
  const FEAT_MIN = { reso: 1, mini: 2, stock: 3, pets: 0, idle: 5 };
  // 升级/资产也从少到多：第 1 颗只有 4 项升级、3 项资产，越往后越多
  const openUpgrades = () => Math.min(10, 4 + state.world);
  const openAssets = () => 7;
  const FEAT_NAMES = {
    reso: '星核共振',
    mini: '小游戏',
    stock: '股市',
    pets: '宠物',
    idle: '挂机'
  };
  const unlocked = id => state.world >= (FEAT_MIN[id] || 0);

  function upDesc(t, gain) {
    if (t.kind === 'click') return '每次点击 +' + t.amount + '（再乘本星球系数）';
    if (t.kind === 'cps') return '每秒 +' + t.amount + ' 星尘（再乘本星球倍率）';
    if (t.kind === 'crit') return '暴击率 +' + Math.round(t.amount * 100) + '%（×3 收益）';
    return '全部产出 +' + Math.round(t.amount * 100) + '%';
  }

  // 成就模板：每颗星球一套，尽量覆盖各个玩法
  function makeAchs(wi, gain) {
    const base = [
      {
        id: 'start',
        name: '落脚',
        desc: wi === 0 ? '第一次点星球' : '跃迁到' + WORLD_META[wi].name,
        reward: 50 * Math.pow(10, wi),
        ok: () => state.world > wi || state.wclicks > 0
      }
    ];
    base.push(
      {
        id: 'chain',
        name: '手感渐热',
        desc: '达成 ' + 25 * (wi + 1) + ' 连击',
        reward: 120 * Math.pow(10, wi),
        ok: () => state.comboBest >= 25 * (wi + 1)
      },
      {
        id: 'reso',
        name: '共振入门',
        desc: '把星核共振推到 ' + (3 + wi) + ' 层',
        reward: 300 * Math.pow(10, wi),
        ok: () => state.reso >= 3 + wi || state.resoBest >= 3 + wi
      },
      {
        id: 'mini',
        name: '会玩小游戏',
        desc: '小游戏累计胜利 3 次',
        reward: 500 * Math.pow(10, wi),
        ok: () => state.mini.wins >= 3
      },
      {
        id: 'stock',
        name: '第一桶金',
        desc: '股票持仓市值达到 ' + fmt(1e5 * gain) + ' 星尘',
        reward: 800 * Math.pow(10, wi),
        ok: () => capitalTop() >= 1e5 * gain
      },
      {
        id: 'pets',
        name: '宠物出勤',
        desc: '让宠物完成 3 次探索',
        reward: 1200 * Math.pow(10, wi),
        ok: () => wi >= FEAT_MIN.pets && state.pets.done >= 3
      },
      {
        id: 'petlv',
        name: '养得不错',
        desc: '任意一只宠物到 Lv.5',
        reward: 900 * Math.pow(10, wi),
        ok: () =>
          wi >= FEAT_MIN.pets &&
          Object.keys(state.pets.owned).some(k => state.pets.owned[k].lv >= 5)
      },
      {
        id: 'skins',
        name: '换个毛色',
        desc: '收藏本星球任意 1 款皮肤',
        reward: 1500 * Math.pow(10, wi),
        ok: () => wi >= FEAT_MIN.pets && Object.keys(state.pets.skins || {}).length > 0
      },
      {
        id: 'done',
        name: '星球毕业',
        desc: '拿满本星球全部身份',
        reward: 5000 * Math.pow(10, wi),
        ok: () => state.worldDone
      }
    );
    return base;
  }

  function buildWorld(meta, wi) {
    const srcWi = wi;
    const m = WORLD_META[srcWi] || meta;
    const need0 = m.need0;
    // 收益基准：need0 / G。G 越大节奏越慢，这是整套数值唯一的节奏旋钮
    const gain = need0 / (m.G || 300);
    const lawPrice = m.law === 'mirror' ? 1.6 : 1;
    // 门槛只在对应玩法解锁之后才生效，否则会卡死在没开放的系统上
    const hasReso = wi >= FEAT_MIN.reso;
    const hasMini = wi >= FEAT_MIN.mini;
    const hasStock = wi >= FEAT_MIN.stock;
    const hasPets = wi >= FEAT_MIN.pets;
    const slow = slowOf(srcWi);
    // 本星球最后一个身份的星尘/声望门槛，资产的价格与声望都按这个尺度换算
    const dust8 = Math.round(DUST_NEED(8, m) * slow);
    const rep8 = Math.round(repNeed(8, m) * slow);
    const ranks = ranksOf(wi).map((r, i) => {
      const b = rankBoost(i, srcWi);
      return {
        name: r.name,
        icon: r.icon,
        dust: Math.round(DUST_NEED(i, m) * slow * b),
        rep: Math.round(repNeed(i, m) * slow * rankRepBoost(b)),
        cap: hasStock && i >= 5 ? Math.round(DUST_NEED(i, m) * 0.02 * slow) : 0,
        pet: hasPets ? petNeedOf(srcWi)[i] : 0,
        badge: hasMini ? badgeNeedOf(srcWi)[i] : 0,
        // 第二宇宙专用：这一级要的每秒吞吐（等效星尘/秒）
        pow: isUni2(wi) ? powNeed(i, wi - UNI2_FIRST) : 0
      };
    });
    // 第二宇宙换成宇宙织机的十项（三级转化 + 三座仓库），第一宇宙原样不动
    const upgrades = isUni2(wi)
      ? LOOM_UP_TIERS.map((t, k) => ({
          id: 'u' + k,
          name: (upsOf(wi) || [])[k] || t.name,
          desc: t.desc(),
          base: Math.round(t.base * need0 * lawPrice),
          growth: t.growth,
          max: t.max,
          kind: t.kind,
          amount: t.amount || 0
        }))
      : UP_TIERS.map((t, k) => ({
          id: 'u' + k,
          name: upsOf(wi)[k],
          desc:
            k === 1
              ? '每秒 +' + t.amount + ' 星尘 · 每升 1 级多 1 架采集无人机（最多 8 架亮相）'
              : upDesc(t, gain),
          base: Math.round(t.base * need0 * lawPrice),
          growth: t.growth,
          max: t.max,
          kind: t.kind,
          amount: t.amount
        }));
    // 第二宇宙的资产按「本星球规模」定价：第 7 件约 1 万倍 need0，
    // 和玩家在这一颗上能涨到的星尘量级对得上；第一宇宙仍按身份末级折算。
    const assets = assetsOf(wi).map((a, k) => ({
      id: 'a' + k,
      name: a.name,
      icon: a.icon,
      base: Math.max(
        1,
        Math.round(
          (isUni2(wi) ? need0 * 0.5 * Math.pow(8, k) : dust8 * ASSET_COST_SHARE[k]) * lawPrice
        )
      ),
      growth: 1,
      max: ASSET_MAX,
      rep: Math.max(
        1,
        Math.round(isUni2(wi) ? rep8 * 0.0002 * (k + 1) : rep8 * ASSET_REP_SHARE[k])
      )
    }));
    return {
      name: meta.name,
      emoji: meta.emoji,
      law: meta.law || '',
      uni2: !!meta.law,
      gain: gain,
      need0: need0,
      gate: Math.round(DUST_NEED(8, m) * 0.25),
      resoNeed: hasReso ? resoOf(srcWi) : resoOf(srcWi).map(() => 0),
      ranks: ranks,
      upgrades: upgrades,
      assets: assets,
      achs: makeAchs(wi, gain)
    };
  }

  /* ---- 第二宇宙：两颗星洞的身份 / 升级 / 奇观名字 ---- */
  const HOLE_RANK_SETS = [
    [
      { name: '坠落者', icon: '🌑' }, { name: '吸积员', icon: '🌀' },
      { name: '视界测绘师', icon: '📐' }, { name: '光子环匠', icon: '⭕' },
      { name: '潮汐撕裂者', icon: '🌊' }, { name: '深渊领主', icon: '🔱' },
      { name: '引力暴君', icon: '🪐' }, { name: '无光圣者', icon: '🕯️' },
      { name: '噬星之主', icon: '♾️' }
    ],
    [
      { name: '投递员', icon: '📮' }, { name: '隧道工', icon: '⛏️' },
      { name: '双生观测者', icon: '👀' }, { name: '虫洞领航员', icon: '🧭' },
      { name: '时空缝合师', icon: '🧵' }, { name: '对撞官', icon: '⚛️' },
      { name: '双环执政官', icon: '🏛️' }, { name: '维度领主', icon: '👑' },
      { name: '双生之主', icon: '♾️' }
    ]
  ];
  // 与 UP_TIERS 的 kind 顺序一一对应：点击 / 产出 / 暴击 / 产出 / 产出 / 全产 / 产出 / 全产 / 产出 / 产出
  const HOLE_UP_NAMES = [
    ['深渊指尖', '引力无人机', '潮汐暴击', '吸积阵列', '光子环', '深渊透镜', '吞噬引擎', '奇点矩阵', '事件视界', '噬星奇点'],
    ['虫洞指尖', '隧道无人机', '对撞暴击', '双生阵列', '时空缝合', '虫洞透镜', '维度引擎', '双环矩阵', '奇点对撞', '双生奇点']
  ];
  const HOLE_ASSET_SETS = [
    [
      { name: '吸积滑板', icon: '🛹' }, { name: '光子跑车', icon: '🏎️' },
      { name: '视界公寓', icon: '🏢' }, { name: '深渊游艇', icon: '⛵' },
      { name: '潮汐别墅', icon: '🏡' }, { name: '无光要塞', icon: '🏰' },
      { name: '噬星方舟', icon: '🌌' }
    ],
    [
      { name: '虫洞滑板', icon: '🛹' }, { name: '双生跑车', icon: '🚘' },
      { name: '隧道公寓', icon: '🏢' }, { name: '维度游轮', icon: '🚢' },
      { name: '对撞庄园', icon: '🏡' }, { name: '双环城堡', icon: '🏰' },
      { name: '双生方舟', icon: '🌀' }
    ]
  ];

  function makeHoleAchs(wi, gain, target) {
    const base = 5 * Math.pow(10, wi);
    return [
      { id: 'start', name: '坠入', desc: '第一次点星洞', reward: 50 * base, ok: () => state.wclicks > 0 },
      { id: 'chain', name: '共振入坑', desc: '达成 30 连击', reward: 120 * base, ok: () => state.comboBest >= 30 },
      { id: 'hit', name: '引力猎手', desc: '命中引力节点 50 次', reward: 200 * base, ok: () => num(state.hole && state.hole.hits) >= 50 },
      { id: 'burst', name: '奇点引爆', desc: '释放 5 次奇点爆发', reward: 300 * base, ok: () => num(state.hole && state.hole.bursts) >= 5 },
      { id: 'half', name: '吞下一半', desc: '累计吞噬达到 ' + fmt(target * 0.5), reward: 800 * base, ok: () => holeTotalOf(wi) >= target * 0.5 },
      { id: 'done', name: '星洞毕业', desc: '拿满本星洞全部身份', reward: 5000 * base, ok: () => state.worldDone }
    ];
  }

  // 星洞：身份只看累计质量（星尘），9 个身份一路推到毕业目标
  function buildHole(meta, wi) {
    const h = wi - HOLE_FIRST;
    const target = meta.target;
    const need0 = Math.round(target * HOLE_PCT[0]);
    const gain = need0 / meta.gainDiv;
    const ranks = HOLE_RANK_SETS[h].map((r, i) => ({
      name: r.name,
      icon: r.icon,
      dust: Math.round(target * HOLE_PCT[i]),
      rep: 0,
      cap: 0,
      pet: 0,
      badge: 0,
      pow: 0
    }));
    const upgrades = UP_TIERS.map((t, k) => ({
      id: 'u' + k,
      name: HOLE_UP_NAMES[h][k],
      desc: k === 1 ? '每秒 +' + t.amount + ' 质量 · 每级多 1 架引力无人机' : upDesc(t, gain),
      base: Math.round(t.base * need0),
      growth: t.growth,
      max: t.max,
      kind: t.kind,
      amount: t.amount
    }));
    const assets = HOLE_ASSET_SETS[h].map((a, k) => ({
      id: 'a' + k,
      name: a.name,
      icon: a.icon,
      base: Math.max(1, Math.round(target * ASSET_COST_SHARE[k])),
      growth: 1,
      max: ASSET_MAX,
      rep: 10 * (k + 1)
    }));
    return {
      name: meta.name,
      emoji: meta.emoji,
      law: '',
      uni2: true,
      hole: true,
      gain: gain,
      need0: need0,
      target: target,
      desc: meta.desc,
      gate: 0,
      resoNeed: new Array(9).fill(0),
      ranks: ranks,
      upgrades: upgrades,
      assets: assets,
      achs: makeHoleAchs(wi, gain, target)
    };
  }

  let WORLDS = WORLD_META.map(buildWorld).concat(
    HOLE_META.map((m, k) => buildHole(m, k + HOLE_FIRST))
  );

  // 全局成就：跨星球只解锁一次
  const GLOBAL_ACHS = [
    {
      id: 'g_world2',
      name: '第二颗星球',
      desc: '跃迁到第二颗星球',
      reward: 50000,
      ok: () => state.world >= 1
    },
    {
      id: 'g_rain',
      name: '雨中漫步',
      desc: '在雨天打开游戏',
      reward: 300,
      ok: () => /rain|drizzle|thunder|shower/.test(wx.kind)
    },
    {
      id: 'g_night',
      name: '夜观星象',
      desc: '在夜里打开游戏',
      reward: 300,
      ok: () => SceneKit.timeInfo().phase === 'night'
    },
    {
      id: 'g_c5000',
      name: '手指发烫',
      desc: '累计点击 5000 次',
      reward: 2000,
      ok: () => state.clicks >= 5000
    },
    {
      id: 'g_combo',
      name: '连锁狂人',
      desc: '任意一次达成 100 连击',
      reward: 10000,
      ok: () => state.comboBest >= 100
    },
    {
      id: 'g_reso',
      name: '共振老手',
      desc: '累计共振成功 50 次',
      reward: 20000,
      ok: () => state.resoHits >= 50
    },
    {
      id: 'g_trade',
      name: '职业股民',
      desc: '股市累计成交 200 笔',
      reward: 200000,
      ok: () => state.stats && state.stats.trades >= 200
    },
    {
      id: 'g_cap',
      name: '资本玩家',
      desc: '股票持仓市值达到 1 亿',
      reward: 800000,
      ok: () => capitalTop() >= 1e8
    },
    {
      id: 'g_exp',
      name: '探索队',
      desc: '宠物累计完成 20 次探索',
      reward: 300000,
      ok: () => state.pets && state.pets.done >= 20
    },
    {
      id: 'g_petall',
      name: '毛茸茸的家',
      desc: '在不同星球收养 6 只宠物',
      reward: 600000,
      ok: () => Object.keys(state.pets ? state.pets.owned : {}).length >= 6
    },
    {
      id: 'g_skin',
      name: '衣橱收藏家',
      desc: '收藏 6 款宠物皮肤',
      reward: 800000,
      ok: () => Object.keys(state.pets ? state.pets.skins : {}).length >= 6
    },
    {
      id: 'g_badge',
      name: '星章收藏家',
      desc: '拿到 10 枚星章',
      reward: 500000,
      ok: () => state.mini && state.mini.badges >= 10
    },
    {
      id: 'g_mini',
      name: '小游戏高手',
      desc: '小游戏累计胜利 30 次',
      reward: 400000,
      ok: () => state.mini && state.mini.wins >= 30
    },
    {
      id: 'g_idle',
      name: '挂机也是玩',
      desc: '离线挂机累计收入 1 亿',
      reward: 200000,
      ok: () => state.stats && state.stats.idleDust >= 1e8
    },
    {
      id: 'g_clear',
      name: '全剧终',
      desc: '通关全部十颗星球',
      reward: 50000000,
      ok: () => state.cleared
    }
  ];

  // 天气城市（手动选择；默认用网络 IP 自动定位）
  const CITIES = [
    { name: '北京', lat: 39.9, lon: 116.41 },
    { name: '上海', lat: 31.23, lon: 121.47 },
    { name: '广州', lat: 23.13, lon: 113.26 },
    { name: '深圳', lat: 22.54, lon: 114.06 },
    { name: '成都', lat: 30.57, lon: 104.07 },
    { name: '杭州', lat: 30.27, lon: 120.15 },
    { name: '武汉', lat: 30.59, lon: 114.3 },
    { name: '西安', lat: 34.34, lon: 108.94 },
    { name: '南京', lat: 32.06, lon: 118.8 },
    { name: '重庆', lat: 29.56, lon: 106.55 },
    { name: '天津', lat: 39.08, lon: 117.2 },
    { name: '长沙', lat: 28.23, lon: 112.94 },
    { name: '青岛', lat: 36.07, lon: 120.38 },
    { name: '沈阳', lat: 41.81, lon: 123.43 },
    { name: '哈尔滨', lat: 45.8, lon: 126.53 },
    { name: '郑州', lat: 34.75, lon: 113.62 },
    { name: '昆明', lat: 25.04, lon: 102.72 },
    { name: '乌鲁木齐', lat: 43.83, lon: 87.62 },
    { name: '拉萨', lat: 29.65, lon: 91.14 },
    { name: '香港', lat: 22.32, lon: 114.17 },
    { name: '台北', lat: 25.03, lon: 121.57 }
  ];

  /* ===================== 2. 状态 ===================== */

  const newState = () => ({
    dust: 0, // 当前星尘
    total: 0, // 本星球累计获得（身份看这个）
    clicks: 0, // 总点击（跨星球）
    wclicks: 0, // 本星球点击
    world: 0,
    // 到达过的最高星球：从星系切回旧星球时，世界序号会变小，
    // 但后面星球的存档不能被裁剪掉。
    maxWorld: 0,
    levels: {},
    assets: {},
    rank: 0,
    worldDone: false,
    ach: {},
    guideSeen: false,
    cleared: false,
    startedAt: Date.now(),
    numVer: NUM_VER,
    lastSave: Date.now(),
    comboBest: 0,
    reso: 0, // 星核共振层数
    resoBest: 0, // 本星球最高层数
    resoHits: 0, // 累计共振成功次数
    resoMiss: 0, // 累计失误
    resoLastAt: 0, // 上次共振时间（衰减用）

    // ===== 点击玩法（第 4 轮新增）=====
    buff: '', // 本星球的开局流派：gold / tide / crit，按星球各存一份
    energy: 0, // 本星球的技能能量：点一下星球 +1，满 100 可以放技能
    // 第 9 颗「星云星球」的星云值：0–100，满了手动释放星云涌动
    neb: { c: 0, until: 0 },
    // 第 10 颗「永恒星球」的回响层数：0–12，满层后下一次点击引爆
    echo: 0,
    // 第 11–13 颗星球（熔核 / 晶体 / 幽灵）各自的机制状态，按星球各存一份
    mech: { heat: 0, over: 0, cry: 0, cryBurst: 0, voidPool: 0, weak: 0 },
    // 金曜星（VIP 专属卫星）的祭坛等级：pet = 皮卡丘是否已招募，prod/exp = 两条升级链
    gold: { pet: 0, prod: 0, exp: 0 },
    // 星尘赌局：跨星球保留（和共振、宠物一样属于账号数据）
    risk: { at: 0, wins: 0, losses: 0, best: 0, net: 0 },
    // 星尘宝箱：跨星球保留的开箱统计（pity = 连续没出稀有的次数，到 10 保底）
    chest: { n: 0, rare: 0, legend: 0, pity: 0, best: '' },

    // ===== 跨星球保留的四大系统 =====
    mini: { day: '', today: 0, wins: 0, plays: 0, badges: 0, best: {} },
    stocks: {
      hold: {},
      cost: {},
      prices: {},
      news: [],
      newsAt: 0,
      divAt: 0,
      profit: 0,
      tradeAt: 0,
      // 每颗星球见过的最高持仓市值（按星球分开存，跃迁不会带到下一颗白送身份）
      capBest: {},
      // 每颗星球「投进股市的本金净额」：买入加、卖出按成本比例减。
      // 身份判定要用它，卖掉以后这个数跟着降，所以同样按星球分开存。
      invest: {},
      // 跃迁到这颗星球那一刻带进来的持仓市值，算浮盈时要扣掉它（防白送身份）
      base: {}
    },
    pets: {
      owned: {},
      exps: [null, null, null],
      done: 0,
      skins: {},
      pat: {},
      migrated: false,
      // 每颗星球见过的最高宠物战力
      powerBest: {}
    },
    idle: { core: 0, auto: 0, report: null },
    stats: { trades: 0, exps: 0, miniDust: 0, stockProfit: 0, idleDust: 0 },
    // ===== 星系总览 / 新资源体系（v3）=====
    // 星章：每颗星球独立库存 { 星球序号: 数量 }，不能跨星球拼凑消费。
    badgeStock: {},
    // 天赋点：全局资源，签到、奖励发放。
    tp: 0,
    // 天赋树已解锁节点 { 节点id: true }（含 10 个特殊天赋 x1~x10）。
    talTree: {},
    // 星章商店已买断的道具 { 道具id: true }
    medalShop: {},
    // 星域共点前三名的当天点击 +10% 生效日期（YYYY-M-D）
    bcBuff: '',
    // 特殊天赋的每日结算日期
    spDay: '',
    // VIP 到期时间戳（毫秒），0 = 不是 VIP。
    vip: 0,
    // VIP 每日 30 星章的上次发放日期。
    vipDay: '',
    // 签到/奖励发的加速券 { exp: 宠物探索, drone: 无人机, auto: 自动收集 }
    tickets: { exp: 0, drone: 0, auto: 0 },
    // 加速券生效截止时间戳（毫秒）
    boost: { droneUntil: 0, autoUntil: 0 },
    // 每日签到：last = 上次签到日期 YYYY-MM-DD，streak = 连续天数。
    signin: { last: '', streak: 0 },
    // 自动收集：上次结算时间 + 每颗星球的产出速率快照。
    auto: { at: 0, rates: {} },
    // 星球拍卖：服务器每天发两颗，前端占位（接后端后填充）。
    auction: { day: '', list: [] },
    // 拍卖拿到的卫星 { id: { name, emoji, skill: { kind, lv }, at } }
    extraPlanets: {},
    // 主页配色自定义：{ id, h, s }；null = 跟随星球（默认）
    theme: null,
    // 星系名（玩家名 + 星系），空 = 用默认名。
    galaxyName: '',
    // 老玩家标记（v4 重置时识别）：只有老玩家才看更新公告，新用户不弹。
    veteran: false,
    // 更新公告已看次数（一个账户看两次）
    notice: { seen: 0 },
    // v6 扩展包（圣遗物 / 每日任务 / 入侵 / 异能伙伴 / 星球特性）：
    // 结构交给 expand.js 自己定义，这里只留一个入口，旧存档读到 null 就行。
    ex: null,

    // ===== 第二宇宙（跨星球、跨宇宙保留）=====
    ver: 5, // 存档结构版本：5 = 金曜星进度修复 + 全服进度重置（账号与 VIP 保留）
    shard: 0, // 宇宙碎片
    tal: { prod: 0, click: 0, offline: 0 }, // 天赋等级
    colony: {}, // 第二宇宙每颗星球的殖民等级 { 世界序号: 等级 }
    // ===== 宇宙织机：第二宇宙的四流转化链 =====
    // 星尘（dust 沿用主钱包）→ 暗物质 → 反物质 → 奇点。
    // dm/am 跟着星球走，跃迁时清空；frag 只做展示，不参与数值。
    loom: { dm: 0, am: 0, frag: 0, born: 0, peak: 0 },
    cleared2: false, // 第二宇宙是否通关
    // ===== 轮回：轮回一次，点击力 ×100（乘算叠加）；第二宇宙的星洞也随之开启 =====
    rebirth: { n: 0, at: 0, best: 0 },
    // 当前星洞的主动玩法状态（切换星球时按 pdata 各存一份）
    hole: { energy: 0, combo: 0, comboT: 0, burstUntil: 0, sync: 0, lastNode: -1, hits: 0, bursts: 0, syncAt: 0 },
    // 从星洞回第一宇宙时，回到之前停留的那颗星球
    uni1World: 0,
    // 已开启的星洞数量：0 = 未开启（要轮回），1 = 噬星深渊，2 = 双生虫洞
    holeOpen: 0,
    // 每个星洞累计吞下的质量（毕业只看它，不看第一宇宙的 state.total）
    holeTotal: {},
    // 每颗星球的独立进度：{ 星球序号: { levels, assets, rank, total, ... } }
    // 跃迁时把旧星球存进来、从新星球取出来，任何两个星球都不共用一份数据。
    pdata: {}
  });

  let state = newState();

  const $ = id => document.getElementById(id);

  const el = {
    dust: $('dust'),
    cps: $('cps'),
    badgeStock: $('badgeStock'),
    rep: $('rep'),
    rankIcon: $('rankIcon'),
    rankName: $('rankName'),
    rankNext: $('rankNext'),
    worldEmoji: $('worldEmoji'),
    worldName: $('worldName'),
    worldSub: $('worldSub'),
    worldPct: $('worldPct'),
    hint: $('hint'),
    stage: $('stage'),
    scene: $('scene'),
    wxChip: $('wxChip'),
    timeChip: $('timeChip'),
    floats: $('floatLayer'),
    stageNote: $('stageNote'),
    combo: $('combo'),
    comboNum: $('comboNum'),
    comboBonus: $('comboBonus'),
    comboFill: $('comboFill'),
    mechChip: $('mechChip'),
    mechIcon: $('mechIcon'),
    mechName: $('mechName'),
    mechFill: $('mechFill'),
    mechVal: $('mechVal'),
    // 星洞核心：引力节点 / 爆发 / 轮回 / 宇宙入口
    hole: $('hole'),
    holeTitle: $('holeTitle'),
    holePower: $('holePower'),
    holeFill: $('holeFill'),
    holeNodes: Array.from(document.querySelectorAll('.hole-node')),
    holeBurst: $('holeBurst'),
    holeCombo: $('holeCombo'),
    holeSync: $('holeSync'),
    holeTip: $('holeTip'),
    holeBack: $('holeBack'),
    rebirthBox: $('rebirthBox'),
    rebirthBtn: $('rebirthBtn'),
    rebirthTip: $('rebirthTip'),
    holeEnterBox: $('holeEnterBox'),
    holeEnter: $('holeEnter'),
    holeEnterTip: $('holeEnterTip'),
    ambient: $('ambient'),
    shop: $('shop'),
    assets: $('assets'),
    ranks: $('ranks'),
    resoLayers: $('resoLayers'),
    resoNeedle: $('resoNeedle'),
    resoZone: $('resoZone'),
    resoBtn: $('resoBtn'),
    resoRoot: $('reso'),
    resoHint: $('resoHint'),
    loom: $('loom'),
    loomPower: $('loomPower'),
    loomList: $('loomList'),
    loomTip: $('loomTip'),
    worlds: $('worlds'),
    uniTip: $('uniTip'),
    uniStats: $('uniStats'),
    uniActions: $('uniActions'),
    achs: $('achs'),
    gachs: $('gachs'),
    achCount: $('achCount'),
    travelBox: $('travelBox'),
    travel: $('travel'),
    travelTip: $('travelTip'),
    goldBox: $('goldBox'),
    goldOpen: $('goldOpen'),
    goldTip: $('goldTip'),
    tip: $('saveTip'),
    reset: $('reset'),
    toast: $('toast'),
    guide: $('guide'),
    help: $('help'),
    intro: $('intro'),
    clear: $('clear'),
    clearEmoji: $('clearEmoji'),
    clearTitle: $('clearTitle'),
    clearSub: $('clearSub'),
    clearStats: $('clearStats'),
    confetti: $('confetti'),
    flash: $('flash'),
    previewModal: $('previewModal'),
    pvCanvas: $('previewScene'),
    pvName: $('pvName'),
    pvDesc: $('pvDesc'),
    pvFacts: $('pvFacts'),
    pvRanks: $('pvRanks'),
    pvGo: $('pvGo'),
    pvCancel: $('pvCancel'),
    wxModal: $('wxModal'),
    wxStatus: $('wxStatus'),
    wxNow: $('wxNow'),
    citySelect: $('citySelect'),
    wxAuto: $('wxAuto'),
    wxRefresh: $('wxRefresh'),
    wxOk: $('wxOk'),
    // 第 4 轮新增：技能能量、风暴、流派选择、赌局
    energyBtn: $('energyBtn'),
    energyRing: $('energyRing'),
    energyPct: $('energyPct'),
    skillPop: $('skillPop'),
    skillHud: $('skillHud'),
    stormChip: $('stormChip'),
    stormLeft: $('stormLeft'),
    buffModal: $('buffModal'),
    buffTitle: $('buffTitle'),
    buffList: $('buffList'),
    riskTip: $('riskTip'),
    riskBtns: document.querySelectorAll('.risk-btns [data-pct]'),
    chestLayer: $('chestLayer'),
    chestTip: $('chestTip'),
    chestShop: $('chestShop')
  };

  /* ===================== 3. 计算 ===================== */

  const W = () => WORLDS[state.world];
  // 主线解锁上限：只按主线星球序号算（金曜星是卫星，没有序号）
  const mainTop = () => Math.min(MAIN_LAST, Math.max(num(state.world), num(state.maxWorld)));
  const isLastWorld = () => state.world >= WORLDS.length - 1;

  // 新系统都放在 systems.js 里，这里只取结果；没加载时当作 0
  const SYS = () => window.DDSystems;
  const sysMult = () => (SYS() && SYS().mult ? SYS().mult() : 1);
  const capital = () => (SYS() && SYS().capital ? SYS().capital() : 0);
  const petPower = () => (window.DDPets ? DDPets.petPower() : 0);
  const badges = () => (state.mini ? state.mini.badges : 0);

  /* ---- v3 星章独立库存：每颗星球各存各的，不能跨星球拼凑 ---- */
  const badgeStockOf = wi => {
    const k = String(wi);
    return Math.max(0, Math.floor(num(state.badgeStock && state.badgeStock[k])));
  };
  const badgeStockAdd = (wi, n) => {
    const k = String(wi);
    const add = Math.max(0, Math.floor(num(n)));
    // 星章熔炉（商店 m7）：每笔入账额外 +1
    const v = badgeStockOf(wi) + (add > 0 ? add + shopBadgeBonus() : 0);
    state.badgeStock[k] = v;
    return v;
  };
  // 从指定星球扣星章；不够返回 false，不扣。
  const badgeStockSpend = (wi, n) => {
    const need = Math.max(0, Math.floor(num(n)));
    if (badgeStockOf(wi) < need) return false;
    state.badgeStock[String(wi)] = badgeStockOf(wi) - need;
    return true;
  };
  // 合计：天赋 / 星章商店 / 金曜星祭坛都从这里扣，所有星球的星章算一个池子。
  const badgeStockTotal = () => {
    let s = 0;
    for (const k in (state.badgeStock || {})) s += Math.max(0, Math.floor(num(state.badgeStock[k])));
    return s;
  };
  // 从「总星章」扣：先扣 preferWi（默认当前星球），再按库存从多到少扣别的星球，
  // 零碎的星章也能凑在一起用。返回 false 表示总数都不够，此时一分不扣。
  const badgeStockSpendTotal = (n, preferWi) => {
    const need = Math.max(0, Math.floor(num(n)));
    if (need <= 0) return true;
    if (badgeStockTotal() < need) return false;
    let left = need;
    const order = [];
    const push = k => {
      if (k === undefined || k === null) return;
      const kk = String(k);
      if (order.indexOf(kk) < 0) order.push(kk);
    };
    push(preferWi === undefined ? state.world : preferWi);
    Object.keys(state.badgeStock || {})
      .sort((a, b) => badgeStockOf(b) - badgeStockOf(a))
      .forEach(push);
    for (let i = 0; i < order.length && left > 0; i++) {
      const wi = order[i];
      const have = badgeStockOf(wi);
      if (have <= 0) continue;
      const take = Math.min(have, left);
      state.badgeStock[String(wi)] = have - take;
      left -= take;
    }
    return left <= 0;
  };
  const tpNow = () => Math.max(0, Math.floor(num(state.tp)));
  const isVip = () => num(state.vip) > Date.now();

  // 身份/成就看的是「曾经达到过」，不是「此刻还留着」。
  // 股票卖掉市值会归零、宠物战力也可能变动，如果只认实时值，玩家刚达标就被判定失败，
  // 表现就是「我明明买了股票/养了宠物，身份却没反应」。所以统一取实时值和历史最高值里的大的。
  const capBest = () => {
    const m = state.stocks && state.stocks.capBest;
    return m && typeof m === 'object' ? Number(m[state.world]) || 0 : 0;
  };
  const capitalTop = () => Math.max(capital(), capBest());

  /* ---- 身份判定用的「星尘」 ----
     以前身份只认 state.total（本星球累计获得），而买入股票只是把 dust 换成股票，
     total 一动不动，于是出现「我明明白白投了 40 亿进股市，身份面板还是 490 万」。
     现在按「手上现金 + 压在股市里的钱」算，投入即生效、卖出即跟着降：
       买入 → 本金记进 invest，身份立刻认；
       卖出 → invest 按成本比例回退、现金回流，数字跟着卖掉之后的实际资产走。
     和 capBest 一样按星球分开存，跃迁时不会带着旧星球的持仓白拿新星球身份。 */
  const stockInvest = () => {
    const m = state.stocks && state.stocks.invest;
    return m && typeof m === 'object' ? Number(m[state.world]) || 0 : 0;
  };
  // 股市里当前压着多少钱：本星球投入本金 和 本星球见过的最高市值 取大。
  // 两个都是按星球分开存的，所以跃迁到新星球时不会带着旧星球的持仓白拿身份。
  // 不直接用实时市值 capital()：持仓是跨星球的，价格又随星球倍率缩放，
  // 跃迁瞬间会把旧星球的浮盈放大成新星球的身价。
  const stockHeld = () => Math.max(stockInvest(), capBest());
  const rankDust = () => Math.max(state.total, state.dust + stockHeld());

  /* ---- 排行榜分数 / 全星球合计 ----
     口径（2026-12 改）：只看「现在手里有多少」，不再算历史累计。
        = 每颗星球各自钱包里的星尘相加（当前星球用内存实时值，其余用自己的快照）
        + 当前星球压在股市里的钱（本金/市值取大，买了股票不会白掉分）
     以前这里用「每颗星球的累计获得」，而界面别处显示的是现金/身份口径，
     于是出现「地球里 600 多亿、外面合计只有 200 多亿」这种两套账对不上的情况。
     现在全游戏只有这一个合计口径，里面外面永远是同一个数。 */
  function allPlanetsTotal() {
    let sum = Math.max(0, num(state.dust));
    const pd = state.pdata && typeof state.pdata === 'object' ? state.pdata : {};
    for (const k in pd) {
      const p = pd[k];
      if (!p || typeof p !== 'object') continue;
      if (num(k) === num(state.world)) continue; // 当前星球用上面的实时钱包
      sum += Math.max(0, num(p.dust));
    }
    sum += Math.max(0, stockHeld());
    return sum;
  }
  function boardScore() {
    return allPlanetsTotal();
  }

  const petBest = () => {
    const m = state.pets && state.pets.powerBest;
    return m && typeof m === 'object' ? Number(m[state.world]) || 0 : 0;
  };
  const petTop = () => Math.max(petPower(), petBest());

  // 每个 tick 把历史最高值往上抬一次（只增不减）
  function markBests() {
    // 累计星尘只认真实收入，不再拿「手上星尘」补齐：
    // 卖股票的本金回流、跃迁带过来的现金都不是这辈子赚到的钱。
    // 身份判定用 rankDust()（现金 + 股市投入），不依赖这个数，所以不会卡身份。
    if (state.stocks) {
      if (!state.stocks.capBest || typeof state.stocks.capBest !== 'object')
        state.stocks.capBest = {};
      // 只记「在这颗星球上赚出来的市值」，要扣掉跃迁时带进来的那份基准。
      // 持仓是跨星球留着的，而价格会按新星球的倍率重算：不扣基准的话，
      // 跃迁一瞬间旧持仓会被放大成新星球的天价市值，直接把身份全白送掉。
      if (!state.stocks.base || typeof state.stocks.base !== 'object') state.stocks.base = {};
      const base = Number(state.stocks.base[state.world]) || 0;
      const c = Math.max(0, capital() - base);
      if (c > (Number(state.stocks.capBest[state.world]) || 0))
        state.stocks.capBest[state.world] = c;
    }
    if (state.pets) {
      if (!state.pets.powerBest || typeof state.pets.powerBest !== 'object')
        state.pets.powerBest = {};
      const p = petPower();
      if (p > (Number(state.pets.powerBest[state.world]) || 0))
        state.pets.powerBest[state.world] = p;
    }
  }

  function rankReqOK(i) {
    const r = W().ranks[i];
    if (!r) return false;
    if (isU2()) {
      // 第二宇宙：身份不买，坍缩到第几层就是第几个身份（只升不降）。
      return u2Layer() >= i + 1;
    }
    if (rankDust() < r.dust) return false;
    if (totalRep() < r.rep) return false;
    // 共振层数会随计时衰减，同样按「曾经达到过的最高层数」判，免得刚推到就被判失败
    if (
      state.reso < ((W().resoNeed || [])[i] || 0) &&
      state.resoBest < ((W().resoNeed || [])[i] || 0)
    )
      return false;
    if (r.cap && capitalTop() < r.cap) return false;
    if (r.pet && petTop() < r.pet) return false;
    // v1.33.22：星章统一按「所有星球合计」判定，和天赋树 / 星章商店 / 祭坛同一个池子，
    // 免得界面显示合计 20、身份却只按当前星球的 4 算。
    if (r.badge && badgeStockTotal() < r.badge) return false;
    return true;
  }

  // 身份「还差什么」：把未满足的条件列出来，免得玩家看到星章够了却不动，以为身份表坏了。
  function rankMissing(i) {
    const r = W().ranks[i];
    if (!r) return [];
    const out = [];
    if (isU2()) {
      if (u2Layer() < i + 1) out.push('坍缩 ' + (i + 1) + ' 层');
      return out;
    }
    if (rankDust() < r.dust) out.push('星尘 ' + fmt(r.dust));
    if (totalRep() < r.rep) out.push('声望 ' + fmt(r.rep));
    const rn = (W().resoNeed || [])[i] || 0;
    if (rn && state.reso < rn && state.resoBest < rn) out.push('共振 ' + rn + ' 层');
    if (r.cap && capitalTop() < r.cap) out.push('市值 ' + fmt(r.cap));
    if (r.pet && petTop() < r.pet) out.push('宠物战力 ' + fmt(r.pet));
    // 星章：和身份判定同一口径，按所有星球合计（花掉的是余额，合计就是可用数）
    if (r.badge && badgeStockTotal() < r.badge)
      out.push('星章 ' + r.badge + '（合计 ' + fmt(badgeStockTotal()) + '）');
    return out;
  }

  function sumUp(kind) {
    let s = 0;
    const list = W().upgrades;
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (u.kind === kind) s += (state.levels[u.id] || 0) * u.amount;
    }
    return s;
  }

  // 共振每层 +7% 的全产出：层数越高越爽，但会随时间衰减
  // 基础天赋 4：共振产出 ×5
  const resoMult = () =>
    1 + RESO_STEP * Math.min(state.reso, RESO_MAX) * (talOn('b4') ? 1.5 : 1) *
      (1 + satBest('reso')) * (talOn('d4') ? 1.6 : 1) * shopResoMul();

  /* ---- 点击玩法：每星球开局三选一的流派 ---- */
  // 全都只改「乘区」，不改基础公式，所以任何一颗星球都能直接生效。
  // 数字是刻意压着的：点击再强也不该超过挂机探索，否则玩家会被逼着一直点。
  const BUFFS = [
    {
      id: 'gold',
      name: '点石成金',
      icon: '✋',
      desc: '点击收益 ×2，自动产出 ×0.7',
      line: '点得快就是爷'
    },
    {
      id: 'tide',
      name: '潮汐共鸣',
      icon: '🌊',
      desc: '探索收益 ×1.6，点击收益 ×0.6',
      line: '伙伴出门，我在家等'
    },
    {
      id: 'crit',
      name: '暴击狂人',
      icon: '⚡',
      desc: '暴击率 +20%（上限 35%），暴击倍率降到 ×2',
      line: '一下顶三下'
    }
  ];

  const buffOf = () => {
    for (let i = 0; i < BUFFS.length; i++) if (BUFFS[i].id === state.buff) return BUFFS[i];
    return null;
  };
  // 没选流派时全部是 1，老存档、刚开局都不会有任何变化
  const buffClick = () => (state.buff === 'gold' ? 2 : state.buff === 'tide' ? 0.6 : 1);
  const buffCps = () => (state.buff === 'gold' ? 0.7 : 1);
  const buffExp = () => (state.buff === 'tide' ? 1.6 : 1);
  const buffCritAdd = () => (state.buff === 'crit' ? 0.2 : 0);
  const buffCritMul = () => (state.buff === 'crit' ? 2 / 3 : 1);

  /* ---- 每日天象（v1.33.22）----
     规则：按本地日期定，同一天所有人看到的是同一个，第二天 0 点自动换。
     只做乘区，不改任何基础公式；每条天象的净收益都是正的，
     带代价的只在「点击 ↔ 挂机」之间二选一，不会让人今天不想玩。 */
  const SKY_LIST = [
    { id: 'rain', icon: '🌠', name: '星雨倾泻', desc: '点击收益 ×1.5', mul: { click: 1.5 } },
    { id: 'tide', icon: '🌊', name: '静潮星海', desc: '自动产出 ×1.3', mul: { cps: 1.3 } },
    { id: 'twin', icon: '✨', name: '双子星辉', desc: '全产出 ×1.12', mul: { cps: 1.12, click: 1.12 } },
    { id: 'rift', icon: '⚡', name: '裂空雷暴', desc: '暴击率 +12%', add: { crit: 0.12 } },
    { id: 'night', icon: '🌑', name: '长夜无光', desc: '离线收益 +25%', mul: { offline: 1.25 } },
    { id: 'crystal', icon: '💎', name: '晶簇盛放', desc: '全产出 ×1.15', mul: { cps: 1.15, click: 1.15 } },
    { id: 'comet', icon: '☄️', name: '流火疾行', desc: '点击 ×1.25，自动 ×0.85', mul: { click: 1.25, cps: 0.85 } },
    { id: 'echo', icon: '🌀', name: '深空回响', desc: '点击 ×1.6，自动 ×0.9', mul: { click: 1.6, cps: 0.9 } },
    { id: 'whirl', icon: '🌪️', name: '星尘湍流', desc: '自动 ×1.45，点击 ×0.85', mul: { cps: 1.45, click: 0.85 } },
    { id: 'void', icon: '🔇', name: '静默星域', desc: '自动 ×1.3，离线 +15%', mul: { cps: 1.3, offline: 1.15 } }
  ];
  let _skyKey = '';
  let _skyItem = SKY_LIST[0];
  // 同一天只算一次；跨天（本地 0 点）自动换。
  // 用「距离纪元的天数 × 7 % 10」：7 和 10 互质，10 天正好轮完全部天象，
  // 既不重复也不偏科（用哈希会出现某个天象一个月只来一次）。
  function skyToday() {
    const d = new Date();
    const key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    if (key !== _skyKey) {
      _skyKey = key;
      const dayNo = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
      const n = SKY_LIST.length;
      _skyItem = SKY_LIST[((dayNo * 7) % n + n) % n];
    }
    return _skyItem;
  }
  const skyMul = (k) => {
    const s = skyToday();
    return (s.mul && s.mul[k]) || 1;
  };
  const skyAdd = (k) => {
    const s = skyToday();
    return (s.add && s.add[k]) || 0;
  };

  // 点击不再是「只靠点击升级加算」的孤岛：每点一下额外算 3 秒自动产出。
  // 正常手速 6 次/秒 ≈ 18 倍/秒，极限连点 16 次/秒 ≈ 48 倍/秒；
  // 而探索单槽是 60（短途）～120（长途）倍/秒，三只宠物同时跑还要再乘 3——
  // 点击追到了同一数量级，但永远超不过探索，所以游戏总时长不会被点击拉短。
  const CLICK_CPS = 3;
  // 点击力拆成两段：
  // base = 升级/身份/共振给的（前期主力）
  // cpsPart = 3 秒自动产出（后期主力，让点击不掉队）
  // 风暴与狂热只放大 base，所以前期爽、后期也不会被限时倍率吹到离谱。
  const baseClickPower = () =>
    (1 + sumUp('click')) *
    (1 + sumUp('mult')) *
    W().gain *
    Math.pow(RANK_CLICK, state.rank) *
    resoMult() *
    sysMult() *
    mechMul() *
    buffClick() *
    lawClickMul() *
    talentClickMul() *
    (talOn('d2') ? 1.5 : 1) *
    (1 + satBest('click')) *
    goldSatMul() *
    extMul('click') *
    skyMul('click') *
    rebirthClickMul() *
    holeClickMul();
  const cpsClickPower = () => cps() * CLICK_CPS * buffClick();
  const clickPower = () => (baseClickPower() + cpsClickPower()) * bcClickMul() * shopClickMul();

  /* ---- 第二宇宙：法则 / 殖民 / 宇宙天赋 ----
     旧版第二宇宙（坍缩核心 / 法则 / 宇宙织机）已经整段关闭，
     13 号以后现在是「星洞」，走全新的 hole 系统；lawOf() 一律为空。 */
  // 旧版第二宇宙（六法则星球）已整体关闭；现在的第二宇宙就是两颗星洞，
  // 所以星洞世界要走第二宇宙那一整套「质量 / 坍缩 / 身份」逻辑。
  const isU2 = () => isHole(state.world);

  /* ===================== 20. 星洞核心（第二宇宙主动玩法） =====================
     三件事叠加，全部只做乘区，不影响第一宇宙：
       引力共振  节点命中叠 combo（0~9），每层 +7% 全产出
       奇点爆发  能量满 100 手动放，15 秒全产出 ×6、点击 ×6
       双生同步  只有双生虫洞有：交替命中节点涨同步（最高 +100%），重复命中掉同步
     星洞毕业目标：噬星深渊 1000 京，双生虫洞 10 万京。 */
  function holeState() {
    if (!state.hole || typeof state.hole !== 'object') {
      state.hole = { energy: 0, combo: 0, comboT: 0, burstUntil: 0, sync: 0, lastNode: -1, hits: 0, bursts: 0, syncAt: 0 };
    }
    const h = state.hole;
    h.energy = clamp(num(h.energy), 0, 100);
    h.combo = clamp(Math.floor(num(h.combo)), 0, 9);
    h.burstUntil = num(h.burstUntil);
    h.sync = clamp(num(h.sync), 0, 100);
    h.lastNode = Math.floor(num(h.lastNode));
    h.hits = Math.max(0, Math.floor(num(h.hits)));
    h.bursts = Math.max(0, Math.floor(num(h.bursts)));
    return h;
  }
  const holeBurstOn = () => Date.now() < holeState().burstUntil;
  // 轮回点击倍率：每轮回一次点击力 ×100（乘算叠加），上限 ×1e12 免得溢出
  const rebirthClickMul = () =>
    Math.pow(100, clamp(Math.floor(num(state.rebirth && state.rebirth.n)), 0, 6));
  // 星洞全产出乘区：共振 / 爆发 / 双生同步 / 奇观资产
  function holeMul() {
    if (!isHole(state.world)) return 1;
    const h = holeState();
    let m = 1 + 0.07 * h.combo;
    if (holeBurstOn()) m *= 6;
    if (state.world === HOLE_LAST) m *= 1 + h.sync / 100;
    let a = 0;
    const assets = state.assets || {};
    for (const k in assets) a += num(assets[k]);
    m *= 1 + Math.min(1, 0.02 * a);
    return m;
  }
  const holeClickMul = () => (isHole(state.world) && holeBurstOn() ? 6 : 1);

  /* ===================== 21. 星洞玩法 / 轮回 =====================
     星洞不是「换张皮的星球」：除了点击与挂机，还有一套主动操作：
       引力节点  三个节点，命中一次 = 9 秒自动质量，同时攒能量、叠共振
       奇点爆发  能量满 100 手动放：15 秒内全产出 ×6、点击 ×6
       双生同步  双生虫洞专属：交替命中左右节点维持同步，重复命中掉同步
       轮回      第一宇宙通关后可选：点击力 ×100（乘算叠加），并开启星洞
     =============================================================== */
  const HOLE_HIT_TAU = 9; // 命中一次 = 9 秒自动质量
  const HOLE_HIT_ENERGY = 9; // 每次命中攒的能量
  const HOLE_BURST_MS = 15000;
  const HOLE_COMBO_TTL = 5200; // 5.2 秒没命中，共振掉一层

  const holeTotalOf = wi => num(state.holeTotal && state.holeTotal[wi]);
  function holeAddTotal(wi, mass) {
    if (!state.holeTotal || typeof state.holeTotal !== 'object') state.holeTotal = {};
    state.holeTotal[wi] = holeTotalOf(wi) + mass;
    return state.holeTotal[wi];
  }

  // 星洞毕业：13 吞满 1000 京 → 开启双生虫洞；14 吞满 10 万京 → 第二宇宙通关
  function checkHoleDone() {
    if (!isHole(state.world)) return;
    const tot = holeTotalOf(state.world);
    if (tot < W().target) return;
    if (state.world === HOLE_FIRST) {
      if (num(state.holeOpen) < 2) {
        state.holeOpen = 2;
        save();
        spawnConfetti(90);
        try {
          if (window.DDFX) {
            DDFX.sfx.holeBurst();
            DDFX.ring(innerWidth / 2, innerHeight / 2, '#8ff2ff');
          }
        } catch (_) {}
        toast('🕳️ 噬星深渊吞下 1000 京！「双生虫洞」已开启', 4200);
      }
    } else if (state.world === HOLE_LAST) {
      if (!state.cleared2) {
        state.cleared2 = true;
        save();
        spawnConfetti(140);
        try {
          if (window.DDFX) {
            DDFX.sfx.holeBurst();
            DDFX.ring(innerWidth / 2, innerHeight / 2, '#ffd24a');
          }
        } catch (_) {}
        toast('🌌 双生虫洞吞下 10 万京 —— 第二宇宙通关！', 4600);
      }
    }
  }

  // 命中一个引力节点
  function holeHit(i) {
    if (!isHole(state.world)) return;
    const h = holeState();
    const now = Date.now();
    const boost = holeBurstOn() ? 6 : 1;
    const g = u2Rate() * HOLE_HIT_TAU * boost;
    u2Grow(g);
    holeAddTotal(state.world, g);
    h.hits += 1;
    h.combo = Math.min(9, h.combo + 1);
    h.comboT = now;
    h.energy = Math.min(100, h.energy + HOLE_HIT_ENERGY);
    if (state.world === HOLE_LAST) {
      // 双生：交替命中涨同步，重复点同一个掉同步
      if (h.lastNode === i) h.sync = Math.max(0, h.sync - 12);
      else h.sync = Math.min(100, h.sync + 15);
    }
    h.lastNode = i;
    try {
      const btn = el.holeNodes && el.holeNodes[i];
      if (btn && window.DDFX) {
        const r = btn.getBoundingClientRect();
        DDFX.ring(r.left + r.width / 2, r.top + r.height / 2, state.world === HOLE_LAST ? '#8ff2ff' : '#ffb03a');
      }
      if (window.DDFX && DDFX.sfx && DDFX.sfx.holeHit) DDFX.sfx.holeHit(i, h.combo);
    } catch (_) {}
    checkHoleDone();
    renderHole();
  }

  // 释放奇点爆发
  function holeBurst() {
    const h = holeState();
    if (h.energy < 100 || holeBurstOn()) return;
    h.energy = 0;
    h.bursts += 1;
    h.burstUntil = Date.now() + HOLE_BURST_MS;
    h.combo = Math.min(9, h.combo + 2);
    h.comboT = Date.now();
    try {
      if (window.DDFX) {
        DDFX.sfx.holeBurst();
        DDFX.ring(innerWidth / 2, innerHeight / 2, '#ffd24a');
      }
    } catch (_) {}
    spawnConfetti(46);
    toast('💥 奇点爆发！15 秒内全产出 ×6、点击 ×6', 3000);
    renderHole();
    save();
  }

  // 星洞面板：每 100ms 由 render() 驱动，值没变就不写 DOM
  let _holeCache = '';
  function renderHole() {
    if (!el.hole) return;
    const on = isHole(state.world);
    el.hole.classList.toggle('hidden', !on);
    if (!on) return;
    const h = holeState();
    const now = Date.now();
    if (h.combo > 0 && now - h.comboT > HOLE_COMBO_TTL) {
      h.combo -= 1;
      h.comboT = now;
    }
    const w = W();
    const tot = holeTotalOf(state.world);
    const pct = clamp((tot / Math.max(1, w.target)) * 100, 0, 100);
    const key =
      state.world + '|' + Math.round(pct * 100) + '|' + h.combo + '|' + Math.round(h.energy) + '|' +
      Math.round(h.sync) + '|' + (holeBurstOn() ? 1 : 0) + '|' + h.lastNode + '|' + fmt(tot);
    if (key === _holeCache) return;
    _holeCache = key;
    setText(el.holeTitle, w.emoji + ' ' + w.name + ' · 星洞核心');
    setText(el.holePower, fmt(tot) + ' / ' + fmt(w.target));
    if (el.holeFill) el.holeFill.style.width = pct.toFixed(2) + '%';
    setText(
      el.holeCombo,
      '共振 ' + h.combo + '/9 · 全产出 ×' + (1 + 0.07 * h.combo).toFixed(2) + (h.combo >= 9 ? ' MAX' : '')
    );
    if (el.holeSync)
      setText(
        el.holeSync,
        state.world === HOLE_LAST ? '同步 ' + Math.round(h.sync) + '% · 产出 ×' + (1 + h.sync / 100).toFixed(2) : '同步 —'
      );
    if (el.holeBurst) {
      const on2 = holeBurstOn();
      const left = on2 ? Math.ceil((h.burstUntil - Date.now()) / 1000) : 0;
      el.holeBurst.disabled = !on2 && h.energy < 100;
      setText(el.holeBurst, on2 ? '💥 爆发中 ' + left + 's' : '奇点爆发 ' + Math.round(h.energy) + '%');
      el.holeBurst.classList.toggle('hot', on2 || h.energy >= 100);
    }
    if (el.holeNodes) {
      for (let i = 0; i < el.holeNodes.length; i++) el.holeNodes[i].classList.toggle('on', i === h.lastNode);
    }
    if (el.holeTip)
      setText(
        el.holeTip,
        state.world === HOLE_LAST
          ? '交替命中左右节点维持同步；重复点同一个会掉同步。'
          : '点亮节点吃质量，命中攒能量；能量满 100 放奇点爆发。'
      );
  }

  /* ---- 进入 / 离开星洞：复用 travel 的存读档流程 ---- */
  function enterHole(wi) {
    if (!(num(state.rebirth && state.rebirth.n) > 0)) {
      toast('先在第一宇宙完成轮回，星洞才会开启');
      return false;
    }
    if (wi > HOLE_FIRST && num(state.holeOpen) < 2) {
      toast('先把噬星深渊吞到 1000 京，双生虫洞才会出现');
      return false;
    }
    if (isHole(state.world)) {
      stashPlanet();
    } else {
      if (state.auto && state.auto.rates) state.auto.rates[state.world] = cps();
      stashPlanet();
      state.uni1World = state.world;
    }
    state.world = wi;
    state.maxWorld = Math.max(num(state.maxWorld), wi);
    state.dust = 0;
    loadPlanet(wi);
    clickStamps.length = 0;
    pendingGain = 0;
    comboBreak();
    applyWorld();
    scene.setWorld(wi);
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    save();
    render();
    doFlash();
    try {
      if (window.DDFX) DDFX.sfx.world();
    } catch (_) {}
    toast('🕳️ 落入「' + W().name + '」· 三个引力节点轮流点，攒满能量放奇点爆发', 3800);
    return true;
  }

  function leaveHole() {
    if (!isHole(state.world)) return;
    const back = clamp(num(state.uni1World), 0, MAIN_LAST);
    stashPlanet();
    state.world = back;
    state.dust = 0;
    loadPlanet(back);
    clickStamps.length = 0;
    pendingGain = 0;
    comboBreak();
    applyWorld();
    scene.setWorld(back);
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    save();
    render();
    doFlash();
    try {
      if (window.DDFX) DDFX.sfx.world();
    } catch (_) {}
    toast('↩ 回到第一宇宙 · ' + W().name, 2400);
  }

  /* ---- 轮回：第一宇宙通关后可做，点击力乘算 ×100，并开启星洞 ---- */
  function rebirthReady() {
    return !!state.cleared && num(state.rebirth && state.rebirth.n) < 6;
  }
  function doRebirth() {
    if (!state.cleared) return toast('先打通第一宇宙，再谈轮回');
    const n = Math.floor(num(state.rebirth && state.rebirth.n));
    if (n >= 6) return toast('轮回已达上限（×1e12 点击力）');
    const ok = window.confirm(
      '♻️ 轮回一次：\n\n' +
        '· 重置第一宇宙全部进度（星球、身份、资产、星尘）\n' +
        '· 点击力永久 ×100（当前 ×' + fmt(Math.pow(100, n)) + ' → ×' + fmt(Math.pow(100, n + 1)) + '）\n' +
        '· 开启/深入星洞：噬星深渊 → 双生虫洞\n' +
        '· 宠物、星章、成就、天赋、商店全部保留\n\n确定轮回？'
    );
    if (!ok) return;
    state.rebirth = state.rebirth || { n: 0, at: 0, best: 0 };
    state.rebirth.n = n + 1;
    state.rebirth.at = Date.now();
    state.rebirth.best = Math.max(num(state.rebirth.best), n + 1);
    state.holeOpen = Math.max(num(state.holeOpen), 1);
    // 重置第一宇宙
    for (const k in state.pdata) delete state.pdata[k];
    state.world = 0;
    state.maxWorld = 0;
    state.cleared = false;
    state.uni1World = 0;
    state.dust = 0;
    state.total = 0;
    state.levels = {};
    state.assets = {};
    state.rank = 0;
    state.worldDone = false;
    // 不能置 null：systems.js 的市值计算会直接读 stocks.hold，
    // 轮回后一 render 就崩。改成给一份干净的空账户。
    state.stocks = {
      hold: {},
      cost: {},
      prices: {},
      news: [],
      newsAt: 0,
      divAt: 0,
      profit: 0,
      tradeAt: 0,
      capBest: {},
      invest: {},
      base: {}
    };
    state.auction = { day: '', list: [] };
    state.boost = { droneUntil: 0, autoUntil: 0 };
    loadPlanet(0);
    applyWorld();
    scene.setWorld(0);
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    if (window.DDPets) try { DDPets.onWorldEnter(); } catch (e) {}
    save();
    render();
    doFlash();
    spawnConfetti(120);
    try {
      if (window.DDFX) DDFX.sfx.holeBurst();
    } catch (_) {}
    toast('♻️ 轮回完成！点击力 ×' + fmt(Math.pow(100, n + 1)) + '，星洞已开启', 4600);
  }
  const lawId = () => (isU2() && W().law) || '';
  const tideMul = () =>
    0.35 + 0.775 * (1 + Math.sin((Date.now() / 1000) * ((Math.PI * 2) / 45)));
  const colonyLevel = () => num(state.colony && state.colony[state.world]);
  const colonyMul = () =>
    isU2() ? 1 + (lawId() === 'colony' ? 0.24 : 0.12) * colonyLevel() : 1;
  /* ---- v4 天赋树：3 层 12 节点，全部用星章升级（VIP 仍可直接全解锁） ---- */
  const TAL_NODES = [
    { id: 'b1', tier: 'base', group: '基础', name: '星海丰饶', desc: '自动产出 +15%', badge: 8 },
    { id: 'b2', tier: 'base', group: '基础', name: '自动增殖', desc: '自动产出再 +40%', badge: 12 },
    { id: 'b3', tier: 'base', group: '基础', name: '永动挂机', desc: '挂机仍自动产出，无人机 ×5', badge: 12 },
    { id: 'b4', tier: 'base', group: '基础', name: '共振强化', desc: '共振层数效果 ×1.5', badge: 20 },
    { id: 's1', tier: 'super', group: '超级', name: '暴击觉醒', desc: '暴击率 +100%，暴击倍率 ×3', badge: 50 },
    { id: 's2', tier: 'super', group: '超级', name: '宠物共鸣', desc: '本星球宠物探索效果 ×10', badge: 30 },
    { id: 'd1', tier: 'deep', group: '深空', name: '星尘引力', desc: '自动产出 +20%', badge: 15 },
    { id: 'd2', tier: 'deep', group: '深空', name: '点击狂潮', desc: '点击收益 +50%', badge: 15 },
    { id: 'd3', tier: 'deep', group: '深空', name: '暴击回响', desc: '暴击倍率 ×1.5', badge: 25 },
    { id: 'd4', tier: 'deep', group: '深空', name: '共振共鸣', desc: '共振层数效果再 +60%', badge: 20 },
    { id: 'd5', tier: 'deep', group: '深空', name: '长夜回响', desc: '离线收益 ×2', badge: 18 },
    { id: 'd6', tier: 'deep', group: '深空', name: '无人机编队', desc: '无人机数量 ×2', badge: 22 }
  ];
  const talOn = id => !!(state.talTree && state.talTree[id]);
  const talNode = id => TAL_NODES.find(n => n.id === id) || null;
  const talBaseMul = () =>
    (talOn('b1') ? 1.15 : 1) * (talOn('b2') ? 1.4 : 1) * (talOn('d1') ? 1.2 : 1);

  /* ---- v1.34 星章商店：买断制永久加成，价格按强度分档 ----
     全部只做乘区/加法，不改基础公式；没买时所有返回都是中性值。 */
  const MEDAL_SHOP = [
    { id: 'm1', icon: '💗', name: '星尘之心', desc: '全产出 +10%', cost: 40 },
    { id: 'm2', icon: '⚙️', name: '点击引擎', desc: '点击收益 +25%', cost: 35 },
    { id: 'm3', icon: '⏳', name: '时之沙漏', desc: '离线收益 +50%', cost: 50 },
    { id: 'm4', icon: '🔷', name: '暴击棱镜', desc: '暴击率 +5%', cost: 45 },
    { id: 'm5', icon: '📡', name: '共振增幅器', desc: '共振层数效果 +25%', cost: 55 },
    { id: 'm6', icon: '🧭', name: '宝箱罗盘', desc: '宝箱间隔减半、停留时间 +50%', cost: 60 },
    { id: 'm7', icon: '🔥', name: '星章熔炉', desc: '每次领到星章额外 +1', cost: 70 },
    { id: 'm8', icon: '🛗', name: '太空电梯', desc: '全产出 +20%', cost: 90 },
    { id: 'm9', icon: '💎', name: '时间晶体', desc: '离线上限 12 小时 → 24 小时', cost: 100 },
    { id: 'm10', icon: '🌌', name: '永恒核心', desc: '全产出 ×1.35（可与前面叠加）', cost: 160 }
  ];
  const shopOn = id => !!(state && state.medalShop && state.medalShop[id]);
  function shopProdMul() {
    return (shopOn('m1') ? 1.1 : 1) * (shopOn('m8') ? 1.2 : 1) * (shopOn('m10') ? 1.35 : 1);
  }
  const shopClickMul = () => (shopOn('m2') ? 1.25 : 1);
  const shopOffMul = () => (shopOn('m3') ? 1.5 : 1);
  const shopCritAdd = () => (shopOn('m4') ? 0.05 : 0);
  const shopResoMul = () => (shopOn('m5') ? 1.25 : 1);
  const shopChestOn = () => shopOn('m6');
  const shopBadgeBonus = () => (shopOn('m7') ? 1 : 0);
  const shopOffCapMs = () => OFFLINE_CAP_MS + (shopOn('m9') ? 12 * 3600 * 1000 : 0);

  /* ---- v1.34 特殊天赋：每个 100 星章，会员的「解锁全部天赋」不包含这 10 个 ----
     全部是机制型效果，不是单纯加数字。 */
  const SPECIAL_TALS = [
    { id: 'x1', icon: '⏳', name: '时空回响', desc: '每 10 秒自动免费点一下星球（按当前点击力）', cost: 100 },
    { id: 'x2', icon: '🌀', name: '暴击连锁', desc: '暴击后有 30% 概率再爆一次', cost: 100 },
    { id: 'x3', icon: '🏦', name: '星尘银行', desc: '每天首次进入按手头星尘的 2% 发一次利息', cost: 100 },
    { id: 'x4', icon: '🚀', name: '量子跃迁', desc: '跃迁到新星球时保留 30% 星尘', cost: 100 },
    { id: 'x5', icon: '🎲', name: '命运骰子', desc: '买升级有 10% 概率完全免费', cost: 100 },
    { id: 'x6', icon: '♾️', name: '共鸣永动', desc: '共振层数不再随时间衰减', cost: 100 },
    { id: 'x7', icon: '🌱', name: '星章再生', desc: '每天首次进入自动 +5 星章', cost: 100 },
    { id: 'x8', icon: '🧲', name: '宝箱磁铁', desc: '宝箱出现间隔减半、停留时间 +50%', cost: 100 },
    { id: 'x9', icon: '⏱️', name: '时间借贷', desc: '离线收益上限 12h → 48h，离线效率 +25%', cost: 100 },
    { id: 'x10', icon: '👁️', name: '终焉凝视', desc: '全产出 ×1.20，且不再触发爆仓类风险事件', cost: 100 }
  ];
  const spOn = id => !!(state && state.talTree && state.talTree[id]);
  const spCost = () => 100;
  const spProdMul = () => (spOn('x10') ? 1.2 : 1);
  const spOffCapMs = () => (spOn('x9') ? 48 * 3600 * 1000 : 0);
  const spOffRate = () => (spOn('x9') ? 1.25 : 1);
  const bcBuffOn = () => {
    const d = state.bcBuff;
    if (typeof d !== 'string' || !d) return false;
    // 本地日期串是 2026-12-4，服务器给的是 2026-12-04，统一按数字比
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d);
    if (!m) return false;
    const x = new Date();
    return (
      Number(m[1]) === x.getFullYear() &&
      Number(m[2]) === x.getMonth() + 1 &&
      Number(m[3]) === x.getDate()
    );
  };
  // 星域共点前三名的当天点击 +10%
  const bcClickMul = () => (bcBuffOn() ? 1.1 : 1);

  // 特殊天赋购买：不参与 VIP 全解锁，也不走普通天赋扣费规则
  function buySpecialTal(id) {
    const n = SPECIAL_TALS.find(x => x.id === id);
    if (!n || spOn(id)) return false;
    if (!badgeStockSpendTotal(n.cost)) {
      toast('星章不够（合计需要 ' + n.cost + ' 枚）', 2200);
      return false;
    }
    state.talTree[id] = true;
    save(); render();
    return true;
  }

  function buyShopItem(id) {
    const n = MEDAL_SHOP.find(x => x.id === id);
    if (!n || shopOn(id)) return false;
    if (!badgeStockSpendTotal(n.cost)) {
      toast('星章不够（合计需要 ' + n.cost + ' 枚）', 2200);
      return false;
    }
    if (!state.medalShop || typeof state.medalShop !== 'object') state.medalShop = {};
    state.medalShop[id] = true;
    save(); render();
    return true;
  }
  function unlockTalent(id) {
    const n = talNode(id);
    if (!n || talOn(id)) return false;
    if (n.badge > 0 && !badgeStockSpendTotal(n.badge)) {
      toast('星章不够（合计需要 ' + n.badge + ' 枚）', 2200);
      return false;
    }
    state.talTree[id] = true;
    save(); render();
    return true;
  }
  // 天赋点已停用：留个出口，1:1 换成当前星球的星章，老存档不亏
  function convertTp() {
    const have = tpNow();
    if (have <= 0) { toast('没有天赋点可兑换', 2000); return false; }
    badgeStockAdd(state.world, have);
    state.tp = 0;
    save(); render();
    toast('✨ ' + have + ' 天赋点换成 ' + have + ' 星章', 2400);
    renderTalentModal();
    renderGalaxy();
    return true;
  }
  // VIP：解锁全部天赋（永久写进存档）
  function unlockAllTalent() {
    TAL_NODES.forEach(n => { state.talTree[n.id] = true; });
  }

  /* ---- v3 每日签到 / VIP 每日星章 / 星球拍卖 ---- */
  const dayStr = (d) => {
    const x = d || new Date();
    return x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate();
  };
  // 昨日日期串
  function ydayStr() {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    return dayStr(y);
  }
  // 当日所有已解锁星球的产出总和（速率 × 一天）
  function dayAllOutput() {
    let sum = 0;
    if (state.auto && state.auto.rates) {
      for (const k in state.auto.rates) {
        if (num(k) <= Math.max(num(state.world), num(state.maxWorld))) sum += num(state.auto.rates[k]);
      }
    }
    if (sum <= 0) sum = cps();
    return sum * 86400;
  }
  function signinDone() {
    return !!(state.signin && state.signin.last === dayStr());
  }
  // 签到卫星的专属名字池：一眼能看出是签到来的，不和拍卖的重名
  const SIGN_SAT_NAMES = [
    ['星愿星', '🌠'],
    ['晨光星', '🌅'],
    ['微光岛', '🕯️'],
    ['小满星', '🌱'],
    ['晚安星', '🌙']
  ];
  // 连签 7 天的卫星：走拍卖同一套技能池，等级从 1 起（偶尔 2）
  function signinSatAward() {
    if (!state.extraPlanets || typeof state.extraPlanets !== 'object') state.extraPlanets = {};
    const pick = SIGN_SAT_NAMES[Math.floor(Math.random() * SIGN_SAT_NAMES.length)];
    let id = 'sign_' + dayStr() + '_' + Math.floor(Math.random() * 1e6);
    // 极端情况下同一天两个号撞 id，补一个后缀
    while (state.extraPlanets[id]) id += '_x';
    const kinds = SAT_KINDS;
    const skill = {
      kind: kinds[Math.floor(Math.random() * kinds.length)],
      lv: Math.random() < 0.25 ? 2 : 1
    };
    state.extraPlanets[id] = { name: pick[0], emoji: pick[1], skill: skill, at: Date.now() };
    return pick[0];
  }
  function doSignin() {
    if (!state.signin || typeof state.signin !== 'object') state.signin = { last: '', streak: 0 };
    if (signinDone()) { toast('今天已经签过了，明天再来', 2000); return false; }
    state.signin.streak = state.signin.last === ydayStr() ? num(state.signin.streak) + 1 : 1;
    state.signin.last = dayStr();
    // 固定：天赋点 ×2
    state.tp = tpNow() + 2;
    // 星尘 × 当日所有星球总产出的 5%
    const bonus = Math.round(dayAllOutput() * 0.05);
    if (bonus > 0) { state.dust += bonus; state.total += bonus; }
    // 星章 ×1，进入当前选中星球
    badgeStockAdd(state.world, 1);
    // 加速券
    if (!state.tickets || typeof state.tickets !== 'object') state.tickets = { exp: 0, drone: 0, auto: 0 };
    state.tickets.exp = num(state.tickets.exp) + 1;
    state.tickets.drone = num(state.tickets.drone) + 1;
    let extra = '';
    // 连续第 7 天额外
    if (state.signin.streak > 0 && state.signin.streak % 7 === 0) {
      badgeStockAdd(state.world, 5);
      state.tickets.auto = num(state.tickets.auto) + 1;
      // 连签 7 天再送一颗「签到卫星」：和拍卖卫星同一套技能池，按卫星处理
      const sat = signinSatAward();
      extra = ' · 连签 7 天：星章 +5、自动收集券 +1' + (sat ? '、卫星「' + sat + '」' : '');
    }
    save(); render();
    toast('✅ 签到成功：天赋点 +2 · 星章 +1 · 星尘 +' + fmt(bonus) + extra, 3200);
    return true;
  }
  // VIP 每日 30 星章：进入游戏/签到时补发到当前选中星球，每天一次
  function vipDaily() {
    if (!isVip()) return;
    const today = dayStr();
    if (state.vipDay === today) return;
    state.vipDay = today;
    badgeStockAdd(state.world, 30);
    // 金曜星卫星的祭坛星章：每天随 VIP 一起发，单独入账
    if (goldSatOn()) badgeStockAdd(GOLD_KEY, 2);
    save();
    toast(
      '⭐ VIP 每日星章 +30（已存入当前星球）' + (goldSatOn() ? ' · 金曜星星章 +2' : ''),
      2600
    );
  }
  // 特殊天赋的每日结算：星章再生 +5、星尘银行 2% 利息
  function spDaily() {
    const today = dayStr();
    if (state.spDay === today) return;
    state.spDay = today;
    const msg = [];
    if (spOn('x7')) { badgeStockAdd(state.world, 5); msg.push('星章 +5'); }
    if (spOn('x3')) {
      const it = Math.floor((Number(state.dust) || 0) * 0.02);
      if (it > 0) {
        state.dust += it;
        state.total += it;
        if (state.pdata[state.world]) state.pdata[state.world].total = state.total;
        msg.push('利息 +' + fmt(it));
      }
    }
    if (msg.length) {
      save();
      toast('🌱 特殊天赋结算：' + msg.join(' · '), 2600);
    }
  }

  // VIP 会员签到：每天一次手动领取，和自动发放的每日星章分开
  function vipSignDone() {
    return !!(isVip() && state.vipSignDay === dayStr());
  }
  function doVipSignin() {
    if (!isVip()) { toast('会员签到只对 VIP 开放', 2200); return false; }
    if (vipSignDone()) { toast('今天已经领过了，明天再来', 2000); return false; }
    const today = dayStr();
    state.vipSignStreak = state.vipSignLast === ydayStr() ? num(state.vipSignStreak) + 1 : 1;
    state.vipSignLast = today;
    state.vipSignDay = today;
    // 会员签到：直接给 20 星章，落到他当前在玩的星球（通常是最后解锁那颗）
    badgeStockAdd(state.world, 20);
    const bonus = Math.round(dayAllOutput() * 0.02);
    if (bonus > 0) { state.dust += bonus; state.total += bonus; }
    if (!state.tickets || typeof state.tickets !== 'object') state.tickets = { exp: 0, drone: 0, auto: 0 };
    state.tickets.drone = num(state.tickets.drone) + 1;
    let potion = '';
    if (window.DDX && typeof window.DDX.grantPotion === 'function') {
      try { potion = window.DDX.grantPotion() || ''; } catch (_) {}
    }
    let extra = '';
    if (state.vipSignStreak > 0 && state.vipSignStreak % 7 === 0) {
      badgeStockAdd(state.world, 10);
      extra = ' · 连签 7 天：星章 +10';
    }
    save();
    render();
    toast(
      '👑 会员签到：星章 +20 · 星尘 +' + fmt(bonus) +
      (potion ? ' · 药水「' + potion + '」' : '') + extra,
      3200
    );
    renderVipModal();
    return true;
  }

  /* ---- VIP 只由作者发放 ----
     玩家和管理员都没有自助开通入口：作者在作者后台（或 VIP 面板）生成激活码，
     激活码用内置密钥签名，改天数、改日期都会验证失败。 */
  const VIP_SECRET = 'chenan-2026-vip-9f3a';
  function vipHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6);
  }
  const vipExpDay = (d) => {
    const x = d || new Date();
    return x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate();
  };
  // 作者生成：默认有效期 10 年，码里只带天数
  function makeVipCode(days) {
    const d = Math.max(1, Math.min(3650, Math.floor(num(days) || 30)));
    const payload = d + '-' + vipExpDay(new Date(Date.now() + 3650 * 86400000));
    return 'VIP-' + payload + '-' + vipHash(payload + VIP_SECRET);
  }
  // 玩家输入激活码：格式 / 签名 / 有效期三重校验
  function redeemVipCode(raw) {
    const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    const m = /^VIP-(\d{1,4})-(\d{8})-([0-9A-Z]{6})$/.exec(s);
    if (!m) return { ok: false, why: '激活码格式不对' };
    const days = Number(m[1]);
    const expDay = Number(m[2]);
    if (vipHash(days + '-' + expDay + VIP_SECRET) !== m[3]) return { ok: false, why: '激活码无效' };
    if (vipExpDay() > expDay) return { ok: false, why: '激活码已过期' };
    if (days < 1 || days > 3650) return { ok: false, why: '激活码无效' };
    applyVip(days);
    return { ok: true, days };
  }
  // 只有作者能直接给自己开通（后台用），界面上不暴露给管理员
  function vipIsAuthor() {
    try {
      return !!(window.Cloud && typeof window.Cloud.role === 'function' && window.Cloud.role() === 'author');
    } catch (e) {
      return false;
    }
  }

  function applyVip(days) {
    const d = Math.max(1, Math.floor(num(days) || 30));
    state.vip = Math.max(Date.now(), num(state.vip)) + d * 86400000;
    unlockAllTalent();
    // VIP 权益 3：金曜星卫星（全星系 ×GOLD_SAT_RATE）+ 祭坛
    if (!state.extraPlanets || typeof state.extraPlanets !== 'object') state.extraPlanets = {};
    if (!state.extraPlanets.gold) {
      state.extraPlanets.gold = {
        name: '金曜星',
        emoji: '🌟',
        rate: Math.max(1000000, Math.round(cps() * 100)),
        at: Date.now(),
        gold: true
      };
    }
    vipDaily();
    save(); render();
    return state.vip;
  }
  // 加速券：exp = 宠物探索 30 分钟，drone = 无人机 30 分钟，auto = 自动收集 1 小时
  function useTicket(kind) {
    if (!state.tickets || typeof state.tickets !== 'object') return false;
    if (!state.boost || typeof state.boost !== 'object') state.boost = { droneUntil: 0, autoUntil: 0 };
    const n = num(state.tickets[kind]);
    if (n <= 0) { toast('没有这种加速券', 1800); return false; }
    state.tickets[kind] = n - 1;
    const now = Date.now();
    if (kind === 'exp') {
      const exps = (state.pets && state.pets.exps) || [];
      let hit = 0;
      exps.forEach(e => {
        if (e && e.endsAt > now) { e.endsAt = Math.max(now + 1000, e.endsAt - 30 * 60000); hit += 1; }
      });
      toast(hit ? '宠物探索时间缩短 30 分钟' : '现在没有进行中的探索', 2200);
    } else if (kind === 'drone') {
      state.boost.droneUntil = Math.max(now, num(state.boost.droneUntil)) + 30 * 60000;
      toast('无人机加速 30 分钟', 2200);
    } else if (kind === 'auto') {
      state.boost.autoUntil = Math.max(now, num(state.boost.autoUntil)) + 60 * 60000;
      toast('自动收集加速 1 小时', 2200);
    }
    save(); render();
    return true;
  }

  /* ---- 卫星技能：每颗卫星只有「一种功能」，同类只取最高、不叠加 ----
     以前卫星是「成交那一刻把产出 ×30 冻死」：花 1000 星尘拍一颗，
     从此每秒白拿 30 倍产出，随便点点就通关了，难度直接没了。
     现在改成一条单一加成：8 种功能里随机一种，Lv.1/2/3 三档，倍率封顶。
     同类再来一颗只取最高的那颗，所以拍满 8 颗也不会叠成天文数字。 */
  const SAT_SKILLS = {
    click: { name: '点击强化', icon: '👆', vals: [0.25, 0.4, 0.6], desc: v => '点击力 +' + Math.round(v * 100) + '%' },
    cps: { name: '星尘涌动', icon: '🌊', vals: [0.08, 0.14, 0.22], desc: v => '总产出 +' + Math.round(v * 100) + '%' },
    crit: { name: '精准打击', icon: '🎯', vals: [0.02, 0.04, 0.06], desc: v => '暴击率 +' + Math.round(v * 100) + '%' },
    explore: { name: '远征指南', icon: '🧭', vals: [0.2, 0.35, 0.55], desc: v => '探索收益 +' + Math.round(v * 100) + '%' },
    power: { name: '羁绊光环', icon: '💞', vals: [0.2, 0.35, 0.5], desc: v => '宠物战力 +' + Math.round(v * 100) + '%' },
    offline: { name: '长夜守望', icon: '🌙', vals: [0.15, 0.25, 0.4], desc: v => '离线收益 +' + Math.round(v * 100) + '%' },
    collect: { name: '自动收集', icon: '♻️', vals: [0.08, 0.12, 0.18], desc: v => '每秒额外 + 总产出的 ' + Math.round(v * 100) + '%' },
    reso: { name: '共振调谐', icon: '🎚️', vals: [0.15, 0.25, 0.4], desc: v => '共振增益 +' + Math.round(v * 100) + '%' }
  };
  const SAT_KINDS = Object.keys(SAT_SKILLS);
  function satSkillOf(e) {
    if (!e || !e.skill || !SAT_SKILLS[e.skill.kind]) return null;
    const def = SAT_SKILLS[e.skill.kind];
    const lv = clamp(Math.floor(num(e.skill.lv) || 1), 1, 3);
    return { kind: e.skill.kind, def: def, lv: lv, val: def.vals[lv - 1] };
  }
  // 技能的一句人话，星图 / 拍卖面板共用
  function satSkillText(e) {
    const s = satSkillOf(e);
    return s ? s.def.icon + ' ' + s.def.name + ' Lv.' + s.lv + ' · ' + s.def.desc(s.val) : '技能待觉醒';
  }
  // 同类只取最高：8 颗全抽到「总产出」也最多 +22%，不会叠成 176%
  function satBest(kind) {
    const m = state.extraPlanets;
    if (!m || typeof m !== 'object') return 0;
    let best = 0;
    for (const k in m) {
      const s = satSkillOf(m[k]);
      if (s && s.kind === kind && s.val > best) best = s.val;
    }
    return best;
  }
  // 用 id 做稳定哈希：同一颗卫星每次读档都是同一个技能，不会刷新一下就换
  function satHash(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) h = ((h ^ s.charCodeAt(i)) * 16777619) >>> 0;
    return h;
  }
  function satRollStable(id) {
    const h = satHash(id);
    return { kind: SAT_KINDS[h % SAT_KINDS.length], lv: 1 + (h % 3) };
  }
  // 拍卖成交时掷技能：成交价明显高于常规价（抢得越猛）档位越好
  function satRollByPrice(price) {
    const h = satHash(price + '_' + Math.random());
    const hi = num(price) >= Math.max(1000, Math.round(cps() * 120));
    const r = Math.random();
    let lv;
    if (hi) lv = r < 0.5 ? 3 : 2;
    else lv = r < 0.18 ? 3 : r < 0.5 ? 2 : 1;
    return { kind: SAT_KINDS[h % SAT_KINDS.length], lv: lv };
  }
  // 老存档迁移：以前只有 rate（冻结的 ×30 产出），按 id 补一个稳定技能并丢掉 rate
  function migrateSatSkills() {
    const m = state.extraPlanets;
    if (!m || typeof m !== 'object') return;
    let ch = false;
    for (const k in m) {
      const e = m[k];
      if (!e || typeof e !== 'object') continue;
      if (!satSkillOf(e)) {
        e.skill = satRollStable(k);
        ch = true;
      }
      if (e.rate != null) {
        delete e.rate;
        ch = true;
      }
    }
    if (ch) save();
  }

  /* ---- v3 星球拍卖：每天随机两颗，星尘出价，最高价保持 1 小时无人加价成交 ---- */
  const AUCTION_NAMES = [
    ['曜石星', '🪨'], ['流金海', '🌊'], ['霜语星', '❄️'], ['赤焰星', '🔥'],
    ['幻光星', '💫'], ['静默星', '🌑'], ['青岚星', '🍃'], ['熔核星', '🌋'],
    ['星尘岛', '🏝️'], ['极昼星', '☀️'], ['长夜星', '🌙'], ['碎晶星', '💎']
  ];
  // 拍卖场次按「每天中午 12:00」换新（和服务器 _auction_day 一致）：
  // 12 点之后算当天，12 点之前仍算前一天，晚上出的价不会在零点被吞掉
  function auctionDayKey() {
    // 和服务器 day 字段同格式（带前导零），断网回退离线场时不会误判成换场
    const x = new Date(Date.now() - 12 * 3600 * 1000);
    const p2 = n => (n < 10 ? '0' : '') + n;
    return x.getFullYear() + '-' + p2(x.getMonth() + 1) + '-' + p2(x.getDate());
  }
  function auctionPick(n, exclude) {
    const ex = {};
    (exclude || []).forEach(function (nm) { ex[nm] = true; });
    const pool = AUCTION_NAMES.filter(function (x) { return !ex[x[0]]; });
    const out = [];
    for (let k = 0; k < n && pool.length; k++) {
      const idx = Math.floor(Math.random() * pool.length);
      const it = pool.splice(idx, 1)[0];
      out.push({
        id: 'au' + Date.now() + '_' + k + '_' + Math.random().toString(36).slice(2, 6),
        name: it[0], emoji: it[1], price: 0, lastBid: 0, bidder: '', settled: false
      });
    }
    return out;
  }
  function ensureAuction() {
    if (!state.auction || typeof state.auction !== 'object') state.auction = { day: '', list: [] };
    if (!state.extraPlanets || typeof state.extraPlanets !== 'object') state.extraPlanets = {};
    const today = auctionDayKey();
    const listOk = Array.isArray(state.auction.list) && state.auction.list.length === 2;
    if (state.auction.day !== today) {
      // 换场刷新拍品时，保留还没成交的最高价：1 小时保护期不能被换场吞掉，
      // 否则玩家 23:30 出的价过了半小时就凭空消失（星尘不退、星球也不给）。
      const prev = listOk ? state.auction.list : [];
      const keep = prev.filter(function (it) {
        return it && !it.settled && it.bidder === 'me' && num(it.lastBid) > 0;
      }).slice(0, 2);
      const fresh = auctionPick(2 - keep.length, keep.map(function (it) { return it.name; }));
      state.auction.day = today;
      state.auction.list = keep.concat(fresh).slice(0, 2);
    } else if (!listOk) {
      state.auction.list = auctionPick(2);
    }
  }
  /* ---- 拍卖网络态：登录后走服务器，全服同一场 ----
     老版本每台手机自己随机生成两颗拍品，所以你和朋友各拍各的、互相看不见。
     现在拍品、价格、最高出价人、1 小时保护期都由服务器算，大家看的是同一份；
     没登录 / 离线时才退回本机随机（只影响自己，界面会写清楚）。 */
  const auctionNet = {
    on: false,      // 是否拿到了服务器的数据
    day: '',
    items: [],
    won: [],
    at: 0,          // 上次拉取时间
    busyPull: false,
    busyBid: false
  };
  function auctionCloudOk() {
    return !!(window.Cloud && window.Cloud.auction && window.Cloud.logged);
  }
  function auctionAward(it) {
    if (!it || !it.id) return;
    if (!state.extraPlanets || typeof state.extraPlanets !== 'object') state.extraPlanets = {};
    if (state.extraPlanets[it.id]) return;
    // 技能以服务器给的为准（全服同一颗卫星属性一致）；老数据没有就按 id 稳定补一个
    const sk =
      it.skill && SAT_SKILLS[it.skill.kind]
        ? { kind: it.skill.kind, lv: clamp(Math.floor(num(it.skill.lv) || 1), 1, 3) }
        : satRollStable(it.id);
    state.extraPlanets[it.id] = {
      name: it.name,
      emoji: it.emoji,
      skill: sk,
      at: Date.now()
    };
    toast('🏆 拍卖成交：' + it.name + ' · ' + satSkillText(state.extraPlanets[it.id]), 3400);
    save();
  }
  // 成交的星球：先在服务器标记领取，再进本机 extraPlanets（同一 id 不会翻倍）
  async function auctionClaimWon() {
    const list = auctionNet.won || [];
    for (let k = 0; k < list.length; k++) {
      const it = list[k];
      if (!it || !it.id) continue;
      if (!state.extraPlanets || !state.extraPlanets[it.id]) {
        try {
          if (window.Cloud && window.Cloud.auction) await window.Cloud.auction.claim(it.id);
        } catch (e) {}
        auctionAward(it);
      }
    }
  }
  async function auctionPull(force) {
    if (!auctionCloudOk()) {
      auctionNet.on = false;
      return;
    }
    if (auctionNet.busyPull) return;
    if (!force && Date.now() - auctionNet.at < 4000) return;
    auctionNet.busyPull = true;
    auctionNet.at = Date.now();
    try {
      const res = await window.Cloud.auction.list();
      if (res && res.ok && Array.isArray(res.items)) {
        auctionNet.on = true;
        auctionNet.day = res.day || '';
        auctionNet.items = res.items;
        auctionNet.won = Array.isArray(res.won) ? res.won : [];
        // 留一份在本机存档里：断网时也能看到最后的价格
        state.auction = {
          day: auctionNet.day,
          list: res.items.map(it => ({
            id: it.id,
            name: it.name,
            emoji: it.emoji,
            price: num(it.price),
            lastBid: it.mine ? Date.now() - Math.max(0, num(it.leftMs)) : 0,
            bidder: it.mine ? 'me' : it.bidder || '',
            settled: !!it.settled
          }))
        };
        auctionClaimWon();
        const m = gxEl('auctionModal');
        if (m && !m.classList.contains('hidden')) renderAuctionModal();
      } else {
        auctionNet.on = false;
      }
    } catch (e) {
      auctionNet.on = false;
    }
    auctionNet.busyPull = false;
  }
  // 界面上的一行（服务器 / 本机两种来源统一成同一个形状）
  function auctionRows() {
    if (auctionNet.on && auctionNet.items.length) {
      return auctionNet.items.map(it => ({
        id: it.id,
        name: it.name,
        emoji: it.emoji,
        skill: it.skill && SAT_SKILLS[it.skill.kind] ? it.skill : satRollStable(it.id),
        price: num(it.price),
        next: Math.max(1000, num(it.next)),
        mine: !!it.mine,
        settled: !!it.settled,
        won: !!it.won,
        leftMs: num(it.leftMs),
        bidderName: it.bidder || '',
        cloud: true
      }));
    }
    ensureAuction();
    const now = Date.now();
    return state.auction.list.map(it => ({
      id: it.id,
      name: it.name,
      emoji: it.emoji,
      skill: satRollStable(it.id),
      price: num(it.price),
      next: it.price > 0 ? Math.ceil(it.price * 1.1) : Math.max(1000, Math.round(cps() * 60)),
      mine: it.bidder === 'me',
      settled: !!it.settled,
      won: !!it.settled,
      leftMs:
        it.bidder === 'me' && it.lastBid > 0 && !it.settled
          ? Math.max(0, 3600000 - (now - it.lastBid))
          : 0,
      bidderName: it.bidder === 'me' ? '你' : it.price > 0 ? '其他人' : '',
      cloud: false
    }));
  }
  function auctionStep() {
    // 走服务器时结算交给服务器，本机不再自己判成交
    if (auctionNet.on) return;
    ensureAuction();
    const now = Date.now();
    let changed = false;
    state.auction.list.forEach(it => {
      if (!it || it.settled) return;
      if (it.bidder === 'me' && it.lastBid > 0 && now - it.lastBid >= 3600000) {
        it.settled = true;
        changed = true;
        const sk = it.skill && SAT_SKILLS[it.skill.kind]
          ? { kind: it.skill.kind, lv: clamp(Math.floor(num(it.skill.lv) || 1), 1, 3) }
          : satRollStable(it.id);
        state.extraPlanets[it.id] = {
          name: it.name,
          emoji: it.emoji,
          skill: sk,
          at: now
        };
        toast('🏆 拍卖成交：' + it.name + ' · ' + satSkillText(state.extraPlanets[it.id]), 3400);
      }
    });
    if (changed) save();
  }
  async function auctionBid(idx) {
    const rows = auctionRows();
    const it = rows[idx];
    if (!it || it.settled) return false;
    if (it.mine) {
      toast('你已经是最高价了，等 1 小时无人加价就成交', 2400);
      return false;
    }
    const next = it.next;
    if (num(state.dust) < next) {
      toast('星尘不够，需要 ' + fmt(next), 2200);
      return false;
    }
    if (it.cloud) {
      if (auctionNet.busyBid) return false;
      auctionNet.busyBid = true;
      let res = null;
      try {
        res = await window.Cloud.auction.bid(it.id, next);
      } catch (e) {}
      auctionNet.busyBid = false;
      if (!res || !res.ok) {
        toast((res && res.reason) || '出价失败，刷新一下看看现在多少钱', 2800);
        auctionPull(true);
        return false;
      }
      state.dust -= num(res.price) || next;
      toast('已出价 ' + fmt(num(res.price) || next) + ' 星尘 · 保持 1 小时无人加价即成交', 2600);
      save();
      render();
      auctionPull(true);
      return true;
    }
    state.dust -= next;
    const raw = state.auction.list[idx];
    raw.price = next;
    raw.bidder = 'me';
    raw.lastBid = Date.now();
    save();
    render();
    toast('已出价 ' + fmt(next) + ' 星尘 · 保持 1 小时无人加价即成交', 2600);
    renderAuctionModal();
    return true;
  }
  const talentProdMul = () => 1 + 0.08 * num(state.tal && state.tal.prod);
  const talentClickMul = () => 1 + 0.15 * num(state.tal && state.tal.click);
  const talentOfflineMul = () => 1 + 0.06 * num(state.tal && state.tal.offline);
  const lawCpsMul = () => {
    if (!isU2()) return 1;
    const l = lawId();
    let m = 1;
    if (l === 'gravity') m = 3;
    else if (l === 'entropy') m = 3.5;
    else if (l === 'mirror') m = 2.6;
    else if (l === 'negentropy') m = 0.8;
    else if (l === 'colony') m = 1.2;
    else if (l === 'tide') m = tideMul();
    return m * colonyMul();
  };
  const lawClickMul = () => (lawId() === 'gravity' ? 0.4 : 1);

  /* ===================== 第二宇宙：坍缩核心 =====================
     第二宇宙不再有商店，也不再有「升级 / 资产 / 股市 / 身份购买」。
     规则只有三条，一眼能看懂：

       1. 点星球，或者挂着等 → 质量灌进核心
       2. 质量攒满一池 → 核心坍缩：层数 +1，下一层更贵，但每层产出翻倍
       3. 层数就是身份：坍缩到第 N 层，自动升到第 N 个身份

     质量从 1e15 起算，所以界面上天生就是「京」级的数字。
     星尘还在，但只用来养宠物（质量换成一点零头）。 */

  const U2_UNIT = 1e16; // 1 京 = 1e16：第二宇宙的数字天生就是京级
  /* 六颗法则星球各有各的脾气，参数表按世界序号取：
       引力星  点得更狠
       熵增星  自动更快
       潮汐星  门槛更低
       镜像星  门槛最低、自动最慢
       逆熵星  层数越高自动越快
       殖民星  宠物加成翻倍 */
  const U2_TUNING = [
    { rate: 1, click: 1.7, need: 1, pet: 1, ramp: 0 },
    { rate: 1.45, click: 1, need: 1, pet: 1, ramp: 0 },
    { rate: 1, click: 1, need: 0.8, pet: 1, ramp: 0 },
    { rate: 0.8, click: 1, need: 0.55, pet: 1, ramp: 0 },
    { rate: 1, click: 1, need: 1, pet: 1, ramp: 0.1 },
    { rate: 0.9, click: 1, need: 1, pet: 2, ramp: 0 }
  ];
  const u2Tune = () => U2_TUNING[clamp(state.world - UNI2_FIRST, 0, 5)] || U2_TUNING[0];

  /* 一颗星要坍缩 9 层，一层 = 一个身份。
     第 1 层要 150 京，之后每层需求 ×2.2、自动引力 ×2.05：
     每层耗时只比上一层多 7%，第 1 层约两分半，挂满一颗星半小时左右。
     点击一次只值 0.22 秒的自动量 —— 手速再快也就 2~3 倍，
     想靠连点通关是点不完的，只能省一部分时间。 */
  const U2_NEED0 = 150;
  const U2_NEED_MUL = 2.2;
  const U2_RATE0 = 1;
  const U2_RATE_MUL = 2.05;
  const U2_SURGE = 2.4; // 每坍缩一层的展示倍率
  const U2_CLICK_TAU = 0.22; // 点一下 = 0.22 秒的自动质量

  function u2State() {
    if (!state.u2 || typeof state.u2 !== 'object') state.u2 = {};
    const U = state.u2;
    U.mass = num(U.mass) || 0;
    U.layers = Math.max(0, Math.floor(num(U.layers) || 0));
    U.peak = Math.max(0, num(U.peak) || 0);
    return U;
  }
  const u2Layer = () => (isU2() ? u2State().layers : 0);

  /* 宠物套路：每只养过的宠物按「槽位」给一条不同的引力特性，
     等级越高越强。槽位是宠物 id 的最后一个数字（w0s2 → s2）：
       s0 引力蛹 → 自动质量流速
       s1 吸积兽 → 点击质量
       s2 潮汐灵 → 星尘抽取
       s3 镜面兽 → 降低下一层门槛
     两条上限都卡住，免得十只满级宠物直接把宇宙点穿。 */
  function u2PetBonus() {
    const b = { rate: 0, click: 0, dust: 0, need: 0 };
    if (!isU2()) return b;
    const owned = state.pets && state.pets.owned;
    if (!owned) return b;
    for (const id in owned) {
      const lv = num(owned[id] && owned[id].lv) || 0;
      if (lv <= 0) continue;
      const per = lv * 0.03;
      const slot = id.slice(-1);
      if (slot === '0') b.rate += per;
      else if (slot === '1') b.click += per;
      else if (slot === '2') b.dust += per;
      else b.need += per;
    }
    b.rate = Math.min(2, b.rate);
    b.click = Math.min(2, b.click);
    b.dust = Math.min(1, b.dust);
    b.need = Math.min(0.6, b.need);
    return b;
  }
  const u2PetRate = () => 1 + u2PetBonus().rate;
  const u2PetClick = () => 1 + u2PetBonus().click;
  const u2PetDust = () => 1 + u2PetBonus().dust;
  const u2PetNeed = () => 1 - u2PetBonus().need;

  // 下一层需要多少质量（宠物 s3 会压低门槛）
  const u2NeedMass = () =>
    U2_UNIT * U2_NEED0 * Math.pow(U2_NEED_MUL, u2Layer()) * u2PetNeed() * u2Tune().need;
  // 每秒自动灌多少质量（宠物 s0 加速；逆熵星随层数再加速）
  const u2Rate = () =>
    U2_UNIT *
    U2_RATE0 *
    Math.pow(U2_RATE_MUL, u2Layer()) *
    u2PetRate() *
    u2Tune().rate *
    (1 + u2Tune().ramp * u2Layer());
  // 点一下灌多少：只有 0.22 秒的自动量。点击是「帮一把」，不是「按键通关」。
  // 自动产出里抽 1% 当星尘（注释里的「养宠物」比例）；之前只调用没定义，第二宇宙会崩
  const u2DustRatio = () => 0.01;
  const u2ClickMass = () => u2Rate() * U2_CLICK_TAU * u2PetClick() * u2Tune().click;
  // 展示用：坍缩带来的全产出倍率
  const u2Mul = () => (isU2() ? Math.pow(U2_SURGE, u2Layer()) : 1);
  const u2Fill = () => {
    const U = u2State();
    return clamp(U.mass / Math.max(1, u2NeedMass()), 0, 1);
  };

  // 预计还要多久（秒）：当前层剩余 + 之后每层，按需求/引力的增速折算
  function u2Eta() {
    if (!isU2()) return 0;
    const cap = W().ranks.length;
    const U = u2State();
    if (U.layers >= cap) return 0;
    const cur = u2NeedMass() / Math.max(1, u2Rate()); // 这一层整层的秒数
    const rest = Math.max(0, u2NeedMass() - U.mass) / Math.max(1, u2Rate());
    const q = U2_NEED_MUL / U2_RATE_MUL; // 每层比上一层多熬 7%
    let sum = rest;
    for (let k = 1; k <= cap - 1 - U.layers; k++) sum += cur * Math.pow(q, k);
    return sum;
  }

  // 往质量池里灌 mass；灌满了就连着坍缩
  function u2Grow(mass) {
    if (!isU2() || !(mass > 0)) return 0;
    const U = u2State();
    U.mass += mass;
    if (isHole(state.world)) holeAddTotal(state.world, mass);
    let collapsed = 0;
    let guard = 0;
    while (U.layers < W().ranks.length && U.mass >= u2NeedMass() && guard++ < 40) {
      U.mass -= u2NeedMass();
      U.layers += 1;
      U.peak = Math.max(U.peak, U.layers);
      collapsed += 1;
      try {
        scene.kickIt();
      } catch (e) {}
      spawnConfetti(Math.min(60, 12 + U.layers * 4));
      if (window.DDFX) {
        try {
          DDFX.ring(
            (el.stage && el.stage.clientWidth) / 2 || 0,
            (el.stage && el.stage.clientHeight) / 2 || 0,
            '#9d8cff'
          );
        } catch (e) {}
      }
    }
    if (collapsed > 0) {
      const cap = W().ranks.length;
      toast(
        '🌌 坍缩 ' +
          collapsed +
          ' 层 → 第 ' +
          U.layers +
          '/' +
          cap +
          ' 层' +
          (U.layers >= cap ? '\n这颗星已经被压成奇点' : '\n自动引力 ×' + u2Mul().toFixed(1)),
        2600
      );
      checkRanks();
      save();
    }
    return collapsed;
  }

  /* ===================== 宇宙织机（第二宇宙四流） =====================
     第一宇宙玩的是「攒」，第二宇宙玩的是「配」。
     四流：星尘(dust) → 暗物质(dm) → 反物质(am) → 奇点(frag)。
     每过一级放大 LOOM_RATIO 倍，所以数字天然按 3 个数量级一层往上翻。

     两条铁律：
       1. 转化器只吃「星尘的自动产出」，绝不动玩家钱包里已经攒下的星尘，
          否则升错设施就会连升级都买不起，直接死锁。
       2. 暗物质/反物质有仓储上限。上游速率 > 下游速率，仓库迟早满，
          满了上游停摆、白白浪费产能 —— 玩家必须自己把三级速率对齐。
     星尘不设硬上限，只在上限之上打损耗折扣，避免卡死。 */

  const LOOM_RATIO = 1000;
  const LOOM_EAT = 0.8; // 最多拿自动产出的 80% 去转化，留 20% 进钱包

  function loomState() {
    if (!state.loom || typeof state.loom !== 'object')
      state.loom = { dm: 0, am: 0, frag: 0, born: 0, peak: 0 };
    const L = state.loom;
    L.dm = num(L.dm) || 0;
    L.am = num(L.am) || 0;
    L.frag = num(L.frag) || 0;
    return L;
  }
  const loomScale = () => (isU2() ? W().gain : 0);
  const loomLv = id => (isU2() ? num(state.levels && state.levels[id]) : 0);

  // 各级设施的「每秒转化单位数」。
  // 基准 U = 星球规模 ×20：玩家把 cps 从 0 拉到满级（约 10^7 × gain）时，
  // 需要的设施等级刚好从 0 走到 400~500，配平梯度落在一个能操作的范围里。
  const loomUnit = () => loomScale() * 20;
  const loomEff = () => 1 + 0.12 * loomLv('u8'); // 全链效率：每级 +12%
  const loomConv = k => {
    const lv = loomLv('u' + (1 + k)); // u2/u3/u4 = 凝聚器/湮灭环/奇点炉
    return lv * loomUnit() * loomEff();
  };
  // 奇点炉吃 2 个反物质才出 1 个奇点，越往后越稀有
  const LOOM_OUT = [1, 1, 0.5];

  // 仓储：u6/u7 是暗物质仓、反物质仓（u5 是溢流阀，不是仓库）。
  // 每级容量 = 该级转化设施 300 秒的产量，刚好够「配平后不溢出」。
  const loomCap = k => {
    const lv = loomLv('u' + (5 + k)); // k=1 → u6 暗物质仓，k=2 → u7 反物质仓
    return Math.max(0, lv * loomUnit() * 300);
  };
  // 溢流阀：能拿多少自动产出去转化（80% 起，每级 +0.2%，封顶 98%）
  const loomEat = () =>
    Math.min(0.98, LOOM_EAT + 0.002 * loomLv('u5'));

  /* 每秒结算一次（由主循环按 dt 调用）。
     顺序从下游往上算：先把下游能力算出来，再决定上游能走多少，
     这样溢出/空转都能被如实反映。 */
  function loomFlow(dt) {
    if (!isU2()) return null;
    const L = loomState();
    const s = loomScale();
    const cap1 = loomCap(1); // 暗物质仓
    const cap2 = loomCap(2); // 反物质仓
    const conv1 = loomConv(0); // 星尘 → 暗物质
    const conv2 = loomConv(1); // 暗物质 → 反物质
    const conv3 = loomConv(2); // 反物质 → 奇点

    // 1. 星尘 → 暗物质：受「可转化比例」和「暗物质仓剩余」双重限制
    const dustRate = cps();
    const dustAvail = Math.min(dustRate * loomEat(), Math.max(0, cap1 - L.dm) * LOOM_RATIO / dt);
    let c1 = Math.min(conv1, dustAvail / LOOM_RATIO);
    c1 = Math.max(0, Math.min(c1, (cap1 - L.dm) / dt));
    const dustUsed = c1 * LOOM_RATIO * dt;
    L.dm += c1 * dt;

    // 2. 暗物质 → 反物质：受暗物质存量和反物质仓剩余限制
    let c2 = Math.min(conv2, L.dm / dt, Math.max(0, cap2 - L.am) / dt);
    c2 = Math.max(0, c2);
    L.dm -= c2 * dt;
    L.am += c2 * dt;

    // 3. 反物质 → 奇点：无上限，只看存量
    let c3 = Math.max(0, Math.min(conv3, L.am / (dt * LOOM_OUT[2])));
    L.am -= c3 * dt * LOOM_OUT[2];
    L.frag += c3 * dt;

    const flow = {
      conv1: c1,
      conv2: c2,
      conv3: c3,
      // 每秒等效星尘吞吐：三级一起折算，身份就看这个
      power: c3 * LOOM_RATIO ** 3 + c2 * LOOM_RATIO ** 2 + c1 * LOOM_RATIO,
      dustUsed: dustUsed,
      dustRate: dustRate,
      eat: loomEat(),
      cap1: cap1,
      cap2: cap2
    };
    // 记历史最高吞吐（身份判定用，掉了不算失败）
    if (flow.power > (L.peak || 0)) L.peak = flow.power;
    return flow;
  }

  // 当前（缓存）吞吐，渲染和身份判定都读它
  let loomLast = null;
  const loomPower = () => (isU2() ? num(loomState().peak) : 0);

  /* ---- 扩展包（expand.js）的外部乘区 ----
     圣遗物、异能伙伴、星球特性（日冕 / 金库）都只做乘区，
     不写进基础公式；没加载 expand.js 时全部返回 1，老玩法一点不受影响。 */
  const extMul = k => {
    if (!window.DDX || typeof window.DDX.mul !== 'function') return 1;
    try {
      const m = window.DDX.mul();
      const v = m ? Number(m[k]) : 1;
      return v > 0 && isFinite(v) ? v : 1;
    } catch (e) {
      return 1;
    }
  };

  const cps = () =>
    sumUp('cps') *
    (1 + sumUp('mult')) *
    W().gain *
    (1 + state.rank * RANK_CPS) *
    resoMult() *
    sysMult() *
    buffCps() *
    lawCpsMul() *
    talentProdMul() *
    talBaseMul() *
    nebMul() *
    mechMul() *
    cpsMulUp() *
    (1 + satBest('cps')) *
    goldSatMul() *
    goldProdMul() *
    extMul('cps') *
    skyMul('cps') *
    shopProdMul() *
    spProdMul() *
    holeMul();

  // 第二宇宙专属：奇点升级是乘算（×1.04^n），第一宇宙恒为 1。
  // 放在 cps() 的乘区末尾，和法则/天赋叠加，不会破坏第一宇宙任何公式。
  const cpsMulUp = () => (isU2() ? Math.pow(1.04, loomLv('u9')) : 1);

  /* ---- 第 9、10 颗星球专属玩法 ----
     星云星球「星云涌动」：星云值随时间与点击积攒，满 100 手动释放，
       18 秒内全产出 ×2.6；涌动期间不再积攒，结束后从 0 开始。
     永恒星球「永恒回响」：每次点击叠 1 层回响（最多 12 层），
       满层后下一次点击引爆：点击收益 ×（1 + 0.35 × 12）并清零。 */
  /* ---- 金曜星祭坛：卫星的独立升级面板（用金曜星自己的星章） ----
     规则：总产量 +15% / 宠物探索速度 +15%，价格从 5 星章起，每级 +1（5、6、7、8…）；
     皮卡丘一次性 30 星章。全部走 badgeStock(10)，和主线星章的库存互不挪用。 */
  // 拥有金曜星卫星 = 整个星系总产出 ×GOLD_SAT_RATE（不是某颗星球的事）
  function goldSatOn() {
    return !!(state && state.extraPlanets && state.extraPlanets.gold);
  }
  function goldSatMul() {
    return goldSatOn() ? GOLD_SAT_RATE : 1;
  }
  const GOLD_PROD_STEP = 0.15;
  const GOLD_EXP_STEP = 0.15;
  const GOLD_PET_COST = 30;
  // 用 function 声明：cps() 在模块初始化期间就可能被调用，const 会撞上 TDZ
  function goldSt() {
    // state 还没建好时（模块初始化的极早期）不能碰它，返回一份空档
    if (!state) return { pet: 0, prod: 0, exp: 0 };
    if (!state.gold || typeof state.gold !== 'object') state.gold = { pet: 0, prod: 0, exp: 0 };
    return state.gold;
  }
  function goldLv(k) {
    return Math.max(0, Math.floor(num(goldSt()[k])));
  }
  function goldPetOn() {
    return goldLv('pet') > 0;
  }
  // 价格曲线：等级 0 → 5，等级 1 → 6，依次递增，不封顶
  function goldCost(k) {
    return k === 'pet' ? GOLD_PET_COST : 5 + goldLv(k);
  }
  function goldProdMul() {
    return 1 + GOLD_PROD_STEP * goldLv('prod');
  }
  function goldExpMul() {
    return 1 + GOLD_EXP_STEP * goldLv('exp');
  }
  function goldBuy(k) {
    if (k !== 'pet' && k !== 'prod' && k !== 'exp') return false;
    const st = goldSt();
    if (k === 'pet' && goldPetOn()) return false;
    const cost = goldCost(k);
    // 统一从总星章扣：金曜星自己的先扣，不够再吃其它星球的，零碎星章也能用上。
    if (!badgeStockSpendTotal(cost, GOLD_KEY)) {
      toast('星章不够：合计还差 ' + (cost - badgeStockTotal()) + ' 枚', 2600);
      return false;
    }
    if (k === 'pet') st.pet = 1;
    else st[k] = goldLv(k) + 1;
    if (k === 'pet') {
      toast('⚡ 皮卡丘加入了！它会一直挂在你身边，点星球时偶尔给你打气', 3800);
      if (window.DDPets && DDPets.pikaRefresh) DDPets.pikaRefresh();
    } else if (k === 'prod') {
      toast('🌟 总产量 → ×' + goldProdMul().toFixed(2) + '（+15%）', 2400);
    } else {
      toast('🐾 宠物探索速度 → ×' + goldExpMul().toFixed(2) + '（+15%）', 2400);
    }
    save();
    render();
    return true;
  }
  // pets.js 通过它拿到金曜星加成，避免两个文件互相硬引用
  window.DDGold = {
    prodMul: () => goldProdMul(),
    expMul: () => goldExpMul(),
    petOn: () => goldPetOn()
  };


  const NEB_MAX = 100;
  const NEB_SURGE_MS = 18000;
  const NEB_MULT = 2.2;
  const NEB_CLICK = 0.5;
  const NEB_RATE = 0.8;
  const ECHO_MAX = 12;
  const ECHO_GAIN = 0.17;

  const nebOn = () => state.world === 8 && Date.now() < num(state.neb && state.neb.until);
  const nebMul = () => (nebOn() ? NEB_MULT : 1);
  const nebReady = () => state.world === 8 && !nebOn() && num(state.neb && state.neb.c) >= NEB_MAX;
  const echoReady = () => state.world === 9 && num(state.echo) >= ECHO_MAX;
  const echoMul = () => 1 + ECHO_GAIN * ECHO_MAX;

  function addNebula(n) {
    if (state.world !== 8 || nebOn()) return;
    if (!state.neb || typeof state.neb !== 'object') state.neb = { c: 0, until: 0 };
    const before = num(state.neb.c);
    state.neb.c = clamp(before + n, 0, NEB_MAX);
    if (before < NEB_MAX && state.neb.c >= NEB_MAX) {
      toast('🌫️ 星云值满了，点状态条释放「星云涌动」', 2600);
      if (window.DDFX) { try { DDFX.ring(innerWidth / 2, innerHeight / 2, '#c78cff'); } catch (_) {} }
    }
  }

  function releaseNebula() {
    if (!nebReady()) return false;
    state.neb.c = 0;
    state.neb.until = Date.now() + NEB_SURGE_MS;
    toast('🌫️ 星云涌动！18 秒内全产出 ×' + NEB_MULT, 2800);
    if (window.DDFX) { try { DDFX.ring(innerWidth / 2, innerHeight / 2, '#c78cff'); } catch (_) {} }
    return true;
  }

  function nebTick(dt) {
    if (state.world !== 8 || nebOn()) return;
    if (!state.neb || typeof state.neb !== 'object') state.neb = { c: 0, until: 0 };
    if (num(state.neb.c) < NEB_MAX) state.neb.c = Math.min(NEB_MAX, num(state.neb.c) + NEB_RATE * dt);
  }


  /* ===================== 第 11–13 颗星球：专属机制 =====================
     三颗星各有一条「只有它自己有」的规则，改变的是打法，不是数字：
       熔核星  热量条：自动升温，越热产出越高；满格过热停机 9 秒
       晶体星  晶簇：自动结晶，攒着是永久加成，炸掉是限时爆发
       幽灵星  暗面：45% 产出沉进池子，主动提取时 ×1.5，但提完虚弱 12 秒 */
  const MELT_MAX = 100;
  const MELT_RATE = 1.35;      // 每秒升温
  const MELT_CLICK = 2.2;      // 每次点击额外升温
  const MELT_BOOST = 1.6;      // 满热时额外倍率（最高 ×2.6）
  const MELT_OVER_MS = 9000;   // 过热停机时长
  const MELT_OVER_MUL = 0.3;   // 停机期间产出
  const CRY_MAX = 120;
  const CRY_RATE = 0.55;       // 每秒结晶数（随身份加快）
  const CRY_PER = 0.006;       // 每个晶簇的永久加成
  const CRY_BURST_MS = 18000;
  const CRY_BURST_MUL = 2.4;   // 引爆期间倍率
  const VOID_SHARE = 0.45;     // 沉进暗面的比例
  const VOID_CAP_SEC = 90;     // 暗面池上限 = 90 秒产出
  const VOID_PICK = 1.5;       // 提取时的放大倍数
  const VOID_WEAK_MS = 12000;
  const VOID_WEAK_MUL = 0.55;

  const mechId = () => (WORLD_META[state.world] && WORLD_META[state.world].mech) || '';
  function mechSt() {
    if (!state.mech || typeof state.mech !== 'object') state.mech = {};
    const m = state.mech;
    m.heat = clamp(num(m.heat), 0, MELT_MAX);
    m.over = num(m.over);
    m.cry = clamp(num(m.cry), 0, CRY_MAX);
    m.cryBurst = num(m.cryBurst);
    m.voidPool = Math.max(0, num(m.voidPool));
    m.weak = num(m.weak);
    return m;
  }

  // 三颗星的全部产出乘区（第一宇宙其余星球恒为 1）
  function mechMul() {
    const id = mechId();
    if (!id) return 1;
    const m = mechSt();
    const now = Date.now();
    if (id === 'melt') {
      if (now < m.over) return MELT_OVER_MUL;
      return 1 + (m.heat / MELT_MAX) * MELT_BOOST;
    }
    if (id === 'crystal') {
      let v = 1 + m.cry * CRY_PER;
      if (now < m.cryBurst) v *= CRY_BURST_MUL;
      return v;
    }
    if (id === 'void') return now < m.weak ? VOID_WEAK_MUL : 1;
    return 1;
  }

  function mechClick() {
    const id = mechId();
    if (id !== 'melt') return;
    const m = mechSt();
    if (Date.now() < m.over) return;
    m.heat = clamp(m.heat + MELT_CLICK, 0, MELT_MAX);
  }

  // 每 0.1 秒走一次
  function mechTick(dt) {
    const id = mechId();
    if (!id) return;
    const m = mechSt();
    const now = Date.now();
    if (id === 'melt') {
      if (now < m.over) return;                       // 停机中不升温
      m.heat = m.heat + MELT_RATE * dt;
      if (m.heat >= MELT_MAX) {
        m.heat = 0;
        m.over = now + MELT_OVER_MS;
        toast('🔥 熔核过热！9 秒内产出只剩 30%，别一直点', 2600);
        if (window.DDFX) { try { DDFX.ring(innerWidth / 2, innerHeight / 2, '#ff6b35'); } catch (_) {} }
      }
      return;
    }
    if (id === 'crystal') {
      if (m.cry < CRY_MAX) m.cry = Math.min(CRY_MAX, m.cry + (CRY_RATE + state.rank * 0.06) * dt);
      return;
    }
    if (id === 'void') {
      // 池子上限跟着实时产出走，溢出的部分直接照常进钱包
      const cap = Math.max(0, cps() * VOID_CAP_SEC);
      if (m.voidPool > cap) m.voidPool = cap;
      return;
    }
  }

  // 状态条点击：晶体引爆 / 幽灵提取
  function mechRelease() {
    const id = mechId();
    const m = mechSt();
    const now = Date.now();
    if (id === 'crystal') {
      if (m.cry < 10) { toast('💎 晶簇还太少，攒到 10 个再引爆', 1800); return false; }
      const n = m.cry;
      m.cry = 0;
      m.cryBurst = now + CRY_BURST_MS;
      toast('💎 晶簇引爆！18 秒内产出 ×' + CRY_BURST_MUL + '，永久加成重新累积', 2600);
      if (window.DDFX) { try { DDFX.ring(innerWidth / 2, innerHeight / 2, '#7ee3ff'); } catch (_) {} }
      return true;
    }
    if (id === 'void') {
      if (m.voidPool < cps() * 5) { toast('👻 暗面里还没攒下什么', 1600); return false; }
      const got = m.voidPool * VOID_PICK;
      m.voidPool = 0;
      m.weak = now + VOID_WEAK_MS;
      state.dust += got;
      state.total += got;
      toast('👻 提取暗面 +' + fmt(got) + '，接下来 12 秒产出 ×' + VOID_WEAK_MUL, 2800);
      if (window.DDFX) { try { DDFX.ring(innerWidth / 2, innerHeight / 2, '#9b8cff'); } catch (_) {} }
      return true;
    }
    if (id === 'melt') {
      // 熔核星不能手动放，点一下给个提示
      toast('🔥 熔核会自己升温，满了会过热停机', 1600);
      return false;
    }
    return false;
  }

  // 自动产出分流：幽灵星把 45% 沉进暗面池
  function mechSink(gain) {
    if (mechId() !== 'void' || !(gain > 0)) return 0;
    const m = mechSt();
    const cap = Math.max(0, cps() * VOID_CAP_SEC);
    const room = Math.max(0, cap - m.voidPool);
    const sink = Math.min(gain * VOID_SHARE, room);
    m.voidPool += sink;
    return sink;
  }

  const critMulti = () => CRIT_MULTI * (talOn('s1') ? 3 : 1) * (talOn('d3') ? 1.5 : 1);
  const critChance = () => {
    let c = sumUp('crit') + buffCritAdd() + shopCritAdd() + satBest('crit') + skyAdd('crit');
    if (talOn('s1')) c *= 2; // 暴击率 +100%
    return Math.min(talOn('s1') ? 0.7 : CRIT_CAP, c);
  };

  /* ---- 技能能量 / 星尘风暴 / 狂热 ----
     三样都只放大「手动点击」，不碰 cps、不碰探索：
     挂机玩家没有损失，点得欢的人也不会因此把总时长砍掉。 */
  const ENERGY_MAX = 100;
  const STORM_MULT = 2;
  const FRENZY_MULT = 3;
  const RAIN_SECS = 12;
  const SKILLS = {
    rain: { name: '星陨如雨', icon: '☄️', desc: '12 秒内每秒自动落下 5 次点击' },
    frenzy: { name: '狂热', icon: '🔥', desc: '12 秒内点击收益 ×3' }
  };
  let rainUntil = 0; // 星陨如雨到什么时候
  let frenzyUntil = 0; // 狂热到什么时候
  let stormUntil = 0; // 星尘风暴到什么时候
  let stormNextAt = 0; // 下一次风暴什么时候来
  let energyHinted = false;
  const stormOn = () => Date.now() < stormUntil;
  const frenzyOn = () => Date.now() < frenzyUntil;

  // 风暴：每 4～7 分钟来一次，12 秒内点击 ×2。纯手动收益，挂机不受影响。
  function stormSchedule(now) {
    stormNextAt = now + (4 + Math.random() * 3) * 60 * 1000;
  }
  function stormTick(now) {
    if (!stormNextAt) stormSchedule(now);
    if (stormOn()) {
      renderStorm();
      return;
    }
    if (now >= stormNextAt) {
      stormUntil = now + 12000;
      stormSchedule(now);
      toast('🌠 星尘风暴！12 秒内点击收益 ×' + STORM_MULT, 2600);
      try {
        if (window.DDFX) DDFX.sfx.world();
      } catch (_) {}
    }
    renderStorm();
  }



  // 采集无人机：就是升级列表里名字带「无人机」的那一档（每颗星球都是第 2 项）
  const DRONE_UP = 'u1';
  const droneLevel = () => state.levels[DRONE_UP] || 0;
  // 基础天赋 3：无人机 ×5（上限跟着放宽）；无人机加速券再×2
  const droneCount = () => {
    let n = Math.min(talOn('b3') ? 40 : 8, droneLevel() * (talOn('b3') ? 5 : 1));
    if (talOn('d6')) n = Math.min(40, n * 2);
    if (Date.now() < num(state.boost && state.boost.droneUntil)) n = Math.min(40, n * 2);
    return n;
  };

  function assetRep() {
    let s = 0;
    const list = W().assets;
    for (let i = 0; i < list.length; i++) {
      s += (state.assets[list[i].id] || 0) * list[i].rep;
    }
    return s;
  }

  const totalRep = () => assetRep();

  const costOf = (item, level) => Math.floor(item.base * Math.pow(item.growth, level));

  function fmt(n) {
    n = Number(n);
    if (!isFinite(n)) return '∞';
    const neg = n < 0 ? '-' : '';
    const a = Math.abs(n);
    // 大过「极」的万亿倍就交给科学计数，再堆单位只会更难看
    if (a >= 1e52) return neg + a.toExponential(2);

    for (let i = 0; i < BIG_UNITS.length; i++) {
      const base = BIG_UNITS[i][0];
      if (a >= base) {
        const x = a / base;
        // 到了这个量级，小数位早就被双精度吃掉了，直接取整更诚实
        return neg + (x >= 1e3 ? Math.floor(x).toString() : x.toFixed(2)) + BIG_UNITS[i][1];
      }
    }
    if (a >= 1e8) return neg + (a / 1e8).toFixed(2) + '亿';
    if (a >= 1e4) return neg + (a / 1e4).toFixed(2) + '万';
    if (a >= 100) return neg + String(Math.floor(a));
    return neg + (Math.round(a * 10) / 10).toString().replace(/\.0$/, '');
  }

  function fmtDuration(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 60) return m + ' 分钟';
    return (m / 60).toFixed(1) + ' 小时';
  }

  function toast(msg, ms = 2400) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.toast.classList.remove('show'), ms);
  }

  /* ===================== 4. 存档 ===================== */

  let saveBroken = false;
  let tipTimer = 0;

  function flashTip(msg, ms = 1400) {
    el.tip.textContent = msg;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      el.tip.textContent = '进度自动保存';
    }, ms);
  }

  let bakAt = 0;

  function save(silent = true) {
    if (saveBroken) return;
    stashPlanet(); // 当前星球也必须有自己的一份快照
    state.lastSave = Date.now();
    try {
      const next = JSON.stringify(state);
      const prev = localStorage.getItem(SAVE_KEY);
      // 每 5 分钟把上一版完整存档留一份备份；写坏了、以后升级改坏了都能退回去
      if (prev && prev !== next && Date.now() - bakAt > 5 * 60 * 1000 && prev.length > 64) {
        try {
          localStorage.setItem(SAVE_BAK, prev);
          bakAt = Date.now();
        } catch (e2) {}
      }
      localStorage.setItem(SAVE_KEY, next);
      if (!silent) flashTip('已保存');
    } catch (e) {
      saveBroken = true;
      flashTip('这个浏览器不让存档');
    }
  }

  const num = v => Number(v) || 0;

  // 存档里的身份是「已经拿到」的下限；补齐只会往上补，不会因为共振掉了而倒退
  function recountRank(floor) {
    const ranks = W().ranks;
    let r = 0;
    while (r < ranks.length && rankReqOK(r)) r += 1;
    state.rank = clamp(Math.max(r, floor || 0), 0, ranks.length);
    state.worldDone = state.rank >= ranks.length;
  }

  // 找回存档：主键 → 旧版键 → 5 分钟前的备份；解析失败的原文另存一份，绝不直接清档
  let migratedKey = ''; // 这次是从哪个旧版 key 读出来的，载入后写回主 key 并清掉旧键

  function readSave() {
    let bad = null;
    for (const k of SAVE_KEYS) {
      let raw = null;
      try {
        raw = localStorage.getItem(k);
      } catch (e) {
        return null;
      }
      if (!raw) continue;
      try {
        const d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          if (k !== SAVE_KEY) {
            migratedKey = k;
            flashTip('已迁移旧存档', 3000);
          }
          return d;
        }
      } catch (e) {
        bad = bad || { k, raw };
      }
    }
    if (bad) {
      try {
        localStorage.setItem(SAVE_BAD, bad.raw);
      } catch (e) {}
      flashTip('主存档读不出来，正在找备份', 3000);
    }
    for (const k of [SAVE_BAK]) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          flashTip('已用备份存档恢复', 3000);
          return d;
        }
      } catch (e) {}
    }
    return null;
  }

  /* ---- 每颗星球一份独立进度：绝不共用 ---- */

  // 把「当前星球」的进度拍成快照（钱包和跨星球系统不写进来）
  function snapshotPlanet() {
    return {
      levels: Object.assign({}, state.levels || {}),
      assets: Object.assign({}, state.assets || {}),
      rank: state.rank || 0,
      // 星尘按星球各存一份：每颗星球的现金互不相通，切星球不会串数字
      dust: num(state.dust),
      // 探索队也按星球各存一份：在 A 星球出门的伙伴，切到 B 星球不该还在跑
      exps: state.pets && Array.isArray(state.pets.exps)
        ? JSON.parse(JSON.stringify(state.pets.exps))
        : [null, null, null],
      worldDone: !!state.worldDone,
      wclicks: state.wclicks || 0,
      total: state.total || 0,
      comboBest: state.comboBest || 0,
      reso: state.reso || 0,
      resoBest: state.resoBest || 0,
      resoHits: state.resoHits || 0,
      resoMiss: state.resoMiss || 0,
      // 流派和能量都属于「这颗星球」的进度，跟着快照走
      buff: state.buff || '',
      energy: num(state.energy),
      // 星云涌动 / 永恒回响也按星球各存一份，换星球不会串
      neb: { c: num(state.neb && state.neb.c), until: num(state.neb && state.neb.until) },
      echo: num(state.echo),
      mech: Object.assign({ heat: 0, over: 0, cry: 0, cryBurst: 0, voidPool: 0, weak: 0 }, state.mech || {}),
      // 第二宇宙的坍缩核心（质量池 / 已坍缩层数）也按星球各存一份
      u2: state.u2 ? Object.assign({}, state.u2) : null,
      // 星洞主动玩法（能量 / 共振 / 同步）也按星球各存一份
      hole: state.hole ? Object.assign({}, state.hole) : null
    };
  }

  function stashPlanet() {
    if (!state.pdata || typeof state.pdata !== 'object') state.pdata = {};
    state.pdata[state.world] = snapshotPlanet();
  }

  // 把某颗星球的快照装回当前状态；没有快照就是一颗全新的星球
  function loadPlanet(wi) {
    state.levels = {};
    state.assets = {};
    state.rank = 0;
    // 星尘跟着星球走：读不到快照就是一颗全新星球，从 0 开始
    state.dust = 0;
    if (state.pets && Array.isArray(state.pets.exps)) state.pets.exps = [null, null, null];
    state.worldDone = false;
    state.wclicks = 0;
    state.total = 0;
    state.comboBest = 0;
    state.reso = 0;
    state.resoBest = 0;
    state.resoLastAt = Date.now();
    state.buff = '';
    state.energy = 0;
    state.neb = { c: 0, until: 0 };
    state.echo = 0;
    state.mech = { heat: 0, over: 0, cry: 0, cryBurst: 0, voidPool: 0, weak: 0 };
    // 宇宙织机的中间产物不跨星球带（只有星尘钱包跨星球），
    // 换一颗星就是一套新的配平题，旧的暗物质/反物质直接清掉。
    if (state.loom && typeof state.loom === 'object') {
      state.loom.dm = 0;
      state.loom.am = 0;
      state.loom.frag = 0;
      state.loom.peak = 0;
      state.loom.born = Date.now();
    }
    // 坍缩核心是每颗星球自己的进度，换星球从头开始
    state.u2 = { mass: 0, layers: 0, peak: 0 };
    // 星洞玩法也是每颗星球自己的进度
    state.hole = { energy: 0, combo: 0, comboT: 0, burstUntil: 0, sync: 0, lastNode: -1, hits: 0, bursts: 0, syncAt: 0 };
    const p = state.pdata && state.pdata[wi];
    if (!p) {
      // 新星球的启动星尘：刚好够买前几级，不至于开局干点几百下
      const w0 = WORLDS[wi] || WORLDS[0];
      if (w0) {
        state.dust = Math.round(w0.need0 * 0.15);
        state.total = state.dust;
      }
      return;
    }
    W().upgrades.forEach(u => {
      if (p.levels && p.levels[u.id]) state.levels[u.id] = num(p.levels[u.id]);
    });
    W().assets.forEach(a => {
      if (p.assets && p.assets[a.id]) state.assets[a.id] = num(p.assets[a.id]);
    });
    state.rank = clamp(num(p.rank), 0, W().ranks.length);
    state.worldDone = !!p.worldDone && state.rank >= W().ranks.length;
    state.wclicks = num(p.wclicks);
    state.total = num(p.total);
    state.dust = num(p.dust);
    if (state.pets) {
      state.pets.exps =
        Array.isArray(p.exps) && p.exps.length
          ? JSON.parse(JSON.stringify(p.exps))
          : [null, null, null];
      while (state.pets.exps.length < 3) state.pets.exps.push(null);
    }
    state.comboBest = num(p.comboBest);
    state.reso = clamp(num(p.reso), 0, RESO_MAX);
    state.resoBest = clamp(num(p.resoBest), 0, RESO_MAX);
    state.resoHits = num(p.resoHits);
    state.resoMiss = num(p.resoMiss);
    state.buff = typeof p.buff === 'string' ? p.buff : '';
    state.energy = clamp(num(p.energy), 0, ENERGY_MAX);
    state.neb = {
      c: clamp(num(p.neb && p.neb.c), 0, NEB_MAX),
      until: num(p.neb && p.neb.until)
    };
    state.echo = clamp(num(p.echo), 0, ECHO_MAX);
    state.mech = Object.assign(
      { heat: 0, over: 0, cry: 0, cryBurst: 0, voidPool: 0, weak: 0 },
      p.mech && typeof p.mech === 'object' ? p.mech : {}
    );
    if (p.u2 && typeof p.u2 === 'object') {
      state.u2 = {
        mass: num(p.u2.mass) || 0,
        layers: Math.max(0, Math.floor(num(p.u2.layers) || 0)),
        peak: Math.max(0, num(p.u2.peak) || 0)
      };
    }
    if (p.hole && typeof p.hole === 'object') {
      state.hole = Object.assign(
        { energy: 0, combo: 0, comboT: 0, burstUntil: 0, sync: 0, lastNode: -1, hits: 0, bursts: 0, syncAt: 0 },
        p.hole
      );
    }
  }

  // 只保留已解锁的星球；未解锁的空数据不算有效存档
  function prunePlanets() {
    const keep = {};
    const top = Math.max(num(state.world), num(state.maxWorld));
    for (let i = 0; i <= top && i < WORLDS.length; i++) {
      if (state.pdata && state.pdata[i]) keep[i] = state.pdata[i];
    }
    // 星洞进度（第 13/14 颗）不受主线 top 限制，轮回后一直保留
    if (num(state.rebirth && state.rebirth.n) > 0) {
      for (let i = HOLE_FIRST; i < WORLDS.length; i++) {
        if (state.pdata && state.pdata[i]) keep[i] = state.pdata[i];
      }
    }
    state.pdata = keep;
  }

  // 把一份存档对象铺进内存（不做任何合并：合并在账号逻辑里是禁令）
  function hydrate(d) {
    // v4：全服进度重置。旧版本存档一律作废，账号本身保留（登录信息不在存档里），
    // 下次自动上传会用新档覆盖云端旧进度。
    if (!d || num(d.ver) < 5) {
      // v5：全服进度重置（当时为了清掉金曜星带歪的进度）。账号和 VIP 是玩家的付费权益，
      // 不跟着进度一起作废，否则清一次档就等于没收他们的 VIP。
      const keepVip = d ? num(d.vip) : 0;
      state = newState();
      if (keepVip > Date.now()) {
        state.vip = keepVip;
        if (d && typeof d.vipDay === 'string') state.vipDay = d.vipDay;
      }
      state.veteran = !!d; // 有旧存档 = 老玩家，看更新公告；新用户不看
      state.notice = { seen: 0 };
      return;
    }
    // 云存档顶层的 total 是「所有星球累计之和」，只给排行榜用；
    // 本机需要的是当前星球的累计，换回上传时另存的真实值。
    // cloudBoardTotal 同时标记「这份是云端副本」：下面遇到没有快照的星球时
    // 绝不能把这个数当成那颗星球的累计（否则就是借着全星球之和再翻一倍）。
    // hasCloudTotal 用「字段在不在」判断，不看值：导出时本星球累计可能就是 0，
    // 值等于 0 也仍然是云端副本，不能让新星球去继承那个全星球之和。
    let cloudBoardTotal = 0;
    let hasCloudTotal = false;
    if (d && d.boardTotal != null) {
      cloudBoardTotal = num(d.boardTotal);
      hasCloudTotal = true;
      d.total = cloudBoardTotal;
      delete d.boardTotal;
    }
    if (d && d.boardScore != null) delete d.boardScore;
    const base = newState();
    // 存档版本 1（十颗星球时代）里 8/9 是幻梦/时序，现在 8 以后是第二宇宙；
    // 老档的 8/9 一律并回第 8 颗终焉，否则会被当成「引力星/熵增星」。
    const oldVer = num(d.ver);
    let wi = num(d.world);
    if (!oldVer && wi > 7) wi = 7;
    state = Object.assign(base, {
      cleared2: !!d.cleared2,
      rebirth: Object.assign({ n: 0, at: 0, best: 0 }, d.rebirth || {}),
      holeOpen: clamp(num(d.holeOpen), 0, 2),
      holeTotal: Object.assign({}, d.holeTotal || {}),
      hole: Object.assign(
        { energy: 0, combo: 0, comboT: 0, burstUntil: 0, sync: 0, lastNode: -1, hits: 0, bursts: 0, syncAt: 0 },
        d.hole || {}
      ),
      uni1World: clamp(num(d.uni1World), 0, MAIN_LAST),
      // 金曜星祭坛：老存档没有就按 0 级起步，不影响主线任何数值
      gold: Object.assign({ pet: 0, prod: 0, exp: 0 }, d.gold || {}),
      shard: num(d.shard),
      tal: Object.assign({ prod: 0, click: 0, offline: 0 }, d.tal || {}),
      colony: Object.assign({}, d.colony || {}),
      dust: num(d.dust),
      total: num(d.total),
      clicks: num(d.clicks),
      wclicks: d.wclicks != null ? num(d.wclicks) : num(d.clicks),
      world: clamp(wi, 0, WORLDS.length - 1),
      rank: 0,
      worldDone: false,
      reso: clamp(num(d.reso), 0, RESO_MAX),
      ach: Object.assign({}, d.ach || {}),
      guideSeen: !!d.guideSeen,
      cleared: !!d.cleared,
      theme:
        d.theme && typeof d.theme === 'object' && num(d.theme.h) >= 0
          ? { id: String(d.theme.id || 'custom'), h: ((num(d.theme.h) % 360) + 360) % 360, s: clamp(num(d.theme.s) || 0.55, 0.05, 1) }
          : null,
      startedAt: num(d.startedAt) || Date.now(),
      lastSave: num(d.lastSave) || Date.now(),
      comboBest: num(d.comboBest),
      resoBest: clamp(num(d.resoBest), 0, RESO_MAX),
      resoHits: num(d.resoHits),
      resoMiss: num(d.resoMiss),
      resoLastAt: num(d.resoLastAt) || Date.now()
    });

    // 不再把「手上星尘」抬成「累计星尘」：卖股票的本金回流、跃迁带过来的现金
    // 都不是新收入，抬上去会让累计星尘和排行榜虚高。身份判定另有 rankDust() 兜底。

    state.mini = Object.assign(base.mini, d.mini || {});
    state.mini.best = Object.assign({}, (d.mini && d.mini.best) || {});
    state.stocks = Object.assign(base.stocks, d.stocks || {});
    state.stocks.hold = Object.assign({}, (d.stocks && d.stocks.hold) || {});
    state.stocks.cost = Object.assign({}, (d.stocks && d.stocks.cost) || {});
    state.stocks.prices = Object.assign({}, (d.stocks && d.stocks.prices) || {});
    state.stocks.news = Array.isArray(d.stocks && d.stocks.news) ? d.stocks.news : [];
    // 老存档没有「股市投入」这项：只要还有持仓，就按持仓成本补一份，
    // 免得升级之后已经投进去的钱突然不算数了。老数据不分星球，只能记在当前星球上。
    if (state.stocks.hold && Object.keys(state.stocks.hold).length) {
      if (!state.stocks.invest || typeof state.stocks.invest !== 'object') state.stocks.invest = {};
      const wi = String(state.world);
      if (!(Number(state.stocks.invest[wi]) > 0)) {
        let costSum = 0;
        const cm = state.stocks.cost || {};
        for (const k in cm) costSum += Number(cm[k]) || 0;
        if (costSum > 0) state.stocks.invest[wi] = costSum;
      }
    }
    if (!state.stocks.base || typeof state.stocks.base !== 'object') state.stocks.base = {};
    state.pets = Object.assign(base.pets, d.pets || {});
    state.pets.owned = Object.assign({}, (d.pets && d.pets.owned) || {});
    state.pets.skins = Object.assign({}, (d.pets && d.pets.skins) || {});
    state.pets.pat = Object.assign({}, (d.pets && d.pets.pat) || {});
    state.pets.exps = Array.isArray(d.pets && d.pets.exps) ? d.pets.exps : [null, null, null];
    while (state.pets.exps.length < 3) state.pets.exps.push(null);
    if (d.fleet && d.fleet.done) {
      state.pets.done += num(d.fleet.done);
      state.pets.migrated = true;
    }
    state.idle = Object.assign(base.idle, d.idle || {});
    state.stats = Object.assign(base.stats, d.stats || {});
    // 赌局是跨星球的；流派与能量跟着星球快照走（下面 loadPlanet 会以快照为准）
    state.risk = Object.assign(base.risk, d.risk || {});
    state.chest = Object.assign(base.chest, d.chest || {});
    // count 是对象，必须深拷一份，否则新旧存档会共用同一个引用
    state.chest.count = Object.assign({}, (d.chest && d.chest.count) || {});
    state.chest.n = num(state.chest.n);
    state.chest.pity = clamp(num(state.chest.pity), 0, CHEST_PITY);
    state.buff = typeof d.buff === 'string' ? d.buff : '';
    state.energy = clamp(num(d.energy), 0, ENERGY_MAX);

    // 老字段先铺一层（旧存档没有 pdata）
    state.levels = {};
    W().upgrades.forEach(u => {
      if (d.levels && d.levels[u.id]) state.levels[u.id] = num(d.levels[u.id]);
    });
    state.assets = {};
    W().assets.forEach(a => {
      if (d.assets && d.assets[a.id]) state.assets[a.id] = num(d.assets[a.id]);
    });
    recountRank(clamp(num(d.rank), 0, W().ranks.length));

    // 每颗星球自己的进度：只收已解锁的星球
    state.pdata = {};
    const pd = d.pdata && typeof d.pdata === 'object' ? d.pdata : {};
    // 金曜星已从「第 11 颗星球」改成卫星：它的旧星球存档（索引 10）整份丢掉，
    // 免得把当年被 ×10 吹大的数值当成主线星球的数据接着算。
    delete pd[10];
    delete pd['10'];
    // 老存档兼容：第一宇宙从 10 颗压到 8 颗，幻梦(7)/时序(8) 已删除，
    // 终焉从 9 挪到 7。把老档里终焉的进度搬到新位置，别让打过的白打。
    // 只有版本 1 的存档才需要搬；新存档里的 9 是第二宇宙的熵增星。
    if (!oldVer) {
      if (pd[9] && typeof pd[9] === 'object') pd[7] = pd[9];
      delete pd[8];
      delete pd[9];
      if (state.stocks && state.stocks.capBest) {
        delete state.stocks.capBest[8];
        delete state.stocks.capBest[9];
      }
      if (state.pets && state.pets.powerBest) {
        delete state.pets.powerBest[8];
        delete state.pets.powerBest[9];
      }
    }
    // maxWorld 只记主线星球，金曜星的序号不能算进去
    state.maxWorld = Math.min(
      MAIN_LAST,
      Math.max(num(d.maxWorld), Math.min(num(state.world), MAIN_LAST))
    );
    for (let i = 0; i <= state.maxWorld && i < WORLDS.length; i++) {
      const p = pd[i] || pd[String(i)];
      if (p && typeof p === 'object') state.pdata[i] = p;
    }
    // v13：星尘和探索队改为按星球各存一份。老存档里这两样是全局的，
    // 直接归入当前星球，切星球时不会把钱和已经出门的伙伴弄丢。
    const curP = state.pdata[state.world];
    if (curP) {
      if (curP.dust == null) curP.dust = num(d.dust);
      if (!Array.isArray(curP.exps) && state.pets && Array.isArray(state.pets.exps)) {
        curP.exps = JSON.parse(JSON.stringify(state.pets.exps));
      }
    }
    // 当前星球以它自己的快照为准；没有就把刚铺好的老字段拍成第一份
    if (state.pdata[state.world]) loadPlanet(state.world);
    else {
      // 没有这颗星球的快照 = 全新星球（例如服务器刚解锁下一颗、整份重新导入）。
      // 云端副本还原出来的 d.total 是「导出时那颗星球」的累计，不能当成本星球的；
      // 本地/老档没有 boardTotal，total 本来就是当前星球的真实累计，要留着。
      state.total = hasCloudTotal ? 0 : num(d.total);
      state.rank = 0;
      state.buff = '';
      state.energy = 0;
      state.pdata[state.world] = snapshotPlanet();
    }

    // v3：新资源体系字段必须从存档里读回来（Object.assign 只覆盖列出的旧字段，
    // 不显式读就会每次刷新都退回默认值）。老存档没有这些字段时给默认值。
    state.badgeStock = (d.badgeStock && typeof d.badgeStock === 'object') ? Object.assign({}, d.badgeStock) : {};
    state.talTree = (d.talTree && typeof d.talTree === 'object') ? Object.assign({}, d.talTree) : {};
    state.medalShop = (d.medalShop && typeof d.medalShop === 'object') ? Object.assign({}, d.medalShop) : {};
    state.bcBuff = typeof d.bcBuff === 'string' ? d.bcBuff : '';
    state.spDay = typeof d.spDay === 'string' ? d.spDay : '';
    state.tp = Math.max(0, Math.floor(num(d.tp)));
    state.vip = num(d.vip);
    state.vipDay = typeof d.vipDay === 'string' ? d.vipDay : '';
    state.tickets = Object.assign({ exp: 0, drone: 0, auto: 0 }, d.tickets || {});
    state.boost = Object.assign({ droneUntil: 0, autoUntil: 0 }, d.boost || {});
    state.signin = Object.assign({ last: '', streak: 0 }, d.signin || {});
    state.auto = Object.assign({ at: 0, rates: {} }, d.auto || {});
    state.auto.rates = Object.assign({}, (d.auto && d.auto.rates) || {});
    state.auction = Object.assign({ day: '', list: [] }, d.auction || {});
    state.extraPlanets = Object.assign({}, d.extraPlanets || {});
    // 老 VIP 存档可能没有金曜星卫星记录（早期版本只记 vip 天数、不建卫星），
    // 结果祭坛入口和星章都没有，升级按钮永远是灰的。这里补一份。
    if (num(state.vip) > Date.now() && !state.extraPlanets.gold) {
      state.extraPlanets.gold = { name: '金曜星', emoji: '🌟', rate: 0, at: Date.now(), gold: true };
    }
    state.galaxyName = typeof d.galaxyName === 'string' ? d.galaxyName : '';
    state.veteran = !!d.veteran;
    state.notice = Object.assign({ seen: 0 }, d.notice || {});
    // v6 扩展包（expand.js）：整包原样读回来，缺字段由 expand.js 自己补
    state.ex = d.ex && typeof d.ex === 'object' ? d.ex : null;

    // 一次性对账（只跑一次）：卫星「自动收集」以前只加钱包、不记累计，
    // 挂机久了会出现「星尘 18 亿、累计 8 亿」。旧档里把每颗星球的累计
    // 抬到不低于它自己的钱包，之后靠修好的记账自然同步。
    if (!d.accFix) {
      try {
        const pdAll = state.pdata && typeof state.pdata === 'object' ? state.pdata : {};
        for (const k in pdAll) {
          const p = pdAll[k];
          if (!p || typeof p !== 'object') continue;
          if (num(p.dust) > num(p.total)) p.total = num(p.dust);
        }
        if (num(state.dust) > num(state.total)) state.total = num(state.dust);
        if (pdAll[state.world]) pdAll[state.world].total = num(state.total);
      } catch (e) {}
    }
    state.accFix = 1;

    // v5 数值大改（2026-12）：每颗星球的 need0 / ratio 整体上调了上千倍到几十亿倍，
    // 旧档里的星尘远低于新门槛，不补的话玩家会「身份还在、下一样什么都买不起」。
    // 一次性把每颗已经有身份的星球，星尘补到它当前身份对应的新门槛（只升不降），
    // 累计也一起抬到不低于星尘，排行榜不会掉分（服务器那边只升不降）。
    if (!d.scaleFixV5) {
      try {
        const bumpPlanet = (wi, rec) => {
          const w = WORLDS[wi];
          if (!w || !rec) return;
          const rank = Math.max(0, Math.min(num(rec.rank) | 0, w.ranks.length));
          if (rank <= 0) return;
          const need = w.ranks[Math.min(rank, w.ranks.length) - 1].dust;
          if (num(rec.dust) < need) rec.dust = need;
          if (num(rec.total) < need) rec.total = need;
        };
        const pdAll = state.pdata && typeof state.pdata === 'object' ? state.pdata : null;
        if (pdAll) for (const k in pdAll) bumpPlanet(num(k) | 0, pdAll[k]);
        const cur = { rank: state.rank, dust: state.dust, total: state.total };
        bumpPlanet(state.world, cur);
        state.dust = num(cur.dust);
        state.total = num(cur.total);
        if (pdAll) bumpPlanet(state.world, pdAll[state.world] || (pdAll[state.world] = {}));
        if (pdAll && pdAll[state.world]) {
          if (num(pdAll[state.world].dust) < state.dust) pdAll[state.world].dust = state.dust;
          if (num(pdAll[state.world].total) < state.total) pdAll[state.world].total = state.total;
        }
      } catch (e) {}
    }
    state.scaleFixV5 = 1;
  }

  function load() {
    try {
      const d = readSave();
      if (!d) return;
      hydrate(d);

      // 卫星技能迁移：老存档的「冻结 ×30 产出」换成单一技能，按 id 稳定分配
      migrateSatSkills();
      applyTheme();

      // 离线收益
      const away = Date.now() - state.lastSave;
      if (away > RESO_DECAY_MS) {
        state.reso = 0;
        state.resoLastAt = Date.now();
      }
      const idleRate = Math.min(1, 0.75 + state.idle.core * 0.01);
      const offCap = Math.max(OFFLINE_CAP_MS, shopOffCapMs(), spOffCapMs());
      const gain =
        ((cps() * Math.min(away, offCap)) / 1000) * idleRate * talentOfflineMul() *
        (talOn('b3') ? 5 : 1) * (talOn('d5') ? 2 : 1) * (1 + satBest('offline')) * skyMul('offline') *
        shopOffMul() * spOffRate();
      if (away > 60000 && gain >= 1) {
        state.dust += gain;
        state.total += gain;
        if (state.pdata[state.world]) state.pdata[state.world].total = state.total;
        state.stats.idleDust += gain;
        state.idle.report = { away: away, gain: gain, rate: idleRate };
        flashTip('离线 ' + fmtDuration(away) + '，收入 +' + fmt(gain), 4000);
      }

      // 从旧版 key 迁移过来的：立刻写回主 key，再删掉旧键。
      // 不删的话下次启动还会先读到那份旧档，把新进度顶掉。
      if (migratedKey) {
        const oldKey = migratedKey;
        migratedKey = '';
        try {
          save(true);
          localStorage.removeItem(oldKey);
        } catch (e) {}
      }
    } catch (e) {
      state = newState(); // 存档坏了就当新档
    }
    /* v2.2 数值整体重做：旧档的等级/门槛/资产价格全是按旧曲线算的。
       不能直接沿用（会一夜通关十几颗），也不能一把清零（玩家会觉得白玩了）。
       这里按「每颗星球的规模缩小倍数」把旧进度整体折算：
         - 累计星尘、现金、资产数量 × 缩小倍数
         - 升级等级：价格曲线是 base×growth^lv，base 也缩了，所以
           lv 只需要平移 log(倍数)/log(growth)，产出比例保持不变
         - 身份按折算后的累计星尘重新判定，不会虚高
       跨星球的东西（宠物、星章、成就、卫星、股市、天赋）原样保留。 */
    if (num(state.numVer) !== NUM_VER) {
      const OLD_NEED0 = [1e6, 1.5e7, 2.5e8, 4e9, 7e10, 1.2e12, 2e13, 3.5e14, 6e15, 1e17];
      const scaleOf = wi => {
        const oldN = OLD_NEED0[wi];
        const newN = (WORLDS[wi] && WORLDS[wi].need0) || oldN;
        return oldN ? newN / oldN : 1;
      };
      const remap = p => {
        if (!p || typeof p !== 'object') return;
        const wi = num(p.__wi);
        const k = scaleOf(wi);
        const w = WORLDS[wi];
        p.dust = num(p.dust) * k;
        p.total = num(p.total) * k;
        p.wclicks = num(p.wclicks);
        p.comboBest = num(p.comboBest);
        p.reso = clamp(num(p.reso), 0, RESO_MAX);
        p.resoBest = clamp(num(p.resoBest), 0, RESO_MAX);
        // 升级等级平移（数量级变小 → 等级减一点，产出比例不变）
        if (w && p.levels && typeof p.levels === 'object') {
          const lv2 = {};
          w.upgrades.forEach(u => {
            const lv = num(p.levels[u.id]);
            if (!lv) return;
            const shift = Math.log(k) / Math.log(u.growth || 1.2);
            lv2[u.id] = clamp(Math.round(lv + shift), 0, u.max);
          });
          p.levels = lv2;
        }
        // 资产是「一价一件」，价格也缩了 k，所以件数直接乘 k
        if (p.assets && typeof p.assets === 'object') {
          const a2 = {};
          for (const id in p.assets) {
            const n = Math.round(num(p.assets[id]) * k);
            if (n > 0) a2[id] = n;
          }
          p.assets = a2;
        }
        // 身份按折算后的累计星尘重新判定
        let rk = 0;
        if (w) {
          while (rk < w.ranks.length && p.total >= w.ranks[rk].dust) rk++;
        }
        p.rank = clamp(rk, 0, w ? w.ranks.length : 0);
        p.worldDone = !!(w && p.rank >= w.ranks.length);
      };

      // 先把当前正在玩的星球拍进快照，再统一折算
      try {
        if (!state.pdata || typeof state.pdata !== 'object') state.pdata = {};
        state.pdata[state.world] = snapshotPlanet();
      } catch (e) {}
      Object.keys(state.pdata || {}).forEach(k => {
        const p = state.pdata[k];
        p.__wi = num(k);
        remap(p);
        delete p.__wi;
      });
      // 当前星球从折算后的快照重新装载（没有快照就是新星球）
      state.numVer = NUM_VER;
      if (state.pdata[state.world]) loadPlanet(state.world);
      state.migratedNumeric = true;
    }
    // 全新档没有快照，也给一笔启动星尘（否则第一颗星球开局要点几百下）
    if (!state.pdata || !state.pdata[state.world]) {
      const w0 = WORLDS[state.world] || WORLDS[0];
      if (w0 && state.total === 0) {
        state.dust = Math.round(w0.need0 * 0.15);
        state.total = state.dust;
      }
    }
  }

  /* ===================== 5. 天气 / 时间 ===================== */

  let wx = { kind: 'clear', temp: null, code: null, source: 'sim', place: '模拟天气', ts: 0 };
  let cityPref = 'auto';
  let lastLoc = null;
  let wxLoading = false;
  let pvScene = null;
  let pvIndex = -1;

  try {
    cityPref = localStorage.getItem(CITY_KEY) || 'auto';
  } catch (e) {}
  try {
    lastLoc = JSON.parse(localStorage.getItem(LOC_KEY) || 'null');
  } catch (e) {}

  function fetchJSON(url, ms) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms || 8000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' })
      .then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  }

  // 没网时的模拟天气：按“日期+小时”生成，稳定但会随时间变
  function simWx() {
    const now = new Date();
    const month = now.getMonth() + 1;
    let seed =
      (now.getFullYear() * 100000 + month * 1000 + now.getDate() * 31 + now.getHours()) %
      2147483647;
    if (seed <= 0) seed += 2147483646;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pool = [
      'clear',
      'clear',
      'partly',
      'partly',
      'cloudy',
      'overcast',
      'drizzle',
      'rain',
      'fog',
      'snow',
      'thunder',
      'shower'
    ];
    const cold = month <= 2 || month >= 11;
    let kind = pool[Math.floor(r() * pool.length)];
    if (kind === 'snow' && !cold) kind = 'rain';
    if (kind === 'thunder' && cold) kind = 'snow';
    const base = cold ? 2 : month >= 6 && month <= 8 ? 27 : 17;
    return { kind, temp: Math.round(base + (r() * 8 - 4)), code: null };
  }

  function applyWx(data, source, place) {
    wx = { kind: data.kind, temp: data.temp, code: data.code, source, place, ts: Date.now() };
    if (scene) scene.setWeather(wx);
    if (pvScene) pvScene.setWeather(wx);
    el.wxChip.textContent =
      SceneKit.iconOf(wx.kind) +
      ' ' +
      SceneKit.labelOf(wx.kind) +
      (wx.temp != null ? ' ' + wx.temp + '°' : '');
    refreshWxPanel();
    checkAchs();
  }

  function setWxStatus(text) {
    el.wxStatus.textContent = text;
  }

  function refreshWxPanel() {
    const ti = SceneKit.timeInfo();
    el.wxNow.innerHTML =
      '<div class="wx-cell"><b>' +
      SceneKit.iconOf(wx.kind) +
      ' ' +
      SceneKit.labelOf(wx.kind) +
      '</b>' +
      '<span>' +
      (wx.temp != null ? wx.temp + '°C' : '--') +
      '</span></div>' +
      '<div class="wx-cell"><b>' +
      ti.phaseIcon +
      ' ' +
      ti.phaseName +
      ' ' +
      ti.clock +
      '</b>' +
      '<span>' +
      (wx.place || '') +
      (wx.source === 'sim' ? ' · 模拟' : ' · 实时') +
      '</span></div>';
  }

  function writeWxCache() {
    try {
      localStorage.setItem(
        WX_KEY,
        JSON.stringify({
          ts: Date.now(),
          kind: wx.kind,
          temp: wx.temp,
          code: wx.code,
          source: wx.source,
          place: wx.place
        })
      );
    } catch (e) {}
  }

  function readWxCache() {
    try {
      const c = JSON.parse(localStorage.getItem(WX_KEY) || 'null');
      if (!c || !c.kind) return null;
      if (Date.now() - c.ts > WX_TTL) return null;
      return c;
    } catch (e) {
      return null;
    }
  }

  async function resolveLoc() {
    if (cityPref && cityPref !== 'auto') {
      const c = CITIES.find(x => x.name === cityPref);
      if (c) return { lat: c.lat, lon: c.lon, name: c.name };
    }
    if (lastLoc && Date.now() - (lastLoc.ts || 0) < 12 * 3600 * 1000) return lastLoc;
    try {
      const j = await fetchJSON('https://ipapi.co/json/', 7000);
      if (j && typeof j.latitude === 'number' && typeof j.longitude === 'number') {
        lastLoc = {
          lat: j.latitude,
          lon: j.longitude,
          name: j.city || j.region || j.country_name || '自动定位',
          ts: Date.now()
        };
        try {
          localStorage.setItem(LOC_KEY, JSON.stringify(lastLoc));
        } catch (e) {}
        return lastLoc;
      }
    } catch (e) {}
    return { lat: 39.9042, lon: 116.4074, name: '北京' };
  }

  async function loadWeather(manual) {
    if (wxLoading) return;
    wxLoading = true;
    setWxStatus('正在获取实时天气…');
    try {
      const loc = await resolveLoc();
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=' +
        loc.lat.toFixed(3) +
        '&longitude=' +
        loc.lon.toFixed(3) +
        '&current=temperature_2m,weather_code,is_day&timezone=auto';
      const j = await fetchJSON(url, 9000);
      const cur = j && j.current;
      if (!cur || typeof cur.weather_code !== 'number') throw new Error('天气数据不完整');

      applyWx(
        {
          kind: SceneKit.kindFromCode(cur.weather_code),
          temp: Math.round(cur.temperature_2m),
          code: cur.weather_code
        },
        'live',
        loc.name
      );
      writeWxCache();
      setWxStatus('实时天气 · ' + loc.name + ' · ' + SceneKit.timeInfo().clock + ' 更新');
    } catch (e) {
      if (wx.source !== 'live') {
        applyWx(simWx(), 'sim', '模拟天气');
        writeWxCache();
      }
      setWxStatus('拿不到实时天气（可能没网），现在用模拟天气。点「刷新」重试。');
    } finally {
      wxLoading = false;
    }
  }

  function buildCitySelect() {
    el.citySelect.innerHTML = '';
    el.citySelect.appendChild(new Option('自动定位（按网络 IP）', 'auto'));
    CITIES.forEach(c => el.citySelect.appendChild(new Option(c.name, c.name)));
    el.citySelect.value = cityPref || 'auto';
  }

  /* ===================== 6. 场景与点击（含连锁） ===================== */

  const scene = new PlanetScene(el.scene, { world: state.world, weather: wx });
  scene.start();

  let pendingGain = 0;
  let lastNote = '';

  // render 每 100ms 跑一次：只有值真的变了才写 DOM，避免无谓的样式重算
  const textCache = new WeakMap();
  const htmlCache = new WeakMap();
  let lastRenderAt = 0;
  let lastSlowUi = 0;
  let lastSlowList = 0;
  function setText(node, text) {
    if (!node || textCache.get(node) === text) return;
    textCache.set(node, text);
    node.textContent = text;
  }
  function setHTML(node, html) {
    if (!node || htmlCache.get(node) === html) return;
    htmlCache.set(node, html);
    node.innerHTML = html;
  }
  function setDisabled(btn, v) {
    if (btn && btn.disabled !== v) btn.disabled = v;
  }

  scene.onCollect = (x, y) => {
    if (pendingGain >= 1) {
      spawnFloatAt('+' + fmt(pendingGain), false, x, y, 'pet');
      pendingGain = 0;
    }
  };

  // 无人机采回来的数字单独飘在它下面，和宠物的分开
  scene.onDroneCollect = (x, y) => {
    if (pendingGain >= 1) {
      spawnFloatAt('🛸 +' + fmt(pendingGain), false, x, y, 'ship');
      pendingGain = 0;
    }
  };

  function stagePoint(clientX, clientY) {
    const rect = el.stage.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function spawnFloatAt(text, crit, x, y, kind) {
    const span = document.createElement('span');
    span.className = 'float' + (crit ? ' crit' : '') + (kind ? ' ' + kind : '');
    span.textContent = text;
    const w = el.stage.clientWidth || 320;
    span.style.left = Math.max(26, Math.min(w - 26, x)) + 'px';
    span.style.top = Math.max(16, y) + 'px';
    el.floats.appendChild(span);
    while (el.floats.children.length > 26) el.floats.removeChild(el.floats.firstChild);
    span.addEventListener('animationend', () => span.remove());
  }

  /* ---- 星尘连锁：1.5 秒内连点累积，每 5 连 +6%，最高 +60% ---- */
  let combo = 0;
  let comboAt = 0;

  const chainBonus = () => Math.min(0.6, Math.floor(combo / 5) * 0.06);

  function renderCombo() {
    const on = combo >= 2;
    el.combo.classList.toggle('hidden', !on);
    if (!on) return;
    const pct = Math.round(chainBonus() * 100);
    el.comboNum.textContent = combo;
    el.comboBonus.textContent = '+' + pct + '%';
    el.comboFill.style.width = pct + '%';
    el.combo.classList.toggle('hot', combo >= 30);
    el.combo.classList.toggle('blazing', combo >= 60);
  }

  function comboStep() {
    const now = performance.now();
    combo = now - comboAt <= CHAIN_WINDOW ? Math.min(combo + 1, 999) : 1;
    comboAt = now;
    if (combo > state.comboBest) state.comboBest = combo;
    renderCombo();
  }

  function comboBreak() {
    if (combo === 0) return;
    combo = 0;
    renderCombo();
  }

  /* ---- 点击星球 ---- */
  const clickStamps = [];
  let blockedAt = 0;

  function clickPlanet(x, y) {
    const now = performance.now();
    while (clickStamps.length && now - clickStamps[0] > 1000) clickStamps.shift();

    if (clickStamps.length >= CLICK_LIMIT) {
      if (now - blockedAt > 2500) {
        blockedAt = now;
        toast('⛔ 手速太快，星尘暂停增长', 1800);
        el.stage.classList.add('blocked');
        setTimeout(() => el.stage.classList.remove('blocked'), 700);
      }
      return;
    }
    clickStamps.push(now);

    comboStep();
    mechClick(); // 熔核星：点一下给熔核加温

    let gain = clickPower() * (1 + chainBonus());
    // 第二宇宙的点击不产星尘，只往坍缩核心灌质量（飘字直接显示质量）
    const u2q = isU2() ? u2ClickMass() : 0;
    if (isU2()) {
      u2Grow(u2q);
      gain = 0;
    } else {
      // 虚空潮汐（第 6 颗星球起）：只给点击收益翻倍。
      // 以前是 fx.js 每 1.2 秒拿「星尘差值」再补一份，卖股票的本金会被一起翻倍。
      if (window.DDFX && window.DDFX.tideOn && window.DDFX.tideOn()) gain *= 2;
      // 风暴与狂热：只放大「升级带来的基础点击」那一段，两者取较大值不叠加。
      // 后期点击主要吃自动产出那部分，所以她们不会把总时长吹短。
      if (stormOn() || frenzyOn()) {
        const mult = Math.max(stormOn() ? STORM_MULT : 1, frenzyOn() ? FRENZY_MULT : 1);
        gain += baseClickPower() * (1 + chainBonus()) * (mult - 1);
      }
    }
    let crit = false;
    let critChain = false;
    if (!isU2() && Math.random() < critChance()) {
      gain *= critMulti() * buffCritMul();
      crit = true;
      // 特殊天赋「暴击连锁」：暴击后再有 30% 概率连爆一次
      if (spOn('x2') && Math.random() < 0.3) {
        gain *= critMulti() * buffCritMul();
        critChain = true;
      }
    }

    // 永恒回响：满层时这一击引爆，回响倍率叠在点击收益上
    let echoBurst = false;
    if (state.world === 9) {
      if (num(state.echo) >= ECHO_MAX) {
        gain *= echoMul();
        state.echo = 0;
        echoBurst = true;
      } else {
        state.echo = clamp(num(state.echo) + 1, 0, ECHO_MAX);
      }
    }
    // 星云星球：点击也给星云值充能
    if (state.world === 8) addNebula(NEB_CLICK);

    state.clicks += 1;
    state.wclicks += 1;
    // 皮卡丘：每 60 次点击跳一下打个气（不产出星尘，纯陪伴）
    if (window.DDPets && DDPets.pikaCheer) {
      try {
        DDPets.pikaCheer();
      } catch (e) {}
    }
    if (!isU2()) {
      state.dust += gain;
      state.total += gain;
    }
    // 扩展包：打怪 / 任务计数 / 星球特性充能都从这里接（出错不能影响正常点击）
    if (window.DDX && typeof window.DDX.onClick === 'function') {
      try {
        window.DDX.onClick(gain, crit, x, y);
      } catch (e) {}
    }


    // 技能能量：点一下 +1，满了提醒一次
    if (state.energy < ENERGY_MAX) state.energy += 1;
    if (state.energy >= ENERGY_MAX && !energyHinted) {
      energyHinted = true;
      toast('⚡ 能量满了，点一下能量环放技能', 2400);
    }

    // 键盘、鼠标、触屏都走 clickPlanet，所以三端都有点击音效
    try {
      if (window.DDFX) DDFX.sfx.click(combo || 0, crit);
    } catch (_) {}

    scene.burst(x, y, crit);
    if (crit) {
      // 暴击：额外一圈光环 + 舞台轻微震动，打击感更明显
      try {
        if (window.DDFX) DDFX.ring(x, y, '#ffd66a');
      } catch (_) {}
      if (el.stage && !reducedMotion()) {
        el.stage.classList.remove('shake');
        void el.stage.offsetWidth;
        el.stage.classList.add('shake');
        setTimeout(() => el.stage.classList.remove('shake'), 260);
      }
    }
    spawnFloatAt(
      isU2()
        ? '+' + fmt(u2q) + ' 质量'
        : echoBurst
          ? '♾️ 回响 +' + fmt(gain)
          : (crit ? '暴击 +' : '+') + fmt(gain),
      crit || echoBurst,
      x,
      y
    );

    // 每 10 连：星尘爆发
    if (combo >= 10 && combo % 10 === 0) {
      const burst = clickPower() * (1 + chainBonus()) * Math.min(combo, 50) * 0.12;
      state.dust += burst;
      state.total += burst;
      spawnFloatAt('💥 连锁爆发 +' + fmt(burst), true, x, y - 34, 'burst');
      scene.kickIt();
      spawnConfetti(16);
      el.combo.classList.remove('burst');
      void el.combo.offsetWidth;
      el.combo.classList.add('burst');
      if (combo % 50 === 0) toast('⚡ ' + combo + ' 连击！星尘爆发 +' + fmt(burst), 2200);
    }

    checkRanks();
    checkAchs();
    // 连点时不必每一下都重排整页：画面反馈靠粒子/浮动数字，
    // 数字由 100ms 心跳补齐，这里 60ms 内只渲染一次
    if (performance.now() - lastRenderAt > 60) render();
  }

  el.stage.addEventListener('pointerdown', e => {
    // 技能按钮、风暴提示这些是界面控件，不能当成「点星球」
    if (e.target.closest('.chip, .skill-hud, .storm-chip, .chest')) return;
    e.preventDefault();
    // 点过跃迁/购买之类的按钮后，焦点留在按钮上会让后续键盘全部失效
    const a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement && typeof a.blur === 'function')
      a.blur();
    const p = stagePoint(e.clientX, e.clientY);
    clickPlanet(p.x, p.y);
  });

  /* ===================== 9.5 点击玩法：能量 / 技能 / 风暴 / 流派 / 赌局 ===================== */

  function hideSkillPop() {
    if (!el.skillPop) return;
    el.skillPop.classList.add('hidden');
    el.skillPop.innerHTML = '';
  }

  function renderEnergy() {
    const pct = clamp(Math.round((state.energy / ENERGY_MAX) * 100), 0, 100);
    if (el.energyPct) setText(el.energyPct, String(pct));
    if (el.energyBtn) {
      el.energyBtn.classList.toggle('full', pct >= 100);
      // 环形进度用 CSS 变量驱动；值没变就不写样式，避免每 100ms 触发一次重绘
      const p = pct + '%';
      if (el.energyBtn.dataset.p !== p) {
        el.energyBtn.dataset.p = p;
        el.energyBtn.style.setProperty('--p', p);
      }
    }
  }

  function renderStorm() {
    if (!el.stormChip) return;
    if (stormOn()) {
      el.stormChip.classList.remove('hidden');
      if (el.stormLeft) setText(el.stormLeft, String(Math.ceil((stormUntil - Date.now()) / 1000)));
    } else {
      el.stormChip.classList.add('hidden');
    }
  }

  // 放技能：消耗满格能量，二选一
  function useSkill(id) {
    if (!SKILLS[id]) return false;
    if (state.energy < ENERGY_MAX) {
      toast('能量 ' + Math.floor(state.energy) + '/' + ENERGY_MAX + '，再点点星球', 1800);
      return false;
    }
    state.energy = 0;
    energyHinted = false;
    const now = Date.now();
    if (id === 'rain') rainUntil = now + RAIN_SECS * 1000;
    else frenzyUntil = now + RAIN_SECS * 1000;
    const s = SKILLS[id];
    toast(s.icon + ' ' + s.name + '！' + s.desc, 2600);
    try {
      if (window.DDFX) DDFX.sfx.mini(true);
    } catch (_) {}
    hideSkillPop();
    renderEnergy();
    render();
    save();
    return true;
  }

  function showSkillPop() {
    if (!el.skillPop) return;
    if (state.energy < ENERGY_MAX) {
      toast('能量 ' + Math.floor(state.energy) + '/' + ENERGY_MAX + '，点星球就能攒', 1800);
      return;
    }
    el.skillPop.innerHTML = Object.keys(SKILLS)
      .map(function (id) {
        const s = SKILLS[id];
        return (
          '<button class="skill-choice" type="button" data-skill="' +
          id +
          '"><b>' +
          s.icon +
          ' ' +
          s.name +
          '</b><span>' +
          s.desc +
          '</span></button>'
        );
      })
      .join('');
    el.skillPop.classList.remove('hidden');
  }

  if (el.mechChip) {
    el.mechChip.addEventListener('click', function (e) {
      e.stopPropagation();
      if (releaseNebula()) render();
      else if (mechId() && mechRelease()) render();
      else if (state.world === 8 && nebOn()) toast('星云涌动进行中', 1400);
      else if (state.world === 9) toast('多点击星球攒回响，满 12 层下一击引爆', 2000);
    });
  }
  if (el.energyBtn) {
    el.energyBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (el.skillPop && !el.skillPop.classList.contains('hidden')) hideSkillPop();
      else showSkillPop();
    });
  }
  if (el.skillPop) {
    el.skillPop.addEventListener('click', function (e) {
      const b = e.target.closest('[data-skill]');
      if (!b) return;
      e.stopPropagation();
      useSkill(b.getAttribute('data-skill'));
    });
  }

  // 星陨如雨：每 100ms 落「半下」点击（= 每秒 5 次），只算基础点击力（clickPower 已含流派倍率）
  let rainFloatAt = 0;
  function rainTick(now) {
    if (!(rainUntil > now)) return;
    const gain = clickPower() * 0.5;
    if (!(gain > 0)) return;
    state.dust += gain;
    state.total += gain;
    if (now - rainFloatAt > 550) {
      rainFloatAt = now;
      spawnFloatAt('☄️ +' + fmt(gain * 2), false, 50 + Math.random() * 60, 40 + Math.random() * 40, 'rain');
    }
  }

  /* ---- 每星球开局三选一 ---- */
  function offerBuff() {
    if (!el.buffModal || !el.buffList) return;
    if (buffOf()) return;
    // 星洞没有「自动产出」这条线，三选一对它意义不大：直接给点石成金，
    // 免得每次落进星洞都先弹一次流派。
    if (isHole(state.world)) {
      state.buff = 'gold';
      return;
    }
    el.buffTitle.textContent = '「' + W().name + '」的流派';
    el.buffList.innerHTML = BUFFS.map(function (b) {
      return (
        '<button class="buff-card" type="button" data-buff="' +
        b.id +
        '"><i>' +
        b.icon +
        '</i><b>' +
        b.name +
        '</b><span>' +
        b.desc +
        '</span><em>' +
        b.line +
        '</em></button>'
      );
    }).join('');
    el.buffModal.classList.remove('hidden');
  }

  function pickBuff(id) {
    let b = null;
    for (let i = 0; i < BUFFS.length; i++) if (BUFFS[i].id === id) b = BUFFS[i];
    if (!b) return;
    state.buff = id;
    el.buffModal.classList.add('hidden');
    toast('🎴 已选「' + b.name + '」：' + b.desc, 3000);
    stashPlanet();
    save();
    render();
  }

  if (el.buffList) {
    el.buffList.addEventListener('click', function (e) {
      const b = e.target.closest('[data-buff]');
      if (!b) return;
      pickBuff(b.getAttribute('data-buff'));
    });
  }

  /* ---- 星尘赌局：50% 翻倍 / 50% 归零，期望值为 0 ---- */
  const RISK_CD = 30000;

  function riskLeft() {
    const r = state.risk || {};
    return Math.max(0, num(r.at) + RISK_CD - Date.now());
  }

  function renderRisk() {
    if (!el.riskTip) return;
    const r = state.risk || {};
    const s =
      '胜负 ' +
      num(r.wins) +
      ':' +
      num(r.losses) +
      ' · 净' +
      (num(r.net) >= 0 ? '+' : '-') +
      fmt(Math.abs(num(r.net))) +
      (riskLeft() > 0 ? ' · 冷却 ' + Math.ceil(riskLeft() / 1000) + 's' : ' · 可以开赌');
    if (el.riskTip.textContent !== s) setText(el.riskTip, s);
  }

  function doBet(pct) {
    const left = riskLeft();
    if (left > 0) {
      toast('赌局冷却中，还要等 ' + Math.ceil(left / 1000) + ' 秒', 1800);
      return false;
    }
    const stake = Math.floor(num(state.dust) * (pct / 100));
    if (!(stake >= 1)) {
      toast('星尘太少，押不了', 1600);
      return false;
    }
    if (!state.risk || typeof state.risk !== 'object')
      state.risk = { at: 0, wins: 0, losses: 0, best: 0, net: 0 };
    const r = state.risk;
    r.at = Date.now();
    if (Math.random() < 0.5) {
      // 赢了：盘面多出赌注本身，累计收入也跟着涨
      state.dust += stake;
      state.total += stake;
      r.wins = num(r.wins) + 1;
      r.net = num(r.net) + stake;
      if (stake > num(r.best)) r.best = stake;
      toast('🎲 赌赢了！+' + fmt(stake) + ' 星尘', 2600);
      try {
        if (window.DDFX) DDFX.sfx.mini(true);
      } catch (_) {}
    } else {
      // 输了：只扣盘面，累计收入不倒退（那本来就不是赚到的）
      state.dust = Math.max(0, num(state.dust) - stake);
      r.losses = num(r.losses) + 1;
      r.net = num(r.net) - stake;
      toast('💸 赌输了，-' + fmt(stake) + ' 星尘', 2600);
      try {
        if (window.DDFX) DDFX.sfx.mini(false);
      } catch (_) {}
    }
    renderRisk();
    render();
    save();
    return true;
  }

  if (el.riskBtns && el.riskBtns.length) {
    Array.prototype.forEach.call(el.riskBtns, function (b) {
      b.addEventListener('click', function () {
        doBet(Number(b.getAttribute('data-pct')) || 0);
      });
    });
  }

  /* ---- 星尘宝箱：舞台上不定时飘来的限时宝箱 ----
     纯手动玩法：不花星尘、不影响挂机，只在场上待 9 秒。
     收益按 clickPower 算（它已经含 3 秒自动产出），所以前期后期都合适。 */
  const CHEST_LIFE = 9000; // 在场上待 9 秒
  const CHEST_GAP_MIN = 52000; // 两只箱子之间至少 52 秒
  const CHEST_GAP_MAX = 98000;
  const CHEST_PITY = 10; // 连续 10 只没出稀有，下一只必保底

  const CHESTS = [
    { id: 'common', name: '普通宝箱', icon: '🎁', w: 65, dust: 40, energy: 0, frenzy: 0, cls: 'c1' },
    { id: 'fine', name: '精良宝箱', icon: '🎁', w: 25, dust: 160, energy: 25, frenzy: 0, cls: 'c2' },
    { id: 'rare', name: '稀有宝箱', icon: '🎁', w: 8, dust: 700, energy: 0, frenzy: 8000, cls: 'c3' },
    { id: 'legend', name: '传说宝箱', icon: '🎁', w: 2, dust: 3000, energy: 100, frenzy: 12000, cls: 'c4' }
  ];
  let chestNode = null;
  let chestPos = { x: 0, y: 0 };
  let chestUntil = 0;
  let chestNextAt = 0;
  let chestSig = '';

  function chestInfo(id) {
    for (let i = 0; i < CHESTS.length; i++) if (CHESTS[i].id === id) return CHESTS[i];
    return CHESTS[0];
  }

  // 抽稀有度：pity 到 7 就不给普通，到 10 只给稀有/传说
  function rollChest() {
    const pity = num(state.chest && state.chest.pity);
    let pool = CHESTS.slice();
    if (pity >= CHEST_PITY - 3) pool = pool.filter(c => c.id !== 'common');
    if (pity >= CHEST_PITY) pool = pool.filter(c => c.id === 'rare' || c.id === 'legend');
    let total = 0;
    for (let i = 0; i < pool.length; i++) total += pool[i].w;
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  function removeChestNode() {
    if (chestNode) {
      const n = chestNode;
      chestNode = null;
      if (n.parentNode) n.parentNode.removeChild(n);
    }
    chestUntil = 0;
  }

  function spawnChest(now) {
    if (!el.chestLayer) return;
    const c = rollChest();
    const w = el.stage.clientWidth || 320;
    const h = el.stage.clientHeight || 320;
    // 只在上半场飘：不挡宠物气泡、连锁条和右下角的能量环
    const x = 56 + Math.random() * Math.max(40, w - 112);
    const y = h * (0.16 + Math.random() * 0.3);
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'chest ' + c.cls;
    node.setAttribute('aria-label', c.name);
    node.innerHTML = '<span>' + c.icon + '</span><i><s></s></i>';
    node.dataset.chest = c.id;
    node.style.left = Math.round(x) + 'px';
    node.style.top = Math.round(y) + 'px';
    const life = node.querySelector('s');
    if (life) life.style.animationDuration = chestLifeMs() + 'ms';
    node.addEventListener('pointerdown', e => e.stopPropagation());
    node.addEventListener('click', function (e) {
      e.stopPropagation();
      openChest(node);
    });
    el.chestLayer.appendChild(node);
    chestNode = node;
    chestPos = { x: x, y: y };
    chestUntil = now + chestLifeMs();
    toast('🎁 ' + c.name + '出现了，9 秒内点它', 2200);
    try {
      if (window.DDFX) DDFX.sfx.world();
    } catch (_) {}
  }

  function openChest(node) {
    if (!node || node !== chestNode) return;
    const c = chestInfo(node.dataset.chest);
    const px = chestPos.x;
    const py = chestPos.y;
    removeChestNode();

    const P = Math.max(1, clickPower());
    const gain = Math.floor(P * c.dust);
    state.dust += gain;
    state.total += gain;
    if (c.energy > 0) state.energy = clamp(state.energy + c.energy, 0, ENERGY_MAX);
    if (c.frenzy > 0) frenzyUntil = Math.max(frenzyUntil, Date.now() + c.frenzy);

    const s = state.chest || (state.chest = { n: 0, pity: 0, count: {}, best: '' });
    if (!s.count || typeof s.count !== 'object') s.count = {};
    s.n = num(s.n) + 1;
    s.count[c.id] = num(s.count[c.id]) + 1;
    if (c.id === 'rare' || c.id === 'legend') {
      s.pity = 0;
      s.best = c.id;
    } else {
      s.pity = Math.min(CHEST_PITY, num(s.pity) + 1);
    }

    node.classList.add('pop');
    setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 420);

    spawnFloatAt(c.icon + ' ' + c.name + ' +' + fmt(gain), true, px, py - 6, 'loot');
    if (c.energy > 0) spawnFloatAt('⚡ +' + c.energy, false, px + 28, py + 24);
    spawnConfetti(c.id === 'legend' ? 36 : c.id === 'rare' ? 24 : 12);
    if (c.frenzy > 0) {
      toast('🔥 ' + Math.round(c.frenzy / 1000) + ' 秒狂热！' + c.name + ' +' + fmt(gain), 2600);
    } else {
      toast(c.icon + ' ' + c.name + '：+' + fmt(gain) + ' 星尘', 2400);
    }
    try {
      if (window.DDFX) DDFX.sfx.rank();
    } catch (_) {}
    renderChest();
    render();
    save();

    // 双黄蛋：普通/精良箱子有 10% 概率当场再掉一只，稀有以上不再连
    if ((c.id === 'common' || c.id === 'fine') && Math.random() < 0.1) {
      toast('🍀 双黄！又掉了一只', 1800);
      setTimeout(function () {
        if (!chestNode) spawnChest(Date.now());
      }, 700);
    }
  }

  // 宝箱磁铁：商店 m6 与特殊天赋 x8 都生效（效果不叠加，只算一次）
  function chestGapMul() {
    return shopChestOn() || spOn('x8') ? 0.5 : 1;
  }
  function chestLifeMs() {
    return shopChestOn() || spOn('x8') ? Math.round(CHEST_LIFE * 1.5) : CHEST_LIFE;
  }

  function chestTick(now) {
    if (!chestNextAt) chestNextAt = now + 40000; // 进游戏先等 40 秒
    if (chestNode) {
      if (now >= chestUntil) {
        const gx = chestPos.x;
        const gy = chestPos.y;
        removeChestNode();
        spawnFloatAt('⏳ 宝箱溜走了', false, gx, gy);
        chestNextAt = now + (CHEST_GAP_MIN + Math.random() * (CHEST_GAP_MAX - CHEST_GAP_MIN)) * chestGapMul();
      }
      return;
    }
    if (now >= chestNextAt) {
      spawnChest(now);
      chestNextAt = now + (CHEST_GAP_MIN + Math.random() * (CHEST_GAP_MAX - CHEST_GAP_MIN)) * chestGapMul();
    }
  }

  function renderChest() {
    const s = state.chest || {};
    const count = s.count || {};
    const sig =
      num(s.n) + '|' + num(s.pity) + '|' + num(count.common) + '|' + num(count.fine) + '|' + num(count.rare) + '|' + num(count.legend);
    if (sig === chestSig) return;
    chestSig = sig;
    if (el.chestShop) {
      el.chestShop.innerHTML = CHESTS.map(function (c) {
        const got = num(count[c.id]);
        return (
          '<span class="' +
          (got > 0 ? 'on' : '') +
          '">' +
          c.icon +
          ' ' +
          c.name +
          ' ' +
          (got > 0 ? '×' + got : '·') +
          '</span>'
        );
      }).join('');
    }
    if (el.chestTip) {
      const n = num(s.n);
      const pity = num(s.pity);
      const txt = n
        ? '已开 ' +
          n +
          ' 只 · ' +
          (pity >= CHEST_PITY ? '下一只必出稀有！' : '再开 ' + (CHEST_PITY - pity) + ' 只保底稀有')
        : '还没开过箱子';
      if (el.chestTip.textContent !== txt) setText(el.chestTip, txt);
    }
  }

  /* 标签页 */
  const tabs = Array.from(document.querySelectorAll('.tab'));
  const panels = {
    up: $('panel-up'),
    asset: $('panel-asset'),
    rank: $('panel-rank'),
    stock: $('panel-stock'),
    pets: $('panel-pets'),
    play: $('panel-play')
  };

  function reducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function switchTab(name) {
    // 排行榜已经搬到星球外面：切标签只当作「打开星际排行页」
    if (name === 'leader') { showLeader(); return; }
    try {
      if (window.DDFX) DDFX.sfx.buy();
    } catch (_) {}
    tabs.forEach(x => x.classList.toggle('active', x.dataset.tab === name));
    Object.keys(panels).forEach(k => {
      if (panels[k]) panels[k].classList.toggle('active', k === name);
    });
    if (name === 'play') renderUni();
  }

  tabs.forEach(t => {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  });

  /* ---- 星际排行页：挂在星球外面，榜单分数 = 所有星球累计星尘之和 ---- */
  let lastLbRender = 0;
  function fmtDur(ms) {
    const m = Math.max(0, Math.floor(num(ms) / 60000));
    if (m < 60) return m + ' 分钟';
    const h = Math.floor(m / 60);
    if (h < 48) return h + ' 小时 ' + (m % 60) + ' 分';
    return Math.floor(h / 24) + ' 天 ' + (h % 24) + ' 小时';
  }

  function renderLeaderStats() {
    const box = gxEl('lbStats');
    const list = gxEl('lbPlanets');
    const total = allPlanetsTotal();
    const ownedPets = Object.keys((state.pets && state.pets.owned) || {}).length;
    const cell = (k, v, sub) =>
      '<div class="lb-stat"><span>' + k + '</span><b>' + v + '</b>' +
      (sub ? '<i>' + sub + '</i>' : '') + '</div>';
    if (box) {
      box.innerHTML =
        cell('榜分 · 全星球星尘', fmt(total), '各星球现在拥有的星尘相加') +
        cell('当前星球星尘', fmt(state.dust), WORLDS[state.world].emoji + ' ' + WORLDS[state.world].name) +
        cell('每秒产出', '+' + fmt(cps()), '股市持仓 ' + fmt(stockHeld())) +
        cell('总点击', fmt(num(state.clicks)), '最高连锁 ' + fmt(num(state.comboBest))) +
        cell('游戏时长', fmtDur(Date.now() - (num(state.startedAt) || Date.now())), '从第一颗星球算起') +
        cell('星章合计', fmt(badgeStockTotal()), '天赋点 ' + fmt(tpNow())) +
        cell('宠物', fmt(ownedPets) + ' 只', '战力 ' + fmt(num(window.DDPets ? DDPets.petPower() : 0))) +
        cell('共振最高', fmt(num(state.resoBest)) + ' 层', '全产出 +' + Math.round(RESO_STEP * num(state.resoBest) * 100) + '%');
    }
    if (list) {
      const top = mainTop();
      let html = '';
      for (let i = 0; i <= top; i++) {
        const t = planetTotalOf(i);
        const pct = total > 0 ? Math.max(2, Math.round((t / total) * 100)) : 0;
        html +=
          '<li class="lb-planet' + (i === state.world ? ' cur' : '') + '">' +
          '<span class="lb-pemoji">' + WORLDS[i].emoji + '</span>' +
          '<span class="lb-pname">' + WORLDS[i].name + '</span>' +
          '<span class="lb-pbar"><i style="width:' + pct + '%"></i></span>' +
          '<b class="lb-ptotal">' + fmt(t) + '</b>' +
          '</li>';
      }
      list.innerHTML = html;
    }
    if (gxEl('lbSub')) gxEl('lbSub').textContent = '榜分 = 全星球星尘 ' + fmt(total);
  }

  function showLeader() {
    const v = $('leaderView');
    if (!v) return;
    renderLeaderStats();
    v.classList.remove('hidden');
    document.body.classList.add('lb-open');
    try {
      if (window.Cloud && Cloud.board) Cloud.board();
      if (window.Cloud && Cloud.admin) Cloud.admin();
    } catch (e) {}
    const sc = v.querySelector('.lb-scroll');
    if (sc) sc.scrollTop = 0;
  }
  function hideLeader() {
    const v = $('leaderView');
    if (v) v.classList.add('hidden');
    document.body.classList.remove('lb-open');
  }
  const lbCloseBtn = $('lbClose');
  if (lbCloseBtn) lbCloseBtn.addEventListener('click', hideLeader);

  // 宇宙面板：事件委托，避免每次刷新 innerHTML 都重新绑一堆监听
  if (el.uniActions) {
    el.uniActions.addEventListener('click', e => {
      const b = e.target.closest('button[data-uni]');
      if (!b) return;
      const act = b.dataset.uni;
      if (act === 'colony') upgradeColony();
      else if (act === 'enter') enterUni2();
      else if (act === 'switch') switchUni();
      else if (act.indexOf('tal:') === 0) buyTalent(act.slice(4));
    });
  }

  /* 玩法按星球逐步开放：没解锁的标签页直接藏起来，
     当前停在被锁的页面上就退回「升级」。 */
  const TAB_FEAT = { stock: 'stock', pets: 'pets', play: 'mini' };

  function hide(id, on) {
    const n = $(id);
    if (n) n.style.display = on ? '' : 'none';
  }

  function applyLocks() {
    let switched = false;
    tabs.forEach(t => {
      const feat = TAB_FEAT[t.dataset.tab];
      const on = !feat || unlocked(feat);
      t.style.display = on ? '' : 'none';
      if (!on && t.classList.contains('active')) switched = true;
    });
    if (switched) switchTab('up');

    hide('reso', unlocked('reso'));
    hide('miniHead', unlocked('mini'));
    hide('miniTip', unlocked('mini'));
    hide('miniList', unlocked('mini'));
    hide('idleTitle', unlocked('idle'));
    hide('idleCard', unlocked('idle'));
    hide('idleClaim', unlocked('idle'));
  }

  /* ===================== 7. 列表 / 图鉴 / 预览 ===================== */

  let upRows = [];
  let assetRows = [];
  let rankRows = [];
  let achRows = [];
  let gachRows = [];

  /* ---- 坍缩核心面板：层数 + 质量进度条，第二宇宙只有这一块 ---- */
  let lastU2Skin = null;
  let collapseFillEl = null,
    collapseRateEl = null,
    collapseNextEl = null,
    collapseLayersEl = null;

  function buildCollapse() {
    if (!el.loom) return;
    collapseFillEl = $('collapseFill');
    collapseRateEl = $('collapseRate');
    collapseNextEl = $('collapseNext');
    collapseLayersEl = $('collapseLayers');
    if (collapseLayersEl) {
      let h = '';
      for (let i = 0; i < 9; i++) h += '<i></i>';
      collapseLayersEl.innerHTML = h;
    }
    const back = $('u2Back');
    if (back && !back.dataset.bound) {
      back.dataset.bound = '1';
      back.addEventListener('click', switchUni);
    }
  }

  const U2_HIDDEN_TABS = ['up', 'asset', 'stock', 'play'];

  function applyU2Skin() {
    const u2 = isU2();
    document.body.classList.toggle('u2', u2);
    const tip = $('rankTip');
    if (tip)
      tip.textContent = u2
        ? '身份不用买：坍缩一层自动升一级，第 9 层就是本宇宙的最后一站。'
        : '每晋一级：星尘 ×2 · 点击力 ×1.75 · 自动产出 +42%。身份只升不降，门槛会按本星球的曲线递增。';
    if (!u2) return;
    const active = tabs.find(x => x.classList.contains('active'));
    if (active && U2_HIDDEN_TABS.indexOf(active.dataset.tab) >= 0) switchTab('rank');
  }

  function renderCollapse() {
    if (!el.loom) return;
    const u2 = isU2();
    if (u2 !== lastU2Skin) {
      lastU2Skin = u2;
      applyU2Skin();
    }
    // 星洞用「星洞核心」面板显示质量与坍缩进度，避免两块面板重复
    const show = u2 && !isHole(state.world);
    el.loom.classList.toggle('hidden', !show);
    if (!show) return;
    if (!collapseFillEl) buildCollapse();
    const U = u2State();
    const need = u2NeedMass();
    const pct = clamp((U.mass / Math.max(1, need)) * 100, 0, 100);
    const cap = W().ranks.length;
    setText(el.loomPower, U.layers >= cap ? '坍缩 ' + U.layers + ' 层 · 已满' : '坍缩 ' + U.layers + ' 层');
    if (collapseFillEl) collapseFillEl.style.width = pct.toFixed(2) + '%';
    if (collapseRateEl)
      setText(collapseRateEl, '质量 +' + fmt(u2Rate()) + '/秒 · 全产出 ×' + u2Mul().toFixed(1));
    if (collapseNextEl) setText(collapseNextEl, '下一层 ' + fmt(U.mass) + ' / ' + fmt(need));
    if (collapseLayersEl) {
      const kids = collapseLayersEl.children;
      for (let i = 0; i < kids.length; i++) kids[i].className = i < Math.min(9, U.layers) ? 'on' : '';
    }
    const petEl = $('collapsePets');
    if (petEl) {
      const b = u2PetBonus();
      const pats = [];
      if (b.rate > 0) pats.push('引力 +' + Math.round(b.rate * 100) + '%');
      if (b.click > 0) pats.push('点击 +' + Math.round(b.click * 100) + '%');
      if (b.dust > 0) pats.push('星尘 +' + Math.round(b.dust * 100) + '%');
      if (b.need > 0) pats.push('门槛 -' + Math.round(b.need * 100) + '%');
      setText(petEl, pats.length ? '🐾 宠物加成：' + pats.join(' · ') : '🐾 宠物加成：还没有宠物上班');
    }
  }

  function buildUpgrades() {
    // 底部提示：本星球已开放几项，后面还会加
    el.shop.innerHTML = '';
    upRows = W()
      .upgrades.slice(0, openUpgrades())
      .map(u => {
        const li = document.createElement('li');
        li.className = 'item';
        li.innerHTML =
          '<div class="item-main">' +
          '<div class="item-name">' +
          u.name +
          '</div>' +
          '<div class="item-desc">' +
          u.desc +
          '</div>' +
          '</div>' +
          '<div class="item-side">' +
          '<div class="item-lv">Lv.0</div>' +
          '<button type="button" class="buy">0</button>' +
          '</div>';

        const btn = li.querySelector('.buy');
        btn.addEventListener('click', () => buyUpgrade(u));
        el.shop.appendChild(li);
        return { u, btn, lv: li.querySelector('.item-lv') };
      });
    const leftUp = W().upgrades.length - upRows.length;
    if (leftUp > 0) {
      const li = document.createElement('li');
      li.className = 'item locked';
      li.innerHTML =
        '<div class="item-main"><div class="item-name">🔒 还有 ' +
        leftUp +
        ' 项升级</div><div class="item-desc">跃迁到下一颗星球后逐步开放</div></div>';
      el.shop.appendChild(li);
    }
  }

  function buildAssets() {
    el.assets.innerHTML = '';
    assetRows = W()
      .assets.slice(0, openAssets())
      .map(a => {
        const li = document.createElement('li');
        li.className = 'item';
        li.innerHTML =
          '<div class="item-main">' +
          '<div class="item-name">' +
          a.icon +
          ' ' +
          a.name +
          '</div>' +
          '<div class="item-desc">每件 +' +
          a.rep +
          ' 声望 · 单价固定</div>' +
          '</div>' +
          '<div class="item-side">' +
          '<div class="item-lv">拥有 0' +
          (a.max ? '/' + a.max : '') +
          '</div>' +
          '<button type="button" class="buy rep-buy">0</button>' +
          '</div>';

        const btn = li.querySelector('.buy');
        btn.addEventListener('click', () => buyAsset(a));
        el.assets.appendChild(li);
        return { a, btn, lv: li.querySelector('.item-lv') };
      });
    const leftAsset = W().assets.length - assetRows.length;
    if (leftAsset > 0) {
      const li = document.createElement('li');
      li.className = 'item locked';
      li.innerHTML =
        '<div class="item-main"><div class="item-name">🔒 还有 ' +
        leftAsset +
        ' 项资产</div><div class="item-desc">跃迁到后面的星球解锁</div></div>';
      el.assets.appendChild(li);
    }
  }

  function buildRanks() {
    el.ranks.innerHTML = '';
    rankRows = W().ranks.map((r, i) => {
      const li = document.createElement('li');
      li.className = 'rank-item';
      li.innerHTML =
        '<span class="rank-emoji">' +
        r.icon +
        '</span>' +
        '<div class="item-main">' +
        '<div class="rank-name">' +
        r.name +
        '</div>' +
        '<div class="rank-req">' +
        (isU2() ? '吞吐 ' + fmt(r.pow || 0) + '/秒' : '累计星尘 ' + fmt(r.dust)) +
        ' · 声望 ' +
        fmt(r.rep) +
        (W().resoNeed && W().resoNeed[i] ? ' · 共振 ' + W().resoNeed[i] + ' 层' : '') +
        (r.cap ? ' · 市值 ' + fmt(r.cap) : '') +
        (r.pet ? ' · 宠物 ' + fmt(r.pet) : '') +
        (r.badge ? ' · 星章 ' + r.badge + '（合计 ' + fmt(badgeStockTotal()) + '）' : '') +
        '</div>' +
        '</div>' +
        '<span class="rank-badge">未达成</span>';

      el.ranks.appendChild(li);
      return { li, badge: li.querySelector('.rank-badge') };
    });
  }

  function achKey(a) {
    return state.world + ':' + a.id;
  }

  function achItem(a, done) {
    const li = document.createElement('li');
    li.className = 'ach-item' + (done ? ' done' : '');
    li.innerHTML =
      '<span class="ach-dot">🏅</span>' +
      '<div class="item-main">' +
      '<div class="item-name">' +
      a.name +
      '</div>' +
      '<div class="item-desc">' +
      a.desc +
      ' · 奖励 ' +
      fmt(a.reward) +
      '</div>' +
      '</div>';
    return li;
  }

  function buildAchs() {
    el.achs.innerHTML = '';
    achRows = W().achs.map(a => {
      const li = achItem(a, !!state.ach[achKey(a)]);
      el.achs.appendChild(li);
      return { a, li };
    });

    el.gachs.innerHTML = '';
    gachRows = GLOBAL_ACHS.map(a => {
      const li = achItem(a, !!state.ach[a.id]);
      el.gachs.appendChild(li);
      return { a, li };
    });
    updateAchCount();
  }

  function updateAchCount() {
    const done = W().achs.filter(a => state.ach[achKey(a)]).length;
    el.achCount.textContent = done + '/' + W().achs.length;
  }

  function worldStatus(i) {
    const top = mainTop();
    if (i === state.world) return state.worldDone ? '身份全满' : '当前星球';
    if (i <= top) return '已点亮';
    if (i === top + 1 && num(state.world) === top) {
      if (!state.worldDone) return '下一站';
      const need = W().gate;
      return state.dust >= need ? '可跃迁 · 门槛已够' : '可跃迁 · 还差 ' + fmt(need - state.dust);
    }
    return '未解锁';
  }

  function buildWorldCards() {
    el.worlds.innerHTML = '';
    WORLDS.forEach((w, i) => {
      if (i === UNI2_FIRST) {
        const sep = document.createElement('li');
        sep.className = 'world-sep';
        sep.innerHTML = '🌌 第二宇宙 · 法则扭曲';
        el.worlds.appendChild(sep);
      }
      const li = document.createElement('li');
      li.className = 'world-card' + (i === state.world ? ' on' : '');
      li.innerHTML =
        (i >= UNI2_FIRST
          ? '<canvas class="mini-planet mini-anomaly" data-w="' + i + '"></canvas>'
          : '<span class="mini-planet" data-w="' + i + '"></span>') +
        '<span class="wc-info">' +
        '<b>' +
        w.name +
        '</b>' +
        '<em>星尘门槛 ' +
        fmt(w.need0) +
        ' 起 · ' +
        w.upgrades.length +
        ' 项升级 · ' +
        w.achs.length +
        ' 成就</em>' +
        '</span>' +
        '<span class="wc-badge">' +
        worldStatus(i) +
        '</span>';
      li.addEventListener('click', () => openPreview(i));
      el.worlds.appendChild(li);
      if (i >= UNI2_FIRST) paintWorldThumb(li.querySelector('.mini-anomaly'), i);
    });
  }

  /* 图鉴里第二宇宙的缩略图：直接借场景的异象绘制函数画一帧静态图，
     所以卡片上看到的就是那颗星球真实的形态，而不是换个颜色的圆球。 */
  function paintWorldThumb(cv, world) {
    if (!cv || !cv.getContext) return;
    var NS = window.PlanetScene;
    if (!NS || !NS.prototype.drawAnomaly) return;
    var box = 40;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(box * dpr);
    cv.height = Math.round(box * dpr);
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box, box);
    try {
      NS.prototype.drawAnomaly.call({
        ctx: ctx,
        world: world,
        r: box * 0.3,
        cx: box / 2,
        cy: box / 2,
        kick: 0,
        reduced: true,
        t: 2.2,
        time: { daylight: 1 }
      });
    } catch (e) {
      /* 缩略图只是装饰，失败就留空，不影响图鉴本身 */
    }
  }

  function closePreview() {
    el.previewModal.classList.add('hidden');
    if (pvScene) {
      pvScene.stop();
      pvScene = null;
    }
    pvIndex = -1;
  }

  function openPreview(i) {
    pvIndex = i;
    const w = WORLDS[i];

    el.pvName.textContent = w.emoji + ' ' + w.name;
    if (w.law && LAWS[w.law]) {
      el.pvName.textContent += ' · ' + LAWS[w.law].name;
    }
    el.pvDesc.textContent =
      (w.law && LAWS[w.law] ? LAWS[w.law].desc + '\n' : '') +
      (i === state.world
        ? '这里就是你现在的家。每升一个身份，星尘门槛乘 ' + w.ranks.length + ' 级递增曲线。'
        : i < mainTop()
            ? '已经点亮过的星球，可以回头看看它现在的天气。'
            : '跃迁到这里后，本星球的星尘、升级、资产、共振层数都会清零，从这颗星球重新发育。');

    const petN =
      window.DDPets && DDPets.PETS[i % DDPets.PETS.length] ? DDPets.PETS[i % DDPets.PETS.length].length : 0;
    el.pvFacts.innerHTML =
      '<div><b>' +
      fmt(w.need0) +
      '</b>首级星尘门槛</div>' +
      '<div><b>' +
      w.upgrades.length +
      '</b>项升级</div>' +
      '<div><b>' +
      petN +
      '</b>只宠物</div>' +
      '<div><b>' +
      w.achs.length +
      '</b>个成就</div>';

    el.pvRanks.innerHTML = w.ranks
      .map(
        r =>
          '<li><span>' +
          r.icon +
          ' ' +
          r.name +
          '</span><em>星尘 ' +
          fmt(r.dust) +
          ' · 声望 ' +
          fmt(r.rep) +
          '</em></li>'
      )
      .join('');

    el.previewModal.classList.remove('hidden');

    if (pvScene) {
      pvScene.stop();
      pvScene = null;
    }
    pvScene = new PlanetScene(el.pvCanvas, { world: i, preview: true, weather: wx });
    if (window.DDPets && DDPets.previewPet) pvScene.setPets([DDPets.previewPet(i)]);
    requestAnimationFrame(() => {
      if (!pvScene) return;
      pvScene.resize();
      pvScene.start();
    });

    updatePreviewGo();
  }

  function updatePreviewGo() {
    if (pvIndex < 0) return;
    const next = WORLDS[state.world + 1];
    const isCur = pvIndex === state.world;
    const isNext = pvIndex === state.world + 1;

    if (isCur) {
      el.pvGo.disabled = true;
      el.pvGo.textContent = '你就在这里';
    } else if (!isNext) {
      el.pvGo.disabled = true;
      el.pvGo.textContent = pvIndex < mainTop() ? '已点亮' : '还不能去';
    } else if (!state.worldDone) {
      el.pvGo.disabled = true;
      el.pvGo.textContent = '🔒 先把本星球身份拿满';
    } else if (state.dust < W().gate) {
      el.pvGo.disabled = true;
      el.pvGo.textContent = '🔒 还需要 ' + fmt(W().gate - state.dust) + ' 星尘';
    } else {
      el.pvGo.disabled = false;
      el.pvGo.textContent = '🚀 跃迁到「' + next.name + '」';
    }
  }

  /* ===================== 8. 购买 / 身份 / 跃迁 ===================== */

  function buyUpgrade(u) {
    const level = state.levels[u.id] || 0;
    if (level >= u.max) return;
    const cost = costOf(u, level);
    // 特殊天赋「命运骰子」：10% 概率免单
    const freeRoll = spOn('x5') && Math.random() < 0.1;
    if (!freeRoll && state.dust < cost) {
      toast('星尘还不够，再攒一下', 1200);
      return;
    }

    if (freeRoll) toast('🎲 命运骰子：这次升级免单！', 2200);
    else state.dust -= cost;
    state.levels[u.id] = level + 1;
    try {
      if (window.DDFX) DDFX.sfx.buy();
    } catch (_) {}
    scene.kickIt();
    checkAchs();
    render();
    save();
  }

  function buyAsset(a) {
    const level = state.assets[a.id] || 0;
    // 连点时按钮还没来得及变灰，这里要给一句反馈，不能让玩家以为买到了
    if (a.max && level >= a.max) {
      toast('「' + a.name + '」已经买满 ' + a.max + ' 件了', 1500);
      return;
    }
    const cost = costOf(a, level);
    if (state.dust < cost) {
      toast('星尘还不够，再攒一下', 1200);
      return;
    }

    state.dust -= cost;
    state.assets[a.id] = level + 1;
    try {
      if (window.DDFX) DDFX.sfx.buy();
    } catch (_) {}

    checkRanks();
    checkAchs();
    render();
    save();
  }

  // 晋升：星尘 ×2 + 点击力 ×RANK_CLICK + 自动产出 +RANK_CPS
  function checkRanks() {
    const ranks = W().ranks;
    let promoted = null;
    let count = 0;

    while (state.rank < ranks.length) {
      const r = ranks[state.rank];
      if (rankReqOK(state.rank)) {
        state.rank += 1;
        state.dust *= 2;
        // 第二宇宙：每晋升一个身份给 1 枚宇宙碎片
        if (isU2()) state.shard = num(state.shard) + 1;
        promoted = r;
        count += 1;
      } else {
        break;
      }
    }

    if (!count) {
      // 身份其实早就满了、却因为旧存档或云端恢复缺了毕业标记，这里补一次结算
      if (state.rank >= ranks.length && !state.worldDone) {
        state.worldDone = true;
        buildWorldCards();
        onWorldDone();
      }
      return;
    }

    save();
    scene.kickIt();
    spawnConfetti(36);
    toast(
      (count > 1 ? '🎖 连升 ' + count + ' 级 → 「' : '🎖 晋升「') +
        promoted.name +
        '」\n星尘 ×2 · 点击力 ×' +
        RANK_CLICK +
        ' · 自动产出 +' +
        Math.round(RANK_CPS * 100) +
        '%',
      3000
    );
    if (window.DDPets) DDPets.speak('big');

    if (state.rank >= ranks.length && !state.worldDone) {
      state.worldDone = true;
      buildWorldCards();
      onWorldDone();
    }
  }

  function onWorldDone() {
    checkAchs();
    if (state.world >= MAIN_LAST) {
      // 永恒星球身份全满 = 通关，整款游戏到这里结束
      state.cleared = true;
      save();
      spawnConfetti(80);
      setTimeout(() => showClear(), 800);
    } else {
      save();
      spawnConfetti(60);
      toast('🏁 「' + W().name + '」身份全满！攒够 ' + fmt(W().gate) + ' 星尘就能跃迁', 4200);
    }
  }

  // 跃迁：清空本星球，换一套数值，去更容易赚钱的下一颗
  function travel() {
    const next = WORLDS[state.world + 1];
    if (!next || !state.worldDone || state.dust < W().gate) return false;
    // 记下旧星球的自动收集速率，跃迁后它仍在后台产星尘
    if (state.auto && state.auto.rates) state.auto.rates[state.world] = cps();
    // 旧星球进度原样存进 pdata，绝不和新星球混用
    stashPlanet();
    state.world += 1;
    // maxWorld 只记主线星球（金曜星是卫星，没有序号）
    if (state.world <= MAIN_LAST) state.maxWorld = Math.max(num(state.maxWorld), state.world);
    // 特殊天赋「量子跃迁」：跃迁时保留 30% 星尘带过去
    const carried = spOn('x4') ? (Number(state.dust) || 0) * 0.3 : 0;
    state.dust = 0;
    loadPlanet(state.world); // 装回目标星球自己的进度（没有就是全新的）
    if (carried > 0) {
      // 带过去的只是「手上的钱」，不算新收入，所以不进 total（不抬榜分和身份）
      state.dust += carried;
    }
    clickStamps.length = 0;
    pendingGain = 0;
    comboBreak();

    applyWorld();
    // 记下跃迁这一刻带过来的持仓市值：新星球算浮盈时扣掉它，
    // 否则跨星球留着的持仓会按新价格放大，白送新星球的身份。
    if (state.stocks) {
      if (!state.stocks.base || typeof state.stocks.base !== 'object') state.stocks.base = {};
      state.stocks.base[state.world] = capital();
    }
    scene.setWorld(state.world);
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    save();
    render();
    doFlash();
    checkAchs();

    if (window.DDPets) DDPets.onWorldEnter();
    // 新星球的流派：跃迁落地后立刻三选一（旧星球的选择不会带过来）
    if (!buffOf()) setTimeout(offerBuff, 900);
    // 跃迁按钮在模态里，点完焦点留在按钮上会让新世界的键盘全部失效
    const act = document.activeElement;
    if (act && act !== document.body && typeof act.blur === 'function') act.blur();
    if (next.uni2) {
      state.shard = num(state.shard) + 2;
      save();
      toast('🌌 宇宙碎片 +2（累计 ' + state.shard + '）', 2600);
    }
    const fresh = Object.keys(FEAT_MIN).filter(k => FEAT_MIN[k] === state.world);
    try {
      if (window.DDFX) DDFX.sfx.world();
    } catch (_) {}
    toast(
      '🚀 抵达「' +
        next.name +
        '」· 首级门槛 ' +
        fmt(next.need0) +
        ' 星尘' +
        (fresh.length ? '\n新玩法：' + fresh.map(k => FEAT_NAMES[k]).join('、') : ''),
      3800
    );
    return true;
  }

  /* ---- 主页配色自定义 ----
     只改「主页」这一套变量（背景墙、按钮、面板、顶部数字）；
     星球里的配色是各颗星球写死的，不跟自定义走，
     所以这里不会跑到星图卡片和星球内部去。 */
  const THEME_PRESETS = [
    { id: 'mist', name: '晨雾紫', h: 258, s: 0.52 },
    { id: 'sea', name: '深海青', h: 200, s: 0.6 },
    { id: 'amber', name: '琥珀金', h: 38, s: 0.62 },
    { id: 'coral', name: '珊瑚橙', h: 16, s: 0.66 },
    { id: 'lime', name: '青柠', h: 96, s: 0.46 },
    { id: 'rose', name: '玫瑰粉', h: 338, s: 0.55 },
    { id: 'ice', name: '冰银蓝', h: 212, s: 0.3 },
    { id: 'aurora', name: '极光绿', h: 168, s: 0.5 }
  ];
  function hslRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function hslCss(h, s, l, a) {
    const c = hslRgb(h, s, l);
    return a == null ? 'rgb(' + c.join(',') + ')' : 'rgba(' + c.join(',') + ',' + a + ')';
  }
  // 由「主色相 + 饱和」推一整套深色主题：主色亮一点当按钮，背景暗下去才有层次
  function themePalette(h, s) {
    const acc = hslRgb(h, s, 0.72);
    return {
      '--acc': hslCss(h, s, 0.72),
      '--acc2': hslCss(h, Math.min(1, s * 0.5), 0.93),
      '--acc-d': hslCss(h, Math.min(1, s * 1.05), 0.45),
      '--acc-soft': 'rgba(' + acc.join(',') + ',0.2)',
      '--glow': 'rgba(' + acc.join(',') + ',0.32)',
      '--glow-rgb': acc.join(', '),
      '--bg1': hslCss(h, Math.min(1, s * 0.72), 0.2),
      '--bg2': hslCss(h - 22, Math.min(1, s * 0.6), 0.13),
      '--bg3': hslCss(h, Math.min(1, s * 0.5), 0.05),
      '--panel': hslCss(h, Math.min(1, s * 0.42), 0.09)
    };
  }
  const THEME_VARS = ['--acc', '--acc2', '--acc-d', '--acc-soft', '--glow', '--glow-rgb', '--bg1', '--bg2', '--bg3', '--panel'];
  function applyTheme() {
    const body = document.body;
    if (!body) return;
    THEME_VARS.forEach(k => body.style.removeProperty(k));
    const t = state && state.theme;
    if (!t || !(num(t.h) >= 0)) {
      body.removeAttribute('data-theme');
      return;
    }
    const p = themePalette(num(t.h), clamp(num(t.s) || 0.55, 0.05, 1));
    for (const k in p) body.style.setProperty(k, p[k]);
    body.dataset.theme = 'custom';
  }
  function setTheme(next) {
    state.theme = next;
    applyTheme();
    save();
    paintTheme();
  }
  function paintTheme() {
    const grid = $('themeGrid');
    if (!grid) return;
    let html = '';
    THEME_PRESETS.forEach(p => {
      const on = !!(state.theme && state.theme.id === p.id);
      html +=
        '<button type="button" class="theme-dot' + (on ? ' on' : '') + '" data-theme-id="' + p.id + '">' +
        '<i style="background:' + hslCss(p.h, Math.min(1, p.s), 0.72) + '"></i>' +
        '<span>' + p.name + '</span></button>';
    });
    grid.innerHTML = html;
    const hue = $('themeHue');
    if (hue) hue.value = state.theme ? Math.round(state.theme.h) : 210;
    const hv = $('themeHueVal');
    if (hv) hv.textContent = (hue ? hue.value : '210') + '°';
    const sw = $('themeSwatch');
    if (sw) sw.style.background = state.theme ? hslCss(state.theme.h, state.theme.s, 0.72) : 'transparent';
    const auto = $('themeAuto');
    if (auto) auto.textContent = state.theme ? '跟随星球（关闭自定义）' : '正在跟随星球';
    const setVal = $('setThemeVal');
    if (setVal) {
      const preset = state.theme ? THEME_PRESETS.find(x => x.id === state.theme.id) : null;
      setVal.textContent = state.theme
        ? preset
          ? preset.name
          : '自定义 ' + Math.round(state.theme.h) + '°'
        : '跟随星球';
    }
  }

  function applyWorld() {
    document.body.dataset.world = String(state.world);
  }

  function doFlash() {
    el.flash.classList.remove('on');
    void el.flash.offsetWidth;
    el.flash.classList.add('on');
  }

  let confettiTimer = 0;
  function spawnConfetti(count) {
    el.confetti.innerHTML = '';
    const colors = ['#d8b25a', '#7e9cb0', '#8fa9a3', '#b5654f', '#a8b87b'];
    const n = count || 60;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = 1.6 + Math.random() * 1.8 + 's';
      p.style.animationDelay = Math.random() * 0.9 + 's';
      el.confetti.appendChild(p);
    }
    clearTimeout(confettiTimer);
    confettiTimer = setTimeout(() => {
      el.confetti.innerHTML = '';
    }, 4200);
  }

  let clearMode = '';
  function showClear() {
    clearMode = 'u1';
    el.clearEmoji.textContent = '🏆';
    el.clearTitle.textContent = '恭喜通关！';
    el.clearSub.textContent = '从一粒尘埃到永恒之主，十颗星球都被你点亮了。';

    const mins = Math.max(1, Math.floor((Date.now() - state.startedAt) / 60000));
    el.clearStats.innerHTML =
      '<div><b>8</b>星球</div>' +
      '<div><b>' +
      fmt(badgeStockTotal()) +
      '</b>星章</div>' +
      '<div><b>' +
      fmt(state.stats.trades) +
      '</b>交易</div>' +
      '<div><b>' +
      mins +
      ' 分钟</b>用时</div>';

    spawnConfetti(90);
    el.clear.classList.remove('hidden');
  }

  /* ---- 第二宇宙：殖民 / 宇宙碎片 / 天赋 ---- */
  const COLONY_MAX = 5;
  const colonyCost = () =>
    Math.round(W().need0 * 0.6 * Math.pow(colonyLevel() + 1, 2.4) * (lawId() === 'colony' ? 0.85 : 1));
  const TALENTS = [
    { id: 'prod', name: '宇宙增殖', desc: '全局产出 +8% / 级' },
    { id: 'click', name: '星尘之触', desc: '点击收益 +15% / 级' },
    { id: 'offline', name: '长眠采集', desc: '离线效率 +6% / 级' }
  ];
  const talentCost = id => 1 + Math.floor(num(state.tal && state.tal[id]) / 2);

  function upgradeColony() {
    if (!isU2()) return;
    const lv = colonyLevel();
    if (lv >= COLONY_MAX) return toast('这颗星球已经殖民满级了');
    const c = colonyCost();
    if (state.dust < c) return toast('星尘不够，需要 ' + fmt(c));
    state.dust -= c;
    state.colony = state.colony || {};
    state.colony[state.world] = lv + 1;
    state.shard = num(state.shard) + 2;
    toast(
      '🛰️ 殖民等级 ' + (lv + 1) + ' · 产出 +' + (lawId() === 'colony' ? 24 : 12) * (lv + 1) + '% · 宇宙碎片 +2',
      3000
    );
    renderUni();
    save();
  }

  function buyTalent(id) {
    state.tal = Object.assign({ prod: 0, click: 0, offline: 0 }, state.tal || {});
    const lv = num(state.tal[id]);
    if (lv >= 10) return toast('这个天赋已经满级');
    const c = talentCost(id);
    if (num(state.shard) < c) return toast('宇宙碎片不够，需要 ' + c);
    state.shard -= c;
    state.tal[id] = lv + 1;
    toast('🌌 天赋「' + (TALENTS.find(t => t.id === id) || {}).name + '」+1', 2200);
    renderUni();
    save();
  }

  function renderUni() {
    if (!el.uniTip || !el.uniStats) return;
    if (!isU2()) {
      el.uniTip.innerHTML = state.cleared
        ? '十颗星球已全部通关，恭喜毕业。'
        : '通关十颗星球（每颗身份刷满）即毕业；第二宇宙已关闭。';
      el.uniStats.innerHTML = '<div><b>' + fmt(state.shard) + '</b><span>宇宙碎片</span></div>';
      // 第二宇宙已关闭，第十颗星球通关即毕业
      const canEnter = false;
      el.uniActions.innerHTML = '';
      return;
    }
    const l = LAWS[lawId()];
    el.uniTip.innerHTML = l ? '<b>' + l.icon + ' ' + l.name + '</b>　' + l.desc : '第二宇宙';
    el.uniStats.innerHTML =
      '<div><b>' + fmt(state.shard) + '</b><span>宇宙碎片</span></div>' +
      '<div><b>' + colonyLevel() + '/' + COLONY_MAX + '</b><span>殖民等级</span></div>' +
      '<div><b>' + num(state.tal.prod) + '/' + num(state.tal.click) + '/' + num(state.tal.offline) +
      '</b><span>天赋 产/点/挂</span></div>';
    let html = '<button data-uni="switch" type="button">🔁 回到第一宇宙</button>';
    if (colonyLevel() < COLONY_MAX) {
      html +=
        '<button data-uni="colony" type="button">🛰️ 升级殖民 · ' + fmt(colonyCost()) + ' 星尘</button>';
    } else {
      html += '<button type="button" disabled>🛰️ 殖民已满级</button>';
    }
    TALENTS.forEach(t => {
      const lv = num(state.tal && state.tal[t.id]);
      html +=
        '<button data-uni="tal:' + t.id + '" type="button"' + (lv >= 10 ? ' disabled' : '') + '>' +
        t.name + ' ' + lv + '/10 · ' + (lv >= 10 ? '满级' : talentCost(t.id) + ' 碎片') + '</button>';
    });
    el.uniActions.innerHTML = html;
  }

  // 从终焉星球跳进第二宇宙（不要求攒够 gate，身份全满就够）
  function enterUni2() {
    // v4：第二宇宙入口已关闭
    toast('第二宇宙已关闭，十颗星球通关即毕业', 2400);
    return;
    if (state.world !== UNI2_FIRST - 1 || !state.worldDone) {
      toast('先把第一宇宙最后一颗星球身份刷满');
      return;
    }
    stashPlanet();
    state.world = UNI2_FIRST;
    // 进入第二宇宙不清钱包：玩家在两个宇宙之间来回切时会带着干粮，
    // 免得上上下下反复把星尘丢光。
    loadPlanet(state.world);
    clickStamps.length = 0;
    pendingGain = 0;
    comboBreak();
    applyWorld();
    if (state.stocks) {
      if (!state.stocks.base || typeof state.stocks.base !== 'object') state.stocks.base = {};
      state.stocks.base[state.world] = capital();
    }
    if (window.DDScene) window.DDScene.setWorld(state.world);
    else scene.setWorld(state.world);
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    state.shard = num(state.shard) + 2;
    save();
    render();
    doFlash();
    checkAchs();
    if (window.DDPets) DDPets.onWorldEnter();
    if (!buffOf()) setTimeout(offerBuff, 900);
    clearMode = '';
    el.clear.classList.add('hidden');
    el.confetti.innerHTML = '';
    try {
      if (window.DDFX) DDFX.sfx.world();
    } catch (_) {}
    toast('🌌 奇点跃迁 · 抵达「引力星」\n法则：' + LAWS.gravity.desc, 4200);
  }

  // 两个宇宙之间来回切：进度都按星球存在 pdata 里，不会互相覆盖
  function switchUni() {
    if (!isU2()) {
      if (!state.cleared) return toast('打通第一宇宙之后才能去第二宇宙');
      return enterUni2();
    }
    stashPlanet();
    state.world = UNI2_FIRST - 1;
    loadPlanet(state.world);
    clickStamps.length = 0;
    pendingGain = 0;
    comboBreak();
    applyWorld();
    if (state.stocks) {
      if (!state.stocks.base || typeof state.stocks.base !== 'object') state.stocks.base = {};
      state.stocks.base[state.world] = capital();
    }
    scene.setWorld(state.world);
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    renderUni();
    save();
    render();
    doFlash();
    if (window.DDPets) DDPets.onWorldEnter();
    toast('🌍 回到第一宇宙「' + W().name + '」', 2600);
  }

  /* ===================== 9. 星核共振 ===================== */

  // 按住蓄力：指示条在 0~1 之间来回跑，松手时落在绿区就算成功
  const reso = {
    charging: false,
    p: 0,
    dir: 1,
    zoneAt: 0.5,
    zoneW: 0.26,
    last: 0,
    coolUntil: 0,
    raf: 0,
    startedAt: 0,
    frames: 0
  };
  const RESO_MIN_HOLD = 160; // 压住不足这么久就松手：算误触，直接取消，不判定、不掉层
  const RESO_MIN_TRAVEL = 0.06; // 指针几乎没走动（不到 6%）就松手：同样算误触，不判负
  const RESO_MIN_FRAMES = 3; // 蓄力期间至少真的渲染过 3 帧，否则说明指针没动起来

  const resoZoneWidth = () => Math.max(0.11, 0.3 - state.reso * 0.018);
  const resoNeedFor = rank => (W().resoNeed && W().resoNeed[rank]) || 0;

  function resoDraw() {
    if (el.resoNeedle) el.resoNeedle.style.left = (reso.p * 100).toFixed(2) + '%';
  }

  function resoLoop(ts) {
    if (!reso.charging) return;
    if (Date.now() - reso.startedAt > 8000) {
      resoCancel();
      return;
    } // 卡住保护
    reso.frames += 1;
    const dt = reso.last ? Math.min(80, ts - reso.last) : 16;
    reso.last = ts;
    reso.p += (dt / 1100) * reso.dir;
    if (reso.p >= 1) {
      reso.p = 1;
      reso.dir = -1;
    }
    if (reso.p <= 0) {
      reso.p = 0;
      reso.dir = 1;
    }
    resoDraw();
    reso.raf = requestAnimationFrame(resoLoop);
  }

  // 共振按钮只显示图标，不显示可被长按选中的文字；状态通过 data-on / aria-label 表达
  function paintResoBtn(mode, cd) {
    if (!el.resoBtn) return;
    const ico = el.resoBtn.querySelector('.reso-ico');
    if (ico) ico.textContent = mode === 'cool' ? '⌛' : '◉';
    el.resoBtn.dataset.on = mode === 'charge' ? '1' : '0';
    el.resoBtn.setAttribute(
      'aria-label',
      mode === 'charge'
        ? '松手锁定'
        : mode === 'cool'
          ? '冷却 ' + Math.ceil((cd || 0) / 1000) + ' 秒'
          : '按住蓄力，进绿区松手'
    );
  }

  function resoStart() {
    if (!unlocked('reso')) return;
    if (reso.charging || Date.now() < reso.coolUntil) return;
    reso.charging = true;
    reso.startedAt = Date.now();
    reso.p = 0;
    reso.dir = 1;
    reso.last = 0;
    reso.frames = 0;
    reso.zoneW = resoZoneWidth();
    reso.zoneAt = 0.2 + reso.zoneW / 2 + Math.random() * (0.6 - reso.zoneW);
    el.resoZone.style.left = ((reso.zoneAt - reso.zoneW / 2) * 100).toFixed(2) + '%';
    el.resoZone.style.width = (reso.zoneW * 100).toFixed(2) + '%';
    el.resoRoot.classList.add('on');
    paintResoBtn('charge');
    resoDraw();
    // 先把动画循环启动起来：音效出任何问题都不能让指针停在起点
    reso.raf = requestAnimationFrame(resoLoop);
    try {
      if (window.DDFX) DDFX.sfx.resoCharge();
    } catch (_) {}
  }

  function resoCancel() {
    if (!reso.charging) return;
    reso.charging = false;
    cancelAnimationFrame(reso.raf);
    reso.last = 0;
    el.resoRoot.classList.remove('on');
    paintResoBtn('idle');
    renderReso();
  }

  function resoLock() {
    if (!reso.charging) return;
    const held = Date.now() - (reso.startedAt || 0);
    // 三种情况都算误触：按得太短、指针几乎没动、蓄力循环没真正跑起来。
    // 这几种情况下玩家根本没机会把指针送进绿区，判负是不公平的。
    if (held < RESO_MIN_HOLD || reso.p < RESO_MIN_TRAVEL || reso.frames < RESO_MIN_FRAMES) {
      resoCancel();
      return;
    }
    reso.charging = false;
    cancelAnimationFrame(reso.raf);
    el.resoRoot.classList.remove('on');
    paintResoBtn('idle');

    const hit = Math.abs(reso.p - reso.zoneAt) <= reso.zoneW / 2;
    if (hit) {
      state.reso = Math.min(RESO_MAX, state.reso + 1);
      state.resoBest = Math.max(state.resoBest, state.reso);
      state.resoHits += 1;
      state.resoLastAt = Date.now();
      const burst = clickPower() * (10 + state.reso * 5);
      state.dust += burst;
      state.total += burst;
      spawnFloatAt(
        '⚡ 共振 +' + fmt(burst),
        true,
        (el.stage.clientWidth || 320) / 2,
        (el.stage.clientHeight || 320) * 0.4,
        'reso'
      );
      if (window.DDFX) DDFX.sfx.reso(state.reso);
      scene.kickIt();
      spawnConfetti(10);
      toast(
        '⚡ 共振成功 · ' + state.reso + ' 层，全产出 +' + Math.round((resoMult() - 1) * 100) + '%',
        2200
      );
      if (state.reso >= 2 && window.DDPets) DDPets.speak('big');
      checkRanks();
      checkAchs();
    } else {
      state.resoMiss += 1;
      state.reso = Math.max(0, state.reso - 1);
      state.resoLastAt = Date.now();
      if (window.DDFX) DDFX.sfx.resoMiss();
      reso.coolUntil = Date.now() + 2200;
      toast('💨 节奏歪了，共振掉到 ' + state.reso + ' 层', 1800);
    }
    render();
    save();
  }

  function resoTick() {
    if (spOn('x6')) return; // 共鸣永动：层数不再随时间衰减
    if (state.reso <= 0) return;
    if (Date.now() - (state.resoLastAt || 0) < RESO_DECAY_MS) return;
    state.reso -= 1;
    if (window.DDFX) DDFX.sfx.resoDecay();
    state.resoLastAt = Date.now();
    toast('🌫 星核冷却，共振降到 ' + state.reso + ' 层', 1600);
    render();
  }

  function renderReso() {
    if (!el.resoLayers) return;
    const need = resoNeedFor(state.rank);
    el.resoLayers.textContent =
      '共振 ' +
      state.reso +
      '/' +
      RESO_MAX +
      ' 层 · 全产出 +' +
      Math.round((resoMult() - 1) * 100) +
      '%';
    el.resoLayers.classList.toggle('need', state.reso < need);
    const cd = Math.max(0, reso.coolUntil - Date.now());
    if (reso.charging) {
      paintResoBtn('charge');
    } else if (cd > 0) {
      paintResoBtn('cool', cd);
    } else {
      paintResoBtn('idle');
    }
    el.resoBtn.disabled = cd > 0;
    if (el.resoHint) {
      el.resoHint.textContent = need > 0 ? '下一个身份要共振 ' + need + ' 层' : '先把层数堆起来';
    }
  }

  if (el.resoBtn) {
    // 按下时抓住指针：手指出界/轻微滑动也不会中断蓄力；系统手势取消只中止蓄力，不判负
    el.resoBtn.addEventListener('pointerdown', e => {
      e.preventDefault();
      try {
        el.resoBtn.setPointerCapture(e.pointerId);
      } catch (_) {}
      resoStart();
    });
    el.resoBtn.addEventListener('pointerup', e => {
      e.preventDefault();
      resoLock();
    });
    el.resoBtn.addEventListener('pointercancel', resoCancel);
    el.resoBtn.addEventListener('lostpointercapture', () => {
      if (reso.charging) resoCancel();
    });
    el.resoBtn.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('pointerup', () => {
      if (reso.charging) resoLock();
    });
    window.addEventListener('pointercancel', () => {
      if (reso.charging) resoCancel();
    });
  }

  /* ========== 键盘操作：空格/回车点星球，按住 Q 蓄力共振 ==========
     外接键盘和蓝牙键盘都能用；输入框/按钮聚焦时不抢键。 */
  // 元素自己或任意一层祖先被藏起来（display:none / visibility:hidden）
  function elHidden(n) {
    for (var i = 0; n && i < 12; i++, n = n.parentElement) {
      var cs = null;
      try {
        cs = getComputedStyle(n);
      } catch (_) {
        return false;
      }
      if (!cs) return false;
      if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    }
    return false;
  }
  // 焦点还在输入框上时，键盘按键会先被输入法吃掉，到不了页面：
  // 所以「不在输入」的任何时刻都要把焦点从输入框摘掉，否则表现就是
  // 开头能连点、登录或打字之后键盘突然全部失效。
  function blurField() {
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) return;
    const tag = (a.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || a.isContentEditable) {
      try {
        a.blur();
      } catch (_) {}
    }
  }
  function keyOwnedByUI() {
    const a = document.activeElement;
    if (!a || a === document.body) return false;
    const tag = (a.tagName || '').toUpperCase();
    // 按钮/链接拿到焦点后不能吞掉键盘：点过共振按钮再按键就全哑了
    if (tag === 'BUTTON' || tag === 'A') {
      try {
        a.blur();
      } catch (_) {}
      return false;
    }
    const isField =
      tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || a.isContentEditable;
    if (!isField) return false;
    // 输入框已经看不见了（登录门关了、面板切走了）却还占着焦点：这种输入框不该再吃键盘
    if (elHidden(a) || !a.getClientRects().length) {
      try {
        a.blur();
      } catch (_) {}
      return false;
    }
    return true;
  }
  // 点输入框以外的地方 = 收起输入法，把键盘还给星球
  document.addEventListener(
    'pointerdown',
    function (e) {
      const t = e.target;
      if (!t) return;
      const tag = (t.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
      if (t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      // 登录门里的「登录 / 注册」按钮别提前收键盘：手机上一收键盘整个门会跳位，按钮就点空了
      if (t.closest && t.closest('#loginGate')) return;
      blurField();
    },
    true
  );
  // 切走再切回来时，别让隐藏的输入框继续霸占焦点
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) blurField();
  });
  // 开场关闭有两种方式：playIntro 加 .hidden，index.html 的兜底脚本直接
  // style.display='none'。只认 classList 的话，兜底关掉之后键盘会永远失效。
  function introOpen() {
    var n = el.intro;
    if (!n) return false;
    if (n.classList.contains('hidden')) return false;
    if (n.style.display === 'none') return false;
    return true;
  }
  function keyClick() {
    if (!el.stage) return;
    let r = el.stage.getBoundingClientRect();
    if (!r.width || !r.height) {
      // 某些世界/布局下量不到尺寸，退回视口中心，避免键盘整个失灵
      r = { left: 0, top: 0, width: window.innerWidth || 320, height: window.innerHeight || 480 };
    }
    const jx = (Math.random() - 0.5) * r.width * 0.4;
    const jy = (Math.random() - 0.5) * r.height * 0.4;
    const p = stagePoint(r.left + r.width / 2 + jx, r.top + r.height / 2 + jy);
    clickPlanet(p.x, p.y);
  }
  // 键盘只认「按下」这一步：任意可打印键点星球，按住 Q 蓄力共振。
  // 蓝牙键盘的键码五花八门，所以不仅看 e.key，也看 e.code 和 Unidentified/Process 兜底。
  const KEY_DEAD = new Set([
    'Shift',
    'Control',
    'Alt',
    'Meta',
    'CapsLock',
    'NumLock',
    'ScrollLock',
    'Tab',
    'Escape',
    'Backspace',
    'Delete',
    'Insert',
    'Home',
    'End',
    'PageUp',
    'PageDown',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ContextMenu',
    'Dead',
    'Fn'
  ]);
  const isResoKey = e => e.code === 'KeyQ' || e.key === 'q' || e.key === 'Q';
  function isClickKey(e) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') return true;
    if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter') return true;
    // 部分安卓/输入法键盘只给 Unidentified/Process，也当成点击，避免整片按键没反应
    if (e.key === 'Unidentified' || e.key === 'Process') return true;
    if (!e.key) return false;
    if (/^F\d{1,2}$/.test(e.key)) return false;
    if (KEY_DEAD.has(e.key)) return false;
    return e.key.length === 1; // 字母、数字、符号、小键盘数字全算点击
  }
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (keyOwnedByUI() || introOpen()) return;
    if (isResoKey(e) && unlocked('reso')) {
      if (e.repeat) return;
      if (!el.resoBtn || reso.charging) return;
      e.preventDefault();
      resoStart();
      return;
    }
    if (isClickKey(e)) {
      e.preventDefault();
      keyClick();
    }
  }
  function onKeyUp(e) {
    if (!isResoKey(e)) return;
    if (reso.charging) {
      e.preventDefault();
      resoLock();
    }
  }
  // 捕获阶段监听：有些键盘/页面的冒泡会被别处截断
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', () => {
    if (reso.charging) resoCancel();
  });

  /* ===================== 10. 成就 ===================== */

  function checkAchs() {
    let last = null;

    for (const a of W().achs) {
      const key = achKey(a);
      if (!state.ach[key] && a.ok()) {
        state.ach[key] = true;
        state.dust += a.reward;
        state.total += a.reward;
        last = a;
      }
    }

    for (const a of GLOBAL_ACHS) {
      if (!state.ach[a.id] && a.ok()) {
        state.ach[a.id] = true;
        state.dust += a.reward;
        state.total += a.reward;
        last = a;
      }
    }

    if (last) {
      toast('🏅 解锁成就「' + last.name + '」+' + fmt(last.reward) + ' 星尘', 2600);
      updateAchCount();
      save();
      checkRanks();
    }
  }

  /* ===================== 11. 渲染 ===================== */

  function renderClock() {
    const ti = SceneKit.timeInfo();
    el.timeChip.textContent = ti.phaseIcon + ' ' + ti.phaseName + ' ' + ti.clock;
    document.body.dataset.phase = ti.phase;

    // 时段氛围光跟着当前星球的主色走，不再用固定的暖棕
    const A = 'var(--glow-rgb)';
    const bg = {
      dawn: 'radial-gradient(120% 70% at 50% -10%, rgba(' + A + ', .15), transparent 62%)',
      day: 'radial-gradient(120% 70% at 50% -10%, rgba(' + A + ', .10), transparent 62%)',
      dusk: 'radial-gradient(120% 70% at 50% -10%, rgba(' + A + ', .17), transparent 62%)',
      night: 'radial-gradient(140% 90% at 50% -20%, rgba(3, 4, 8, .55), transparent 72%)'
    };
    el.ambient.style.background = bg[ti.phase] || bg.night;
    paintSky();
  }

  /* ---- 每日天象：顶栏按钮 / 星系页横条 / 说明弹窗 三处共用一份数据 ---- */
  let _skyLastKey = '';
  function paintSky() {
    const s = skyToday();
    const chip = $('skyChip');
    if (chip && chip.textContent !== s.icon + ' ' + s.name) chip.textContent = s.icon + ' ' + s.name;
    const gx = $('gxSky');
    if (gx) {
      gx.innerHTML =
        '<span class="gx-sky-ico">' + s.icon + '</span>' +
        '<span class="gx-sky-txt"><b>今日天象 · ' + s.name + '</b><em>' + s.desc + '</em></span>' +
        '<span class="gx-sky-more">详情 ›</span>';
    }
    const body = $('skyBody');
    if (body) {
      body.innerHTML =
        '<div class="sky-hero"><span class="sky-ico">' + s.icon + '</span>' +
        '<div class="sky-hero-txt"><b>' + s.name + '</b><em>' + s.desc + '</em></div></div>' +
        '<p class="sky-tip">天象每天 0 点换一次，全服当天看到的是同一个。它只影响产出、点击、暴击率和离线收益，' +
        '不改存档、排行和已有进度；带「×0.85」这类的是当天的代价，净收益仍然是正的。</p>';
    }
    // 跨天时给一句提示，免得玩家以为数值突然变了
    if (_skyLastKey && _skyLastKey !== _skyKey) {
      try { flashTip('天象变了：' + s.icon + ' ' + s.name + ' · ' + s.desc, 4000); } catch (e) {}
    }
    _skyLastKey = _skyKey;
  }

  let lastLockWorld = -1;
  function applyLocksOnce() {
    if (lastLockWorld === state.world) return;
    lastLockWorld = state.world;
    applyLocks();
  }

  // 把场上无人机数量同步给场景（数量没变就不动，免得动画被重置）
  let lastDroneN = -1;
  function syncDrones() {
    const n = droneCount();
    if (n === lastDroneN) return;
    lastDroneN = n;
    if (scene && scene.setDrones) scene.setDrones(n);
  }

  let lastUniRender = 0;
  let mechLastReady = false;
  function renderMech() {
    const chip = el.mechChip;
    if (!chip) return;
    const mid = mechId();
    const show = state.world === 8 || state.world === 9 || !!mid;
    chip.classList.toggle('hidden', !show);
    if (!show) return;
    if (mid) return renderMechNew(chip, mid);
    if (state.world === 8) {
      const on = nebOn();
      const c = clamp(num(state.neb && state.neb.c), 0, NEB_MAX);
      el.mechIcon.textContent = '🌫️';
      el.mechName.textContent = '星云涌动';
      if (on) {
        const left = Math.max(0, Math.ceil((num(state.neb.until) - Date.now()) / 1000));
        chip.dataset.mode = 'active';
        el.mechFill.style.width = '100%';
        el.mechVal.textContent = left + 's · ×' + NEB_MULT;
      } else if (c >= NEB_MAX) {
        chip.dataset.mode = 'ready';
        el.mechFill.style.width = '100%';
        el.mechVal.textContent = '点此 ×' + NEB_MULT;
        if (!mechLastReady) {
          mechLastReady = true;
          if (window.DDFX) { try { DDFX.ring(innerWidth / 2, innerHeight * 0.7, '#c78cff'); } catch (_) {} }
        }
      } else {
        chip.dataset.mode = 'charge';
        mechLastReady = false;
        el.mechFill.style.width = (c / NEB_MAX) * 100 + '%';
        el.mechVal.textContent = Math.floor(c) + '%';
      }
      chip.setAttribute(
        'aria-label',
        on ? '星云涌动生效中' : c >= NEB_MAX ? '释放星云涌动' : '星云值 ' + Math.floor(c) + '%'
      );
    } else {
      const n = clamp(num(state.echo), 0, ECHO_MAX);
      el.mechIcon.textContent = '♾️';
      el.mechName.textContent = '永恒回响';
      chip.dataset.mode = n >= ECHO_MAX ? 'burst' : 'echo';
      el.mechFill.style.width = (n / ECHO_MAX) * 100 + '%';
      el.mechVal.textContent = n >= ECHO_MAX ? '×' + echoMul().toFixed(1) : n + '/' + ECHO_MAX;
      chip.setAttribute(
        'aria-label',
        n >= ECHO_MAX ? '回响就绪，点击星球引爆' : '回响 ' + n + '/' + ECHO_MAX
      );
    }
  }

  /* ---- 第 11–13 颗星球的机制状态条 ---- */
  function renderMechNew(chip, mid) {
    const m = mechSt();
    const now = Date.now();
    if (mid === 'melt') {
      const over = now < m.over;
      const left = over ? Math.max(0, Math.ceil((m.over - now) / 1000)) : 0;
      el.mechIcon.textContent = '🔥';
      el.mechName.textContent = '熔核温度';
      chip.dataset.mode = over ? 'over' : m.heat > MELT_MAX * 0.75 ? 'hot' : 'charge';
      el.mechFill.style.width = (over ? 100 : (m.heat / MELT_MAX) * 100) + '%';
      el.mechVal.textContent = over
        ? '过热 ' + left + 's'
        : Math.round(m.heat) + '% · ×' + (1 + (m.heat / MELT_MAX) * MELT_BOOST).toFixed(2);
      chip.setAttribute('aria-label', over ? '熔核过热停机中' : '熔核温度 ' + Math.round(m.heat) + '%');
      return;
    }
    if (mid === 'crystal') {
      const burst = now < m.cryBurst;
      const left = burst ? Math.max(0, Math.ceil((m.cryBurst - now) / 1000)) : 0;
      el.mechIcon.textContent = '💎';
      el.mechName.textContent = '晶簇';
      if (burst) {
        chip.dataset.mode = 'active';
        el.mechFill.style.width = '100%';
        el.mechVal.textContent = left + 's · ×' + CRY_BURST_MUL;
      } else {
        chip.dataset.mode = m.cry >= 10 ? 'ready' : 'charge';
        el.mechFill.style.width = (m.cry / CRY_MAX) * 100 + '%';
        el.mechVal.textContent =
          Math.floor(m.cry) + '/' + CRY_MAX + ' · ×' + (1 + m.cry * CRY_PER).toFixed(2);
      }
      chip.setAttribute('aria-label', burst ? '晶簇引爆中' : '点此引爆晶簇');
      return;
    }
    if (mid === 'void') {
      const weak = now < m.weak;
      const left = weak ? Math.max(0, Math.ceil((m.weak - now) / 1000)) : 0;
      const cap = Math.max(1, cps() * VOID_CAP_SEC);
      el.mechIcon.textContent = '👻';
      el.mechName.textContent = '暗面';
      if (weak) {
        chip.dataset.mode = 'over';
        el.mechFill.style.width = (m.voidPool / cap) * 100 + '%';
        el.mechVal.textContent = '虚弱 ' + left + 's';
      } else {
        chip.dataset.mode = m.voidPool > cps() * 5 ? 'ready' : 'charge';
        el.mechFill.style.width = (m.voidPool / cap) * 100 + '%';
        el.mechVal.textContent = fmt(m.voidPool) + ' 待提';
      }
      chip.setAttribute('aria-label', '暗面池 ' + fmt(m.voidPool));
      return;
    }
  }

  /* v4.0.1：顶部数值变长（12.34万 / 999.9万亿）时自动缩一号字号，
     否则小屏上会被省略号截成「1.2…」，玩家看不出自己有多少星尘 */
  // 文本没变就没必要量：以前每 100ms 都清一次字号再逐像素试，等于每秒几十次强制重排
  const fitCache = new Map();
  function fitTopNum(node) {
    if (!node) return;
    const txt = node.textContent;
    if (fitCache.get(node) === txt) return;
    fitCache.set(node, txt);
    node.style.fontSize = '';
    const cw = node.clientWidth;
    if (!cw) return;
    let width = node.scrollWidth;
    if (width <= cw) return;
    let fs = parseFloat(getComputedStyle(node).fontSize) || 20;
    // 按比例一步逼近 + 最多两轮微调，量 2 次就够
    let guard = 0;
    while (width > cw && fs > 11 && guard++ < 6) {
      fs = Math.max(11, Math.floor((fs * cw) / width) - 1);
      node.style.fontSize = fs + 'px';
      width = node.scrollWidth;
    }
  }

  function render() {
    lastRenderAt = performance.now();
    applyLocksOnce();
    syncDrones();
    renderCollapse();
    renderHole();
    checkHoleDone();
    if (panels.play && panels.play.classList.contains('active') && Date.now() - lastUniRender > 800) {
      lastUniRender = Date.now();
      renderUni();
    }
    const world = W();
    const ranks = world.ranks;
    const rep = totalRep();

    setText(el.dust, fmt(state.dust));
    fitTopNum(el.dust);
    const cpsNow = cps();
    setText(el.cps, isHole(state.world) ? '+' + fmt(u2Rate()) : cpsNow > 0 ? '+' + fmt(cpsNow) : '0');
    fitTopNum(el.cps);
    setText(el.rep, fmt(rep));
    renderMech();
    if (el.badgeStock) {
      // 顶部星章显示合计：天赋 / 商店 / 祭坛 / 身份都按合计算，界面只留一个口径
      setText(el.badgeStock, fmt(badgeStockTotal()));
      fitTopNum(el.badgeStock);
    }

    // 星球条
    setText(el.worldEmoji, world.emoji);
    setText(el.worldName, world.name);
    setText(
      el.worldSub,
      isHole(state.world)
        ? '第二宇宙 · 第 ' +
          (state.world - HOLE_FIRST + 1) +
          '/2 座星洞 · 已坍缩 ' +
          u2Layer() +
          ' 层 · 吞噬 ' +
          fmt(holeTotalOf(state.world))
        : isU2()
        ? '第 ' +
            (state.world + 1) +
            ' 颗 · 已坍缩 ' +
            u2Layer() +
            ' 层 · 全产出 ×' +
            u2Mul().toFixed(1)
        : '第 ' +
            (state.world + 1) +
            ' 颗 · 星尘门槛 ' +
            fmt(world.need0) +
            ' 起 · 持有 ' +
            fmt(rankDust())
    );
    setText(el.worldPct, state.rank + '/' + ranks.length);

    // 当前身份
    const cur = ranks[Math.min(state.rank, ranks.length - 1)];
    setText(el.rankIcon, cur.icon);
    setText(el.rankName, cur.name);

    const next = ranks[state.rank];
    if (next) {
      const needReso = resoNeedFor(state.rank);
      const resoNow = Math.max(state.reso, state.resoBest);
      // 每个条件都列出来：满足的打勾只写名字，没满足的写「当前/需要」并标红。
      // 以前只显示一部分条件（比如市值常驻），容易误以为卡在市值上，却看不出真正差的是哪项。
      const items = [];
      const add = (ok, name, cur, need) => {
        items.push(
          ok
            ? '<span class="rank-ok">✅' + name + ' ' + cur + '</span>'
            : '<span class="rank-bad">❌' + name + ' ' + cur + '/' + need + '</span>'
        );
      };
      // 星尘 = 手上现金 + 股市里压着的钱（本金/市值取大），再和本星球累计取大。
      // 差得多的时候把构成直接写出来：玩家最容易把「股市里的大数字」当成账上星尘，
      // 摆在一起就不用猜到底是哪一项没认。
      const rd = rankDust();
      const held = stockHeld();
      if (isU2()) {
        // 第二宇宙：身份跟着坍缩层数自动升，这里只显示还差几层
        add(u2Layer() >= state.rank + 1, '坍缩层数', String(u2Layer()), String(state.rank + 1));
      } else {
        const parts = [];
        if (Math.abs(state.dust - rd) > Math.max(1e-6, rd * 0.005))
          parts.push('现金' + fmt(state.dust));
        if (held > 0) parts.push('股市' + fmt(held));
        if (Math.abs(state.total - rd) > Math.max(1e-6, rd * 0.005))
          parts.push('历史最高' + fmt(state.total));
        add(
          rd >= next.dust,
          '星尘',
          fmt(rd) + (parts.length ? '(' + parts.join(' · ') + ')' : ''),
          fmt(next.dust)
        );
      }
      // 第二宇宙只认吞吐，其余条件一律不显示、也不判定
      if (!isU2()) {
        add(rep >= next.rep, '声望', fmt(rep), fmt(next.rep));
        if (needReso > 0) add(resoNow >= needReso, '共振', Math.min(resoNow, needReso), needReso);
        if (next.cap) add(capitalTop() >= next.cap, '市值', fmt(capitalTop()), fmt(next.cap));
        if (next.pet) add(petTop() >= next.pet, '宠物', fmt(petTop()), fmt(next.pet));
        if (next.badge) {
          // v1.33.22：这里原来取的是小游戏累计星章 state.mini.badges（这个字段现在根本没人写），
          // 于是身份早够了、进度条还显示 ❌ 星章 0/…。改成和身份判定同一个口径：星章合计。
          const bs = badgeStockTotal();
          add(bs >= next.badge, '星章', fmt(bs), next.badge);
        }
      }
      // 这行字包含五六个实时数字，innerHTML 重建比较贵，0.4 秒刷一次足够看清
      if (Date.now() - lastSlowUi > 400) {
        lastSlowUi = Date.now();
        setHTML(
          el.rankNext,
          (state.rank === 0 ? '首个身份 ' : '下一站 ') + next.name + '：' + items.join(' · ')
        );
      }
    } else {
      setHTML(el.rankNext, state.worldDone ? '本星球身份已全满' : '…');
    }

    const crit = critChance();
    const bf = buffOf();
    setText(
      el.hint,
      '每次点击 +' +
        fmt(clickPower()) +
        ' 星尘' +
        (combo >= 2 ? '（连锁 +' + Math.round(chainBonus() * 100) + '%）' : '') +
        (crit > 0 ? ' · 暴击率 ' + Math.round(crit * 100) + '%' : '') +
        (bf ? ' · ' + bf.icon + ' ' + bf.name : '')
    );

    // 宠物状态
    const petN = window.DDPets ? DDPets.ownedCount() : 0;
    const dN = droneCount();
    const crew = [];
    if (dN) crew.push('🛸 ' + dN + ' 架无人机');
    if (petN) crew.push('🐾 ' + petN + ' 只宠物');
    const note =
      cps() > 0
        ? crew.length
          ? crew.join(' + ') + ' 在采集 · 每秒 +' + fmt(cps())
          : '⚡ 每秒 +' + fmt(cps())
        : crew.length
          ? crew.join(' + ') + ' 待命中，升级后会更勤快'
          : '⚡ 点星球攒星尘';
    if (note !== lastNote) {
      el.stageNote.textContent = note;
      lastNote = note;
    }

    // 升级
    for (const row of upRows) {
      const level = state.levels[row.u.id] || 0;
      setText(row.lv, 'Lv.' + level);
      if (level >= row.u.max) {
        setText(row.btn, '已满级');
        setDisabled(row.btn, true);
      } else {
        const cost = costOf(row.u, level);
        setText(row.btn, fmt(cost));
        setDisabled(row.btn, state.dust < cost);
      }
    }

    // 资产
    for (const row of assetRows) {
      const level = state.assets[row.a.id] || 0;
      const max = row.a.max || 0;
      setText(row.lv, max ? '拥有 ' + Math.min(level, max) + '/' + max : '拥有 ' + level);
      if (max && level >= max) {
        setText(row.btn, '已买满');
        setDisabled(row.btn, true);
        continue;
      }
      const cost = costOf(row.a, level);
      setText(row.btn, fmt(cost));
      setDisabled(row.btn, state.dust < cost);
    }

    // 身份和成就列表：状态变得很慢，0.4 秒刷一次就够，别跟着数字 10Hz 反复重排
    if (Date.now() - lastSlowList > 400) {
      lastSlowList = Date.now();
      // 身份列表
      rankRows.forEach((row, i) => {
        const done = i < state.rank;
        const now = i === state.rank;
        row.li.classList.toggle('done', done);
        row.li.classList.toggle('now', now);
        let tag = done ? '已获得' : now ? '进行中' : '未达成';
        if (now) {
          const miss = rankMissing(i);
          if (miss.length) tag = '还差 ' + miss.slice(0, 2).join(' · ') + (miss.length > 2 ? ' …' : '');
        }
        setText(row.badge, tag);
      });

      // 成就
      for (const row of achRows) row.li.classList.toggle('done', !!state.ach[achKey(row.a)]);
      for (const row of gachRows) row.li.classList.toggle('done', !!state.ach[row.a.id]);
    }

    // 跃迁入口：只走主线星球，金曜星是卫星不进这里
    const nextWorld = WORLDS[state.world + 1];
    const canTravel = state.worldDone && !!nextWorld && !isHole(state.world);
    el.travelBox.classList.toggle('hidden', !canTravel);
    if (canTravel) {
      el.travel.disabled = false;
      el.travel.textContent = '🔭 预览下一颗星球';
      el.travelTip.textContent =
        state.dust >= world.gate
          ? '门槛 ' +
            fmt(world.gate) +
            ' 星尘已够，点开图鉴看看' +
            nextWorld.name +
            '，再决定跃迁。'
          : '身份已全满，还差 ' +
            fmt(world.gate - state.dust) +
            ' 星尘就能跃迁到' +
            nextWorld.name +
            '。';
    }

    // 星洞入口：轮回过一次之后，第一宇宙任意星球都能从这里进洞
    const canHole = !isHole(state.world) && num(state.rebirth && state.rebirth.n) > 0;
    if (el.holeEnterBox) el.holeEnterBox.classList.toggle('hidden', !canHole);
    if (canHole && el.holeEnter) {
      const t13 = WORLDS[HOLE_FIRST];
      const t14 = WORLDS[HOLE_LAST];
      const open2 = num(state.holeOpen) >= 2;
      const tgt = open2 && holeTotalOf(HOLE_FIRST) >= t13.target ? t14 : t13;
      el.holeEnter.disabled = false;
      el.holeEnter.textContent = '🕳️ 进入第二宇宙 · ' + tgt.name;
      if (el.holeEnterTip)
        el.holeEnterTip.textContent = open2
          ? '已吞下的质量永久保留；两个星洞都吃满就算通关第二宇宙。'
          : '噬星深渊吃满 ' + fmt(t13.target) + ' 质量后，双生虫洞才会出现。';
    }

    // 轮回入口：第一宇宙通关后出现
    if (el.rebirthBox) {
      const rb = rebirthReady();
      el.rebirthBox.classList.toggle('hidden', !rb);
      if (rb) {
        const n = Math.floor(num(state.rebirth.n));
        if (el.rebirthBtn) el.rebirthBtn.textContent = '♻️ 轮回 · 下一次点击力 ×' + fmt(Math.pow(100, n + 1));
        if (el.rebirthTip)
          el.rebirthTip.textContent =
            '轮回重置第一宇宙，但点击力永久 ×100（最多叠 ' + (6 - n) + ' 次），并开启星洞。宠物、星章、成就、天赋全部保留。';
      }
    }

    renderGoldBox();
    renderReso();
    renderEnergy();
    renderStorm();
    renderRisk();
    renderChest();
    if (pvIndex >= 0) updatePreviewGo();
    // 扩展包：共振层数交给 CSS 做强度递增的光效，另外通知 expand.js 刷新自己的 UI
    if (document.body.dataset.reso !== String(state.reso)) {
      document.body.dataset.reso = String(state.reso);
    }
    if (window.DDX && typeof window.DDX.onRender === 'function') {
      try {
        window.DDX.onRender();
      } catch (e) {}
    }
    if (document.body.classList.contains('lb-open') && Date.now() - lastLbRender > 1200) {
      lastLbRender = Date.now();
      renderLeaderStats();
    }
    // 拍卖弹窗开着时定时同步服务器：别人加价能马上看到
    const auM = gxEl('auctionModal');
    if (auM && !auM.classList.contains('hidden') && Date.now() - auctionNet.at > 5000) {
      auctionPull(false);
    }
  }

  /* ===================== 12. 交互 / 启动 ===================== */

  function openGuide() {
    el.guide.classList.remove('hidden');
  }

  $('guideOk').addEventListener('click', () => {
    el.guide.classList.add('hidden');
    state.guideSeen = true;
    save();
  });

  el.help.addEventListener('click', openGuide);

  /* ===== 设置面板 ===== */
  (function initSettings() {
    const box = $('settings');
    if (!box || !$('setBtn')) return;
    const KEY_FX = 'aiweb.fx.off';
    const KEY_LITE = 'aiweb.lite';
    const read = k => {
      try {
        return localStorage.getItem(k) === '1';
      } catch (e) {
        return false;
      }
    };
    const write = (k, v) => {
      try {
        localStorage.setItem(k, v ? '1' : '0');
      } catch (e) {}
    };
    let fxOff = read(KEY_FX);
    let lite = read(KEY_LITE);

    const paintFx = () => {
      if ($('setFxVal')) $('setFxVal').textContent = fxOff ? '关' : '开';
      if ($('setFx')) $('setFx').classList.toggle('off', fxOff);
    };
    const paintLite = () => {
      if ($('setMotionVal')) $('setMotionVal').textContent = lite ? '开' : '关';
      if ($('setMotion')) $('setMotion').classList.toggle('off', !lite);
      document.body.classList.toggle('lite', lite);
    };
    const paintSfx = () => {
      let muted = false;
      try {
        muted = localStorage.getItem('aiweb.sfx.mute') === '1';
      } catch (e) {}
      if ($('setSfxVal')) $('setSfxVal').textContent = muted ? '关' : '开';
      if ($('setSfx')) $('setSfx').classList.toggle('off', muted);
    };
    const paintAcc = () => {
      const n = window.Cloud && window.Cloud.name ? window.Cloud.name() : '';
      if ($('setAccName')) $('setAccName').textContent = n ? '已登录 · ' + n : '未登录';
    };

    if (window.DDFX && window.DDFX.setFx) window.DDFX.setFx(!fxOff);
    paintFx();
    paintLite();
    paintSfx();

    $('setBtn').addEventListener('click', () => {
      paintAcc();
      paintSfx();
      paintFx();
      paintLite();
      if ($('setLogVer')) {
        try { $('setLogVer').textContent = 'v' + NOTICE_VER; } catch (e) {}
      }
      box.classList.remove('hidden');
    });
    $('setClose').addEventListener('click', () => box.classList.add('hidden'));
    box.addEventListener('click', e => {
      if (e.target === box) box.classList.add('hidden');
    });

    $('setGuide').addEventListener('click', () => {
      box.classList.add('hidden');
      openGuide();
    });

    /* ---- 更新日志：所有人随时能翻（不再只有老玩家看得到） ---- */
    if ($('setLog')) {
      $('setLog').addEventListener('click', () => {
        box.classList.add('hidden');
        openNoticeLog();
      });
    }

    $('setFeedback').addEventListener('click', () => {
      if (!window.Cloud || !window.Cloud.logged) {
        toast('登录后才能提交建议');
        return;
      }
      box.classList.add('hidden');
      if (window.Cloud.feedback) window.Cloud.feedback();
    });

    $('setSfx').addEventListener('click', () => {
      if (window.DDFX && window.DDFX.toggle) window.DDFX.toggle();
      setTimeout(paintSfx, 30);
    });

    $('setFx').addEventListener('click', () => {
      fxOff = !fxOff;
      write(KEY_FX, fxOff);
      if (window.DDFX && window.DDFX.setFx) window.DDFX.setFx(!fxOff);
      paintFx();
    });

    $('setMotion').addEventListener('click', () => {
      lite = !lite;
      write(KEY_LITE, lite);
      paintLite();
    });

    /* ---- 背景音乐：默认关，玩家自己打开 ---- */
    if ($('setMusic')) {
      $('setMusic').addEventListener('click', () => {
        box.classList.add('hidden');
        if (window.DDMusic) window.DDMusic.open();
      });
    }

    /* ---- 主页配色：预设 + 色相滑条（只改主页，星球里配色不动） ---- */
    const themeModal = $('themeModal');
    if ($('setTheme')) {
      $('setTheme').addEventListener('click', () => {
        paintTheme();
        box.classList.add('hidden');
        if (themeModal) themeModal.classList.remove('hidden');
      });
    }
    if (themeModal) {
      themeModal.addEventListener('click', e => {
        if (e.target === themeModal) {
          themeModal.classList.add('hidden');
          return;
        }
        const dot = e.target.closest ? e.target.closest('[data-theme-id]') : null;
        if (dot) {
          const p = THEME_PRESETS.find(x => x.id === dot.dataset.themeId);
          if (p) setTheme({ id: p.id, h: p.h, s: p.s });
        }
      });
    }
    if ($('themeHue')) {
      $('themeHue').addEventListener('input', e => {
        setTheme({ id: 'custom', h: Number(e.target.value) || 0, s: state.theme ? state.theme.s : 0.55 });
      });
    }
    if ($('themeAuto')) {
      $('themeAuto').addEventListener('click', () => setTheme(null));
    }
    if ($('themeClose')) {
      $('themeClose').addEventListener('click', () => {
        if (themeModal) themeModal.classList.add('hidden');
      });
    }

    // 账号管理 / 后台：跳到排行榜页对应位置
    const gotoLeader = sel => {
      box.classList.add('hidden');
      showLeader();
      const target = $(sel);
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        target.classList.add('set-flash');
        setTimeout(() => target.classList.remove('set-flash'), 1200);
      }
    };
    $('setAccount').addEventListener('click', () => gotoLeader('meBox'));
    $('setAdmin').addEventListener('click', () => {
      const role = window.Cloud && window.Cloud.role ? window.Cloud.role() : '';
      if (role !== 'admin' && role !== 'author') {
        toast('这个账号没有后台权限');
        return;
      }
      gotoLeader('adminBox');
    });
  })();

  $('clearOk').addEventListener('click', () => {
    el.clear.classList.add('hidden');
    el.confetti.innerHTML = '';
    clearMode = '';
  });
  const clearUniBtn = $('clearUni');
  if (clearUniBtn) clearUniBtn.addEventListener('click', () => enterUni2());

  el.pvCancel.addEventListener('click', closePreview);

  el.previewModal.addEventListener('click', e => {
    if (e.target === el.previewModal) closePreview();
  });

  el.pvGo.addEventListener('click', () => {
    if (el.pvGo.disabled) return;
    if (travel()) closePreview();
    else updatePreviewGo();
  });

  el.travel.addEventListener('click', () => {
    openPreview(state.world + 1);
  });

  /* 星洞：引力节点 / 奇点爆发 / 回第一宇宙 / 轮回 */
  if (el.holeNodes) {
    el.holeNodes.forEach((btn, i) => btn.addEventListener('click', () => holeHit(i)));
  }
  if (el.holeBurst) el.holeBurst.addEventListener('click', holeBurst);
  if (el.holeBack) el.holeBack.addEventListener('click', leaveHole);
  if (el.holeEnter) {
    el.holeEnter.addEventListener('click', () => {
      const open2 = num(state.holeOpen) >= 2;
      const tgt = open2 && holeTotalOf(HOLE_FIRST) >= WORLDS[HOLE_FIRST].target ? HOLE_LAST : HOLE_FIRST;
      enterHole(tgt);
    });
  }
  if (el.rebirthBtn) el.rebirthBtn.addEventListener('click', doRebirth);

  el.reset.addEventListener('click', () => {
    if (!confirm('清空所有进度、回到第一颗星球，确定吗？')) return;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) {}
    state = newState();
    state.guideSeen = true; // 已经会玩了
    clickStamps.length = 0;
    pendingGain = 0;
    comboBreak();
    closePreview();
    applyWorld();
    scene.setWorld(0);
    if (window.DDPets) DDPets.onWorldEnter();
    buildUpgrades();
    buildAssets();
    buildRanks();
    buildAchs();
    buildWorldCards();
    el.clear.classList.add('hidden');
    el.confetti.innerHTML = '';
    render();
    save();
    // 云端一起清零，否则下次同步会把旧分数当成云端存档拉回来
    if (window.Cloud && window.Cloud.reset) window.Cloud.reset();
    flashTip('已重置');
  });

  /* 天气面板 */
  el.wxChip.addEventListener('click', () => {
    refreshWxPanel();
    el.wxModal.classList.remove('hidden');
  });

  el.timeChip.addEventListener('click', () => {
    refreshWxPanel();
    el.wxModal.classList.remove('hidden');
  });

  el.wxOk.addEventListener('click', () => el.wxModal.classList.add('hidden'));

  el.wxModal.addEventListener('click', e => {
    if (e.target === el.wxModal) el.wxModal.classList.add('hidden');
  });

  el.citySelect.addEventListener('change', () => {
    cityPref = el.citySelect.value;
    try {
      localStorage.setItem(CITY_KEY, cityPref);
    } catch (e) {}
    loadWeather(true);
  });

  el.wxAuto.addEventListener('click', () => {
    cityPref = 'auto';
    lastLoc = null;
    try {
      localStorage.setItem(CITY_KEY, 'auto');
      localStorage.removeItem(LOC_KEY);
    } catch (e) {}
    el.citySelect.value = 'auto';
    loadWeather(true);
  });

  el.wxRefresh.addEventListener('click', () => loadWeather(true));

  /* 开场动画 */
  function playIntro() {
    let seen = false;
    try {
      seen = localStorage.getItem(INTRO_KEY) === '1';
      localStorage.setItem(INTRO_KEY, '1');
    } catch (e) {}

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.intro.classList.add('out');
      setTimeout(() => {
        el.intro.classList.add('hidden');
        document.dispatchEvent(new CustomEvent('introDone'));
      }, 700);
      if (!state.guideSeen) setTimeout(openGuide, 640);
    };

    el.intro.classList.toggle('quick', seen);
    const skip = el.intro.querySelector('.intro-skip');
    if (skip) skip.textContent = seen ? '轻触任意处进入' : '晨安之作 · 5 秒后自动进入';
    // 第一次进来强制看完 5 秒（认识一下作者），看过的老朋友 1.5 秒可点掉
    setTimeout(finish, seen ? 1500 : 5000);
    el.intro.addEventListener('pointerdown', finish);
    document.addEventListener('keydown', finish, { once: true });
  }

  /* ---- 起步 ---- */
  load();
  // 存档可能停在星洞或后面的星球：读档后必须把场景也切过去，
  // 否则刷新页面会拿默认的第 1 颗星球去画，数字和画面对不上。
  scene.setWorld(state.world);

  applyWorld();
  buildUpgrades();
  buildAssets();
  buildRanks();
  buildAchs();
  buildWorldCards();
  buildCitySelect();

  checkRanks();
  checkAchs();

  if (state.worldDone && state.world === MAIN_LAST && !state.cleared) {
    state.cleared = true;
    save();
    checkAchs();
    setTimeout(() => showClear(), 700);
  }
  renderUni();

  // v3 自动收集：老存档没有「每颗星球产出速率」，按当前星球倍率估一份，
  // 免得已经通关的星球在升级后完全不产出（玩家进过那颗星球后会被真实值覆盖）。
  try {
    if (state.auto && state.auto.rates) {
      const curGain = (WORLDS[state.world] && WORLDS[state.world].gain) || 1;
      const curCps = cps();
      const top = Math.max(num(state.world), num(state.maxWorld));
      for (let i = 0; i <= top && i < WORLDS.length; i++) {
        if (state.auto.rates[i] == null) {
          const g = (WORLDS[i] && WORLDS[i].gain) || 1;
          state.auto.rates[i] = i === state.world ? curCps : curCps * (g / curGain) * 0.5;
        }
      }
    }
  } catch (e) {}

  // v3 星系总览：进入游戏先看星系主界面
  try {
    bindGalaxy();
    vipDaily();
    spDaily();
    showGalaxy();
    setTimeout(maybeShowNotice, 1200);
  } catch (e) {}

  // 天气：先用缓存/模拟，再后台拉实时
  const cached = readWxCache();
  if (cached) {
    applyWx(
      { kind: cached.kind, temp: cached.temp, code: cached.code },
      cached.source,
      cached.place
    );
  } else {
    applyWx(simWx(), 'sim', '模拟天气');
  }

  render();
  renderClock();
  loadWeather(false);

  playIntro();

  // 第一次进游戏（或老存档第一次遇到流派系统）：等开场动画和新手说明都关掉再弹
  setTimeout(function tryOfferBuff() {
    if (!el.intro.classList.contains('hidden') || !el.guide.classList.contains('hidden')) {
      setTimeout(tryOfferBuff, 1200);
      return;
    }
    if (!buffOf()) offerBuff();
  }, 1500);

  // 身份/成就的兜底检查：累计星尘、股价市值、宠物战力这些「看不见的增长」
  // 以前只有点击、购买、交易时才检查，自动产出涨过门槛后要等下一次操作才升级，
  // 看起来就像「明明够了却不识别」。这里每 0.4 秒补一次，任何路径都不会漏。
  let checkAt = 0;
  let snapAt = 0;
  let echoAt = 0; // 特殊天赋「时空回响」的下一次自动点击
  let dailyAt = 0;
  function settleChecks() {
    checkRanks();
    checkAchs();
    render();
  }

  // 每秒自动产出：0.1s 一跳，顺便攒飞船回收的数字
  setInterval(() => {
    const gain = cps() * 0.1;
    if (gain > 0) {
      // 幽灵星：一部分产出沉进暗面池，主动提取才拿得到
      const sink = mechSink(gain);
      state.dust += gain - sink;
      state.total += gain - sink;
      pendingGain += gain - sink;
    }
    mechTick(0.1);
    // v3 自动收集：所有已解锁星球都持续产出，通关后也不停。
    // 当前星球按实时 cps 记速率；其余已解锁星球按上次记录的速率补星尘。
    if (state.auto && state.auto.rates && typeof state.auto.rates === 'object') {
      state.auto.rates[state.world] = cps();
      for (const k in state.auto.rates) {
        const wi = num(k);
        if (wi === state.world || wi > Math.max(num(state.world), num(state.maxWorld))) continue;
        const r = num(state.auto.rates[k]);
        const boostMul = Date.now() < num(state.boost && state.boost.autoUntil) ? 2 : 1;
        if (r > 0) {
          // 别的星球后台产出的星尘记在它自己账上，不能倒进当前星球的现金，
          // 否则在第一颗星球待着，第二颗星球的收入会把第一颗的数字一起抬上去。
          const g2 = r * 0.1 * boostMul;
          // 只给「真正有过这份快照」的星球记账。不能凭空 new 一个空对象：
          // 那会造出半截存档（只有 dust/total，没有等级资产），下次进那颗星球读档时
          // 会把升级全部清空，看起来就像进度丢了、累计也只剩一点。
          const bp = state.pdata && state.pdata[wi];
          if (bp && typeof bp === 'object') {
            bp.dust = num(bp.dust) + g2;
            bp.total = num(bp.total) + g2;
          }
        }
      }
    }
    // 拍卖卫星不再白送 30 倍产出：只有抽到「自动收集」的卫星才按总产出的一小截直收
    const satColl = satBest('collect');
    if (satColl > 0) {
      const bm = Date.now() < num(state.boost && state.boost.autoUntil) ? 2 : 1;
      const sg = cps() * satColl * 0.1 * bm;
      state.dust += sg;
      // 卫星直收也是实打实赚到的钱，必须同时记进累计：
      // 以前只加钱包不加累计，挂机越久「星尘」和「累计」差得越多。
      state.total += sg;
    }
    auctionStep();
    // 第二宇宙：自动产出直接灌进坍缩核心的质量池，同时抽 1% 当星尘养宠物
    if (isU2()) {
      const m = u2Rate() * 0.1;
      u2Grow(m);
      state.dust += m * u2DustRatio();
      state.total += m * u2DustRatio();
    }
    // 熵增法则：每秒烧掉 0.5% 手上的星尘（累计星尘不减，只烧钱包）
    if (lawId() === 'entropy' && state.dust > 0) {
      state.dust *= Math.pow(0.995, 0.1);
    }

    if (combo > 0 && performance.now() - comboAt > CHAIN_WINDOW) comboBreak();
    nebTick(0.1);
    resoTick();
    if (window.DDSystems) window.DDSystems.tick(100);
    // 星陨如雨与星尘风暴都按真实时间走，切到后台就停（不然回来会一次性补一大笔）
    const nowMs = Date.now();
    if (!document.hidden) {
      rainTick(nowMs);
      stormTick(nowMs);
      chestTick(nowMs);
    }
    // 特殊天赋「时空回响」：每 10 秒自动免费点一下（按当前点击力）
    if (spOn('x1')) {
      if (!echoAt) echoAt = nowMs + 10000;
      if (nowMs >= echoAt) {
        echoAt = nowMs + 10000;
        const g = clickPower();
        if (g > 0) {
          state.dust += g;
          state.total += g;
          pendingGain += g;
        }
      }
    }
    markBests();
    render();

    const tNow = performance.now();
    // 跨天兜底：特殊天赋的每日结算（页面开着过 0 点也能触发）
    if (tNow - dailyAt > 60000) {
      dailyAt = tNow;
      spDaily();
    }
    // 当前星球的累计/钱包每秒写回自己的快照：
    // 星系页、排行页、导出上传都读 pdata，只在 save() 时刷会出现
    // 「本星球累计已经几万亿，外面还是几分钟前的数」这种对不上的情况。
    if (tNow - snapAt > 1000) {
      snapAt = tNow;
      if (!state.pdata || typeof state.pdata !== 'object') state.pdata = {};
      const cp = state.pdata[state.world];
      if (cp && typeof cp === 'object') {
        cp.total = num(state.total);
        cp.dust = num(state.dust);
      }
    }
    if (tNow - checkAt > 400) {
      checkAt = tNow;
      settleChecks();
    }
  }, 100);

  // 宠物定期在星球表面刨星尘
  setInterval(() => {
    if (cps() > 0) scene.collect();
  }, 1700);

  // 采集无人机按自己的节奏俯冲采集（和宠物错开，看出是两拨人在干活）
  setInterval(() => {
    if (droneCount() > 0 && cps() > 0) scene.droneHarvest();
  }, 1200);

  // 时间/天气轻量刷新
  setInterval(renderClock, 15000);

  setInterval(save, AUTOSAVE_MS);
  window.addEventListener('pagehide', save);
  // 转屏/改窗口大小后重排星系轨道，免得星球跑出地图
  window.addEventListener('resize', () => {
    fitCache.clear(); // 宽度变了，顶部数字要重新量一次
    const v = document.getElementById('galaxyView');
    if (v && !v.classList.contains('hidden')) renderOrbits();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });

  /* ===================== 14. 给扩展系统用的接口 ===================== */
  /* ===================== v3 星系总览 / 天赋 / 统计 / 签到 / VIP ===================== */
  // 用函数声明/var：这两个在启动阶段（load 之后）就会被调用，
  // 若写成 const/let 会撞上暂时性死区，整个星系界面会被 try 吞掉。
  function gxEl(id) { return document.getElementById(id); }
  var gxBound = false;
  const gxRow = (k, v) => '<div class="stat-row"><span>' + k + '</span><b>' + v + '</b></div>';

  // 某颗星球「现在手里有多少」：当前星球取实时钱包 + 股市持仓，其余取自己的快照
  function planetTotalOf(i) {
    if (i === state.world) return Math.max(0, num(state.dust) + Math.max(0, stockHeld()));
    const p = state.pdata && state.pdata[i];
    return p ? Math.max(0, num(p.dust)) : 0;
  }
  function planetStateLabel(i) {
    if (i === state.world) {
      return state.worldDone ? '已通关 · 自动收集中' : '经营中 · 第 ' + (state.rank + 1) + ' 阶';
    }
    // 下一颗：本星球身份全满就算「待跃迁」，把门槛差多少直接写在卡片上
    if (i === state.world + 1 && state.worldDone) {
      const need = W().gate;
      return state.dust >= need ? '可跃迁 · 门槛已够' : '可跃迁 · 还差 ' + fmt(need - state.dust);
    }
    const reached = i <= mainTop();
    if (!reached) return '未解锁 · 通关前一颗';
    const p = state.pdata && state.pdata[i];
    const done = p ? !!p.worldDone : i < mainTop();
    return done ? '已通关 · 自动收集中' : '已解锁 · 可进入';
  }
  /* ---- v1.35 星系总览：两个宇宙分开看，星球用球体画（不用 emoji） ---- */
  var gxUniTab = 0; // 0 = 还没定（打开时按当前所在星球定位），1 = 第一宇宙，2 = 第二宇宙
  // 用函数声明：renderGalaxy 在启动阶段（这个 const 还没初始化前）就会被调用
  function uni2Unlocked() {
    return num(state.holeOpen) >= 1 || num(state.rebirth && state.rebirth.n) > 0;
  }
  // 每颗星球的视觉类型：环行星 / 恒星 / 中子星 / 黑洞 / 金曜 / 终焉 / 星云 / 冰封 / 熔核 / 晶体 / 幽灵
  // 写成函数：renderGalaxy 在启动阶段就会被调用，数组用 var 那时还没赋值
  function orbTypeOf(i) {
    return ['rock','rock','ringed','star','neutron','hole','gold','inf','neb','ice','melt','crystal','void'][i] || 'rock';
  }

  function orbHtml(i) {
    const m = WORLD_META[i] || {};
    const t = orbTypeOf(i);
    const st = '--c1:' + (m.c1 || '#dbe6ff') + ';--c2:' + (m.c2 || '#2b4166');
    return '<span class="pl-orb ' + t + '" style="' + st + '">' +
      (t === 'ringed' ? '<span class="pl-ring"></span>' : '') +
      (t === 'star' ? '<span class="pl-flare"></span>' : '') +
      (t === 'neutron' ? '<span class="pl-beam"></span>' : '') +
      (t === 'hole' ? '<span class="pl-disk"></span>' : '') +
      '</span>';
  }

  // 卡片里的短状态：卡片窄，长句会被省略号吃掉
  function planetStateShort(i) {
    const cur = i === state.world;
    const p = state.pdata && state.pdata[i];
    const done = cur ? !!state.worldDone : !!(p && p.worldDone);
    const reached = i <= mainTop();
    const next = i === state.world + 1 && state.worldDone;
    if (cur) return done ? '自动收集中' : '第 ' + (num(state.rank) + 1) + ' 阶 · 经营中';
    if (next) return num(state.dust) >= W().gate ? '门槛已够' : '还差 ' + fmt(W().gate - num(state.dust));
    if (!reached) return '未解锁';
    return done ? '自动收集中' : '可进入';
  }

  function planetCardHtml(i) {
    const w = WORLDS[i];
    if (!w) return '';
    const cur = i === state.world;
    const p = state.pdata && state.pdata[i];
    const done = cur ? !!state.worldDone : !!(p && p.worldDone);
    const reached = i <= mainTop();
    const next = i === state.world + 1 && state.worldDone;
    const locked = !reached && !next;
    const rankNow = cur ? num(state.rank) : num(p && p.rank);
    const pct = done ? 100 : locked ? 0 : clamp(Math.round((rankNow / 8) * 100) || 0, 0, 100);
    const tag = cur ? '当前' : done ? '通关' : locked ? '锁定' : next ? '跃迁' : '进入';
    const cls = 'pl-card' + (cur ? ' cur' : '') + (done && !cur ? ' done' : '') +
      (locked ? ' locked' : '') + (next ? ' next' : '');
    return '<article class="' + cls + '" data-planet="' + i + '">' +
      '<div class="pl-head">' + orbHtml(i) +
        '<div class="pl-id"><b>' + w.name + '</b><span>' + planetStateShort(i) + '</span></div>' +
        '<span class="pl-tag">' + tag + '</span>' +
      '</div>' +
      '<div class="pl-nums">' +
        '<div><span>星尘</span><b>' + fmt(planetTotalOf(i)) + '</b></div>' +
        '<div><span>星章</span><b>' + fmt(badgeStockOf(i)) + '</b></div>' +
      '</div>' +
      '<div class="pl-bar"><i style="width:' + pct + '%"></i></div>' +
      '</article>';
  }

  function satCardHtml(e) {
    const isGold = !!e.gold;
    const sk = satSkillOf(e);
    return '<article class="pl-card sat' + (isGold ? ' gold' : '') + '"' +
      (isGold ? ' data-sat="gold"' : '') + '>' +
      '<div class="pl-head"><span class="pl-orb ' + (isGold ? 'gold' : 'rock') + '" style="--c1:#ffe79a;--c2:#a97612"></span>' +
      '<div class="pl-id"><b>' + (e.name || '卫星') + '</b><span>' +
      (isGold ? 'VIP 卫星 · 全星系 ×' + GOLD_SAT_RATE : (sk ? sk.def.name + ' Lv.' + sk.lv : '技能待觉醒')) +
      '</span></div><span class="pl-tag">卫星</span></div>' +
      '<div class="pl-nums"><div><span>' + (isGold ? '祭坛星章' : '技能效果') + '</span><b>' +
      (isGold ? fmt(badgeStockOf(GOLD_KEY)) : (sk ? sk.def.desc(sk.val) : '—')) + '</b></div></div>' +
      '</article>';
  }

  function holeCardHtml(hi) {
    const wi = HOLE_FIRST + hi;
    const m = HOLE_META[hi];
    const cur = state.world === wi;
    const p = state.pdata && state.pdata[wi];
    const done = !!(p && p.worldDone);
    const locked = wi > HOLE_FIRST && num(state.holeOpen) < 2;
    const mass = num(state.holeTotal && state.holeTotal[wi]);
    const pct = clamp(Math.round((mass / m.target) * 100) || 0, 0, 100);
    const st = locked ? '未开启 · 先吞满噬星深渊'
      : done ? '已毕业'
      : cur ? '吸积中'
      : '可进入';
    const cls = 'pl-card holecard' + (cur ? ' cur' : '') + (done ? ' done' : '') + (locked ? ' locked' : '');
    return '<article class="' + cls + '" data-hole="' + wi + '">' +
      '<div class="pl-head">' +
        '<span class="pl-orb event" style="--c1:' + m.c1 + ';--c2:' + m.c2 + '"><span class="pl-disk"></span></span>' +
        '<div class="pl-id"><b>' + m.name + '</b><span>' + st + '</span></div>' +
        '<span class="pl-tag">星洞</span>' +
      '</div>' +
      '<div class="pl-nums">' +
        '<div><span>已吞质量</span><b>' + fmt(mass) + '</b></div>' +
        '<div><span>毕业线</span><b>' + fmt(m.target) + '</b></div>' +
      '</div>' +
      '<div class="pl-bar"><i style="width:' + pct + '%"></i></div>' +
      '</article>';
  }

  // 第二宇宙封印时的门：把「先通关 → 再轮回」讲明白
  function uniGateHtml() {
    const n = Math.floor(num(state.rebirth && state.rebirth.n));
    const cleared = !!state.cleared;
    const line = (ok, txt) =>
      '<li class="' + (ok ? 'ok' : 'cur') + '"><i>' + (ok ? '✓' : '·') + '</i>' + txt + '</li>';
    return '<div class="gx-gate">' +
      '<div class="gate-orb"><span></span></div>' +
      '<h3>第二宇宙 · 封印中</h3>' +
      '<p>两个星洞只吞得下<b>轮回过</b>的宇宙。先打通第一宇宙，再执行一次轮回。</p>' +
      '<ul>' +
        line(cleared, '打通第一宇宙全部 13 颗星球') +
        line(cleared, '执行轮回：重置第一宇宙，点击力 ×100') +
        line(cleared, '开启星洞：噬星深渊 → 双生虫洞') +
      '</ul>' +
      (cleared
        ? '<button class="gate-btn" data-rebirth type="button">立即轮回 · 撕开宇宙边界</button>'
        : '<button class="gate-btn ghost" data-goto="' + MAIN_LAST + '" type="button">去通关「幽灵星」</button>') +
      (n > 0 ? '<p class="gate-note">已轮回 ' + n + ' 次（上限 6 次）</p>' : '') +
      '</div>';
  }

  function stageUni1() {
    let html = '<div class="gx-sec"><b>第一宇宙</b><i>主线 ' + (mainTop() + 1) + ' / 13 颗</i></div>' +
      '<div class="pl-grid">';
    for (let i = 0; i <= MAIN_LAST; i++) html += planetCardHtml(i);
    const extra = Object.values(state.extraPlanets || {});
    extra.forEach(e => { html += satCardHtml(e); });
    html += '</div>';
    html += '<button class="gx-divider" type="button" data-uni-tab="2">' +
      '<span class="dv"></span><span class="dvt"><b>第二宇宙 · 星洞区</b><i>' +
      (uni2Unlocked() ? '已开启，点这里进去' : '封印中 · 需在第一宇宙完成一次轮回') +
      '</i></span><span class="dv"></span></button>';
    return html;
  }

  function stageUni2() {
    if (!uni2Unlocked()) return uniGateHtml();
    const n = Math.floor(num(state.rebirth && state.rebirth.n));
    let html = '<div class="gx-sec"><b>第二宇宙</b><i>已轮回 ' + n + ' 次 · 点击力 ×' + fmt(Math.pow(100, Math.min(6, n))) + '</i></div>' +
      '<div class="pl-grid">';
    html += holeCardHtml(0);
    html += holeCardHtml(1);
    html += '</div>';
    html += '<button class="gx-divider" type="button" data-uni-tab="1">' +
      '<span class="dv"></span><span class="dvt"><b>返回第一宇宙</b><i>星洞进度会留着，随时能来回切</i></span><span class="dv"></span></button>';
    return html;
  }

  function renderGalaxy() {
    const root = gxEl('galaxyView');
    if (!root) return;
    if (gxUniTab !== 1 && gxUniTab !== 2) gxUniTab = num(state.world) >= HOLE_FIRST ? 2 : 1;
    let who = '我的';
    try { who = localStorage.getItem('aiweb.clicker.name') || '我的'; } catch (e) {}
    const name = (state.galaxyName || '').trim();
    if (gxEl('gxName')) gxEl('gxName').textContent = name || (who + '星系');

    const curW = WORLDS[state.world] || {};
    const rn = Math.floor(num(state.rebirth && state.rebirth.n));
    if (gxEl('gxSub')) {
      gxEl('gxSub').textContent = '当前 ' + (curW.name || '星球') +
        ' · 第一宇宙 ' + (mainTop() + 1) + '/13' + (rn > 0 ? ' · 轮回 ' + rn + ' 次' : '');
    }
    // 宇宙切换：明确分开，第二宇宙未开启时点不动
    const box = gxEl('gxUni');
    if (box) box.dataset.tab = String(gxUniTab);
    const t1 = box && box.querySelector('[data-uni-tab="1"]');
    const t2 = gxEl('gxUni2Tab');
    if (t1) t1.classList.toggle('on', gxUniTab === 1);
    if (t2) {
      t2.classList.toggle('on', gxUniTab === 2);
      t2.classList.toggle('locked', !uni2Unlocked());
    }
    const n2 = gxEl('gxUni2Note');
    if (n2) n2.textContent = uni2Unlocked()
      ? (isHole(state.world) ? '星洞 · 进行中' : '星洞 · 已开启')
      : '未开启 · 需轮回';

    if (gxEl('gxDust')) gxEl('gxDust').textContent = fmt(state.dust);
    if (gxEl('gxCps')) gxEl('gxCps').textContent = '+' + fmt(cps());
    if (gxEl('gxBadge')) gxEl('gxBadge').textContent = fmt(badgeStockTotal());
    if (gxEl('gxTp')) gxEl('gxTp').textContent = fmt(tpNow());

    const stage = gxEl('gxStage');
    if (!stage) return;
    stage.innerHTML = gxUniTab === 2 ? stageUni2() : stageUni1();
  }
  // resize 时重排（旧代码的入口名保留）
  function renderOrbits() { renderGalaxy(); }
  function showGalaxy() {
    const root = gxEl('galaxyView');
    if (!root) return;
    root.classList.remove('hidden');
    document.body.classList.add('gx-open');
    renderGalaxy();
  }
  function hideGalaxy() {
    const root = gxEl('galaxyView');
    if (root) root.classList.add('hidden');
    document.body.classList.remove('gx-open');
  }
  function gxEnterPlanet(i) {
    if (i > mainTop()) {
      // 已经通关本星球：下一颗直接弹出跃迁预览（里面写清门槛差多少），
      // 否则玩家会被「先通关前面的星球」这句错话挡住，以为解锁坏了。
      if (i === state.world + 1 && state.worldDone) { hideGalaxy(); openPreview(i); return; }
      toast('先通关前面的星球才能解锁这颗', 2200);
      return;
    }
    if (i === state.world) { hideGalaxy(); return; }
    if (state.auto && state.auto.rates) state.auto.rates[state.world] = cps();
    stashPlanet();
    state.world = i;
    loadPlanet(i);
    applyWorld();
    if (window.DD && window.DD.scene) window.DD.scene.setWorld(i);
    if (window.DDPets && window.DDPets.onWorldEnter) window.DDPets.onWorldEnter();
    if (window.DD && window.DD.rebuild) window.DD.rebuild();
    save();
    render();
    hideGalaxy();
    toast('已进入 ' + WORLDS[i].name + '，这颗星在自动收集中', 2200);
  }
  function openGxModal(id) { const m = gxEl(id); if (m) m.classList.remove('hidden'); }
  function closeGxModal(id) { const m = gxEl(id); if (m) m.classList.add('hidden'); }

  function renderShopModal() {
    const box = gxEl('shopList');
    if (!box) return;
    const owned = MEDAL_SHOP.filter(n => shopOn(n.id)).length;
    let html =
      '<div class="tal-sum">' +
      '<span>已拥有 <b>' + owned + '/' + MEDAL_SHOP.length + '</b></span>' +
      '<span>可用星章 <b>' + fmt(badgeStockTotal()) + '</b></span>' +
      '</div>' +
      '<p class="gx-tip">全部是<b>买断制永久加成</b>，不卖药水；价格按强度从小到大排。直接点就买，星章按所有星球合计扣。</p>';
    MEDAL_SHOP.forEach(n => {
      const on = shopOn(n.id);
      html +=
        '<div class="tal-node shop' + (on ? ' on' : '') + '">' +
        '<span class="tal-ico">' + n.icon + '</span>' +
        '<div class="tal-body">' +
        '<span class="tal-name">' + n.name + '</span>' +
        '<span class="tal-desc">' + n.desc + '</span>' +
        '<span class="tal-cost">' + (on ? '已拥有 · 永久生效' : '星章 ' + n.cost) + '</span>' +
        '</div>' +
        (on ? '' : '<button type="button" data-shop="' + n.id + '"><svg class="badge-ico" aria-hidden="true"><use href="#icoBadge"/></svg>' + n.cost + '</button>') +
        '</div>';
    });
    box.innerHTML = html;
  }

  function renderTalentModal() {
    const box = gxEl('talList');
    if (!box) return;
    const onN = TAL_NODES.filter(n => talOn(n.id)).length;
    const onSp0 = SPECIAL_TALS.filter(n => spOn(n.id)).length;
    const tp = tpNow();
    let html =
      '<div class="tal-sum">' +
      '<span>普通 <b>' + onN + '/' + TAL_NODES.length + '</b></span>' +
      '<span>特殊 <b>' + onSp0 + '/' + SPECIAL_TALS.length + '</b></span>' +
      '<span>可用星章 <b>' + fmt(badgeStockTotal()) + '</b></span>' +
      '<span>天赋点 <b>' + fmt(tp) + '</b></span>' +
      '</div>' +
      (tp > 0
        ? '<button type="button" class="tal-conv" data-convtp="1">✨ 把 ' + fmt(tp) + ' 天赋点换成星章</button>'
        : '') +
      '<p class="gx-tip">全部节点都用星章解锁，星章按所有星球合计计算，直接点就买，不用再凑某一颗星球。</p>';
    const groups = ['基础', '超级', '深空'];
    const icons = { 基础: '✨', 超级: '🌟', 深空: '🪐' };
    groups.forEach(g => {
      const list = TAL_NODES.filter(n => n.group === g);
      if (!list.length) return;
      html += '<div class="tal-group">' + icons[g] + ' ' + g + '</div>';
      list.forEach(n => {
        const on = talOn(n.id);
        html +=
          '<div class="tal-node' + (on ? ' on' : '') + '" data-tal="' + n.id + '">' +
          '<span class="tal-ico">' + icons[g] + '</span>' +
          '<div class="tal-body">' +
          '<span class="tal-name">' + n.name + '</span>' +
          '<span class="tal-desc">' + n.desc + '</span>' +
          '<span class="tal-cost">' + (on ? '已解锁' : '星章 ' + n.badge) + '</span>' +
          '</div>' +
          (on ? '' : '<button type="button" data-unlock="' + n.id + '"><svg class="badge-ico" aria-hidden="true"><use href="#icoBadge"/></svg>' + n.badge + '</button>') +
          '</div>';
      });
    });
    // 特殊天赋：每个 100 星章，VIP 的「全部解锁」不包含它们
    const onSp = SPECIAL_TALS.filter(n => spOn(n.id)).length;
    html += '<div class="tal-group">🌀 特殊天赋 <em>(' + onSp + '/' + SPECIAL_TALS.length + ')</em></div>';
    html += '<p class="gx-tip">每个 100 星章，从星章合计里扣。会员的「解锁全部天赋」不包含这 10 个。效果全部是机制型的。</p>';
    SPECIAL_TALS.forEach(n => {
      const on = spOn(n.id);
      html +=
        '<div class="tal-node sp' + (on ? ' on' : '') + '">' +
        '<span class="tal-ico">' + n.icon + '</span>' +
        '<div class="tal-body">' +
        '<span class="tal-name">' + n.name + '</span>' +
        '<span class="tal-desc">' + n.desc + '</span>' +
        '<span class="tal-cost">' + (on ? '已解锁 · 永久生效' : '星章 ' + n.cost + ' · 永久生效') + '</span>' +
        '</div>' +
        (on ? '' : '<button type="button" data-sptal="' + n.id + '"><svg class="badge-ico" aria-hidden="true"><use href="#icoBadge"/></svg>' + n.cost + '</button>') +
        '</div>';
    });
    box.innerHTML = html;
  }
  function doTalentUnlock(id) {
    if (unlockTalent(id)) {
      renderTalentModal();
      renderGalaxy();
      toast('天赋已解锁', 1800);
    }
  }

  function renderStatModal() {
    const b = gxEl('statBody');
    if (!b) return;
    const ownedPets = Object.keys((state.pets && state.pets.owned) || {}).length;
    let badges = '';
    for (let i = 0; i <= mainTop(); i++) {
      badges += gxRow(WORLDS[i].emoji + ' ' + WORLDS[i].name + ' 星章 / 星尘', fmt(badgeStockOf(i)) + ' / ' + fmt(planetTotalOf(i)));
    }
    b.innerHTML =
      gxRow('总星尘', fmt(state.dust)) +
      gxRow('每秒自动产出', '+' + fmt(cps())) +
      gxRow('星章合计（天赋 / 星章商店 / 祭坛通用）', fmt(badgeStockTotal())) +
      gxRow('天赋点', fmt(tpNow())) +
      gxRow('通关星球', Math.min(MAIN_LAST + 1, mainTop() + (num(state.world) === mainTop() && state.worldDone ? 1 : 0)) + ' / ' + (MAIN_LAST + 1)) +
      gxRow('占领星球（含额外）', fmt(mainTop() + 1 + Object.keys(state.extraPlanets || {}).length)) +
      gxRow('小游戏次数 / 胜场', fmt(num(state.mini && state.mini.plays)) + ' / ' + fmt(num(state.mini && state.mini.wins))) +
      gxRow('已招募宠物', fmt(ownedPets)) +
      gxRow('VIP', isVip() ? '生效中' : '未开通') +
      badges;
  }

  function renderSignModal() {
    const b = gxEl('signBody');
    if (!b) return;
    const done = signinDone();
    b.innerHTML =
      gxRow('今日状态', done ? '已签到' : '未签到') +
      gxRow('连续签到', fmt(num(state.signin && state.signin.streak)) + ' 天') +
      gxRow('固定奖励', '天赋点 ×2') +
      gxRow('附加奖励', '星尘 × 当日总产出 5% · 星章 ×1（当前星球）') +
      gxRow('加速券', '宠物探索 30 分 ×1 · 无人机 30 分 ×1') +
      gxRow('连签第 7 天', '星章 ×5 · 自动收集加速券 1 小时 ×1 · 签到卫星 ×1（按卫星处理，自带一种技能）');
    const btn = gxEl('signBtn');
    if (btn) { btn.textContent = done ? '今天已签到' : '签到'; btn.disabled = done; }
    const ta = gxEl('ticketActs');
    if (ta) {
      const t = state.tickets || {};
      ta.innerHTML =
        '<button type="button" data-ticket="exp">探索券 ' + num(t.exp) + '</button>' +
        '<button type="button" data-ticket="drone">无人机券 ' + num(t.drone) + '</button>' +
        '<button type="button" data-ticket="auto">自动收集券 ' + num(t.auto) + '</button>';
    }
  }

  function renderVipModal() {
    const b = gxEl('vipBody');
    if (!b) return;
    const left = isVip() ? Math.max(0, Math.ceil((num(state.vip) - Date.now()) / 86400000)) : 0;
    b.innerHTML =
      gxRow('VIP 状态', isVip() ? '生效中 · 还剩 ' + left + ' 天' : '未开通') +
      gxRow('会员签到', !isVip()
        ? 'VIP 专属，开通后每天可领'
        : vipSignDone()
          ? '今日已领 · 连签 ' + num(state.vipSignStreak) + ' 天'
          : '今日可领 · 连签 ' + num(state.vipSignStreak) + ' 天') +
      gxRow('权益 1', '每天 30 星章（存入当前星球）') +
      gxRow('权益 2', '解锁全部天赋（12 个节点全部生效，不用花星章）') +
      gxRow('权益 3', '金曜星卫星：全星系总产出 ×' + GOLD_SAT_RATE + ' + 星章祭坛（产量/探索/皮卡丘）') +
      gxRow('权益 4', '排行榜专属称号') +
      gxRow('开通方式', '作者发放激活码，玩家不能自助开通');
    const acts = gxEl('vipActs');
    if (!acts) return;
    let html = '';
    if (!isVip()) {
      html +=
        '<div class="vip-code-box">' +
        '<input id="vipCodeInput" class="vip-code-input" placeholder="输入作者发放的激活码" ' +
        'autocomplete="off" autocapitalize="characters" spellcheck="false" />' +
        '<button type="button" data-vip-redeem="1">激活</button>' +
        '</div>' +
        '<p class="vip-code-tip">激活码形如 VIP-30-20290101-ABC123，只有作者能生成；管理员也没有开通权限。</p>';
    } else {
      html +=
        '<button type="button" data-vip-sign="1"' + (vipSignDone() ? ' disabled' : '') + '>' +
        (vipSignDone() ? '👑 今日已签到' : '👑 会员签到') +
        '</button>';
    }
    if (vipIsAuthor()) {
      html +=
        '<div class="vip-author-box">' +
        '<div class="vip-author-head">🔑 作者工具：生成激活码</div>' +
        '<div class="vip-code-box">' +
        '<input id="vipGenDays" class="vip-code-input" type="number" min="1" max="3650" value="30" />' +
        '<button type="button" data-vip-gen="1">生成</button>' +
        '<button type="button" data-vip-self="1">直接开通</button>' +
        '</div>' +
        '<div id="vipGenOut" class="vip-gen-out"></div>' +
        '</div>';
    }
    acts.innerHTML = html;
  }

  /* ---- 金曜星祭坛：卫星的独立升级面板 ---- */
  function renderGoldBox() {
    const box = el.goldBox;
    if (!box) return;
    // 金曜星是卫星：拥有它之后，任何星球都能打开祭坛
    const on = goldSatOn();
    box.classList.toggle('hidden', !on);
    if (!on) return;
    const have = badgeStockOf(GOLD_KEY);
    setText(
      el.goldTip,
      '星章合计 ' + fmt(badgeStockTotal()) + '（含金曜星 ' + fmt(have) + '）· 总产量 ×' + goldProdMul().toFixed(2) +
      ' · 探索速度 ×' + goldExpMul().toFixed(2) +
      (goldPetOn() ? ' · 皮卡丘已就位' : '')
    );
  }

  function renderGoldModal() {
    const b = gxEl('goldBody');
    if (!b) return;
    const have = badgeStockOf(GOLD_KEY);
    // 升级从星章合计里扣，按钮的可用判定也必须是合计，否则别的星球有钱也点不动
    const total = badgeStockTotal();
    const pet = goldPetOn();
    const prodLv = goldLv('prod');
    const expLv = goldLv('exp');
    const prodCost = goldCost('prod');
    const expCost = goldCost('exp');
    let html =
      gxRow('金曜星星章', fmt(have) + ' 枚（卫星专属，算在合计里）') +
      gxRow('星章合计（所有星球）', fmt(total) + ' 枚，升级直接从这里扣') +
      gxRow('总产量加成', '×' + goldProdMul().toFixed(2) + '（Lv.' + prodLv + '）') +
      gxRow('探索速度加成', '×' + goldExpMul().toFixed(2) + '（Lv.' + expLv + '）');
    html +=
      '<div class="au-item">' +
      '<div class="au-name">📈 总产量 +15%</div>' +
      '<div class="au-skill">每级 +15%，对整个星系生效 · 下一级 ' + prodCost + ' 星章</div>' +
      '<button type="button" data-gold="prod"' + (total < prodCost ? ' disabled' : '') + '>' +
      '升到 Lv.' + (prodLv + 1) + '（' + prodCost + ' 星章）</button>' +
      '</div>' +
      '<div class="au-item">' +
      '<div class="au-name">🐾 宠物探索速度 +15%</div>' +
      '<div class="au-skill">每级 +15%，宠物出门更快回来 · 下一级 ' + expCost + ' 星章</div>' +
      '<button type="button" data-gold="exp"' + (total < expCost ? ' disabled' : '') + '>' +
      '升到 Lv.' + (expLv + 1) + '（' + expCost + ' 星章）</button>' +
      '</div>' +
      '<div class="au-item">' +
      '<div class="au-name">⚡ 皮卡丘</div>' +
      '<div class="au-skill">' +
      (pet
        ? '已招募 · 全星系悬浮，点星球时每 60 次给你打一次气。不赚钱，纯陪伴。'
        : '一次性 ' + GOLD_PET_COST + ' 星章 · 招募后全星系通用，换星球也在。') +
      '</div>' +
      (pet
        ? '<button type="button" disabled>已招募</button>'
        : '<button type="button" data-gold="pet"' + (total < GOLD_PET_COST ? ' disabled' : '') + '>' +
          '招募（' + GOLD_PET_COST + ' 星章）</button>') +
      '</div>';
    b.innerHTML = html;
  }

  function renderAuctionModal() {
    const b = gxEl('auctionBody');
    if (!b) return;
    const rows = auctionRows();
    const online = auctionNet.on;
    const waiting = !online && auctionCloudOk() && !auctionNet.items.length;
    let html =
      '<p class="gx-tip">' +
      (online
        ? '全服同一场：所有人看到的两颗拍品、当前最高价都一样，出价被别人超过会立刻显示。每天中午 12:00 换新一场。'
        : waiting
          ? '正在连服务器…（连上后就是全服同一场）'
          : '现在是本机离线拍场：没登录服务器，只有你自己看得到，登录后才和别人互通。') +
      '</p>';
    if (!waiting) rows.forEach((it, i) => {
      const status = it.settled
        ? it.won
          ? '已成交（归你）'
          : '已成交' + (it.bidderName ? '（' + it.bidderName + '）' : '')
        : it.mine
          ? '你是最高价 · 再保持 ' + Math.ceil(it.leftMs / 60000) + ' 分钟'
          : it.price > 0
            ? '当前最高价：' + (it.bidderName || '其他人')
            : '无人出价';
      html +=
        '<div class="au-item">' +
        '<div class="au-name">' + it.emoji + ' ' + it.name + '</div>' +
        '<div class="au-skill">' + satSkillText({ skill: it.skill }) + '</div>' +
        '<div class="stat-row"><span>当前价</span><b>' + (it.price ? fmt(it.price) : '—') + '</b></div>' +
        '<div class="stat-row"><span>状态</span><b>' + status + '</b></div>' +
        (it.settled
          ? ''
          : it.mine
            ? '<button type="button" data-bid="' + i + '" disabled>已是最高价</button>'
            : '<button type="button" data-bid="' + i + '">出价 ' + fmt(it.next) + ' 星尘</button>') +
        '</div>';
    });
    const extra = Object.values(state.extraPlanets || {});
    if (extra.length) {
      html += '<p class="gx-tip">已占领的卫星（每颗只有一种功能，同类取最高）</p>';
      extra.forEach(e => { html += gxRow(e.emoji + ' ' + e.name, satSkillText(e)); });
    }
    b.innerHTML = html;
    // 打开/刷新弹窗时顺手拉一次服务器的价格（有节流，不会连点）
    if (auctionCloudOk()) auctionPull(false);
  }

  /* ---- 更新公告：老玩家进游戏看两次，新用户不弹 ----
     版本号规则：一律三位「主.次.修」，如 2.0.01、2.0.02、2.1.0；
     发版只改这一处 NOTICE_VER 和顶部公告里的文字，别再用 v5.x 那种两位写法。 ---- */
  const NOTICE_VER = '1.34.10';
  const NOTICE_HTML = [
    '<h4>v' + NOTICE_VER + ' 星系总览重做 · 两个宇宙彻底分开</h4><ul><li>星系界面<b>整个重写</b>：不再用 emoji 贴纸和灰卡片，13 颗星球全部用 CSS 画成会发光的球体——土星套着环、太阳在呼吸、中子星射出极向光束、黑洞围着一圈吸积盘、晶体星是棱面球、幽灵星泛着冷光</li><li><b>第一宇宙和第二宇宙彻底分开</b>：顶上两个宇宙标签，第一宇宙只有 13 颗主线星球，第二宇宙只有两个星洞，各自单独一页，不再从头到尾连成一长串</li><li>第二宇宙写清了<b>怎么开</b>：未轮回时是一道封印门，按顺序列出「打通 13 颗 → 执行一次轮回 → 撕开边界」，按钮直接带你去通关，或当场轮回</li><li>每张星球卡带上进度条和状态标签：<b>当前 / 通关 / 跃迁 / 锁定</b>一眼分清，星尘和星章各占一行；星洞卡显示已吞质量和毕业线的进度</li><li>底部功能栏换成线性图标：排行榜、星球预览、天赋树、星章商店、统计、拍卖、星域共点、签到、VIP、玩家群</li></ul>',
    '<h4>v' + NOTICE_VER + ' 轮回与两颗星洞 · 点击力 ×100</h4><ul><li>第一宇宙通关后能<b>轮回</b>：重置第一宇宙，点击力永久 ×100，最多叠 6 次（×1e12）；宠物、星章、成就、天赋、商店全部保留</li><li>轮回会开启<b>第二宇宙</b>：🕳️ 噬星深渊（吞满 1000 京）→ 🌀 双生虫洞（吞满 10 万京），两颗都有自己的画面、天幕和音效</li><li>星洞里多了主动玩法：<b>三个引力节点</b>轮流点吃质量、叠共振、攒能量；能量满 100 放<b>奇点爆发</b>，15 秒全产出 ×6；双生虫洞还要<b>交替命中</b>维持同步率</li><li>噬星深渊是三层吸积盘 + 光子环 + 极向喷流；双生虫洞是两个互相绕转的视界 + 旋转喉管 + 双向粒子流；点击音、节点音、爆发音都是新做的</li><li>从星洞随时能「回第一宇宙」，回来的位置记着；星洞进度按星洞各存一份</li></ul>',
    '<h4>v' + NOTICE_VER + ' 星章按合计算 · 身份不再只认当前星球 · 商人能买了</h4><ul><li>修了「星球里明明有 20 枚星章，身份却只说有 4 枚」：身份判定和「下一站」进度条以前只看<b>当前这颗星球</b>的余量，进度条那处还错取成了小游戏星章，所以两个数字对不上</li><li>现在身份判定、「还差什么」提示、下一站进度条、顶部星章、天赋树、星章商店、金曜星祭坛全部按<b>所有星球合计</b>算；买东西也从合计里扣，先扣当前星球，不够自动用别的星球的零头</li><li>修了<b>星章商人点不动</b>：商人的面板和星章商店用了同一个弹窗 id，结果货画进了商店里，点按钮又被商店的点击处理接走，认不出药水。现在两边彻底分开，药水也从星章合计里扣</li><li>每颗星球自己的余额没变，星系总览里仍能看到每颗星的明细</li></ul>',
    '<h4>v' + NOTICE_VER + ' 星章合起来花 · 日冕耀斑能放了 · 新星章图标</h4><ul><li>天赋树、星章商店、金曜星祭坛、星球药水商店现在都按<b>所有星球的星章合计</b>扣钱：以前各存各的、必须凑够某一颗星球，散着攒也买不了；天赋面板顶部直接显示「可用星章」</li><li>修了太阳的<b>日冕耀斑</b>充能满了却点不动的问题：按钮建出来的时机晚于事件绑定，点击没接上；同时把「充满」判定放宽 1 点，充满后不会再被小数差一点卡住</li><li>星章换新图标了：金色六边棱章 + 青色水晶核心 + 暖色光晕，顶部、天赋树、星章商店、小游戏面板统一换成这个</li></ul>',
    '<h4>v' + NOTICE_VER + ' 更省电、更流畅</h4><ul><li>点星球的时候不再每一下都把整页重排一次：连点更跟手，手机也不容易发烫</li><li>顶部数字的字号只量一次就记住，之前每秒要重复排版几十次，小屏和低配机上最容易掉帧</li><li>星空背景和暗角缓存成一张图，每帧少画三块全屏渐变；真的掉帧时会自动把画布精度降一档，先保流畅</li><li>身份 / 成就这类慢变化的列表改成 0.4 秒刷一次，把省下的力气都留给点击和粒子效果</li></ul>',
    '<h4>v' + NOTICE_VER + ' 星域共点奖励改版 · 星章商店 · 10 个特殊天赋</h4><ul><li>共点不再发星尘：<b>每天按名次发星章</b>，第 1 名 30、第 2 名 20、第 3 名 10；<b>前三名当天点击收益 +10%</b>，次日 0 点后第一次打开自动到账</li><li>新增 <b>🛒 星章商店</b>（星系总览里）：10 件<b>买断制永久加成</b>，不卖药水，价格按强度从 35 到 160 星章</li><li>天赋树新增 <b>10 个特殊天赋</b>，每个 100 星章：时空回响、暴击连锁、星尘银行、量子跃迁、命运骰子、共鸣永动、星章再生、宝箱磁铁、时间借贷、终焉凝视。<b>会员不送，只能自己攒</b></li><li>修了身份表的星章显示：需求后面直接标「当前 X」，进行中的身份会写清楚还差什么，不再出现「明明有星章却不升」的错觉</li></ul>',
    '<h4>v' + NOTICE_VER + ' 星域共点：全服一起点炫彩星球</h4><ul><li>原来的 <b>⚔️ 星域共讨</b> 换成了 <b>🌌 星域共点</b>：不再打虫子，改成一起点一颗不断变色的炫彩星球，界面和连击音效都做成了炫彩风</li><li><b>不限次数、不用冷却</b>，想点多快就点多快；<b>全服总点击数</b>实时累计，每天 0 点清零重来</li><li>原来的击破星尘奖励随之取消——这是每天一起热闹一下的集体仪式；贡献榜还在，能看到今天谁点得最多</li><li>反连点器：<b>连续 30 秒又快又规律</b>的点击会被判成机器操作，当天不能再点；正常手点完全不受影响</li></ul>',
    '<h4>v' + NOTICE_VER + ' 星域共讨：全服一起打 BOSS</h4><ul><li>星系总览（🌌）下面多了一个 <b>⚔️ 星域共讨</b>：每天 0 点刷新一只世界 BOSS，全服一起打，血条是共享的</li><li>每人<b>每天 8 次出击、间隔 45 秒</b>；伤害不是随便填的，服务器按你的榜分算（榜分越高打得越重），所以改动本地没用</li><li>打死后按贡献发星尘：<b>你自己榜分的 1%</b>，前三名 ×3 / ×2 / ×1.5，保底 5000。奖励走云端待发放，下次同步存档时自动进账，不会丢</li><li>没登录也能看血量和贡献榜，登录后才能出手；贡献榜是当天的全服排行</li><li>数值会随人数调：人少的时候血条推得慢，如果觉得太难打，群里说一声</li></ul>',
    '<h4>v' + NOTICE_VER + ' 每天换一个天象</h4><ul><li>顶上多了一个<b>「🌠 今日天象」</b>：每天 0 点换一次，全服当天看到的是同一个，点开能看到今天是什么效果</li><li>现在有 10 种：星雨倾泻（点击 ×1.5）、静潮星海（自动 ×1.3）、双子星辉 / 晶簇盛放（全产出 ×1.12 / ×1.15）、裂空雷暴（暴击率 +12%）、长夜无光（离线 +25%），还有流火疾行、深空回响、星尘湍流、静默星域四种「偏科」的</li><li>10 天正好轮完一轮，不会连着两天一样；带 ×0.85 那种是当天的代价，<b>净收益都是正的</b>，不至于今天不想玩</li><li>天象只乘产出、点击、暴击率和离线收益，<b>不动存档、排行榜和已有身份</b>，谁也不会因为今天的天象吃亏</li><li>星系页（🌌）里也有一条横条显示今天的天象，点开是同一份说明</li></ul>',
    '<h4>v' + NOTICE_VER + ' 能装到桌面了 · 断网也能进</h4><ul><li>手机浏览器打开后，用菜单里的「添加到主屏幕」（苹果叫「添加到主屏幕」），桌面上会多一个点点星球的图标，点开就是全屏游戏，跟 App 一样</li><li><b>断网也能进</b>：页面和脚本会在本机留一份缓存，地铁里、信号差的时候也能点两下；联网后再自动拿最新版</li><li>以后有新版本，正常打开一次就自动更新，不用卸载重装；想确认版本还是看页面最底下的小字</li></ul>',
    '<h4>v' + NOTICE_VER + ' 星系页的星球名不再挤成一坨</h4><ul><li>星球多起来之后，轨道上的名字标签会互相压住，好几个人提过「曜金星和永恒星球叠在一起了」</li><li>现在名字改成上下交替摆放：相邻轨道的标签自动错开，当前星球还是金色高亮，其它星球点一下就能进</li><li>标题下面那行字也换了：以前是固定的「点星球进去经营」，现在显示<b>当前在哪颗星球、一共解锁了几颗</b></li></ul>',
    '<h4>v' + NOTICE_VER + ' 更新日志谁都能翻</h4><ul><li>以前更新公告只有老玩家能看到两次，后来的玩家完全不知道改了什么</li><li>现在设置里多了一项「📢 更新日志」，任何人随时都能打开，从最新一版一直翻到最早的记录</li></ul>',
    '<h4>v' + NOTICE_VER + ' 设置里能放背景音乐，现在会主动告诉你</h4><ul><li>很多人压根不知道设置里藏着 12 首背景音乐，还以为点点星球是纯静音的：现在<b>刚进游戏会在顶部亮一条提示</b>，摸鱼发呆一会儿也会弹个小窗提醒</li><li>提示只是指路，不会自己响：点「打开」直接进音乐面板，点 ✕ 就收起来，音乐默认还是关着的</li><li><b>真放过一次歌之后就永久不再提示</b>；一直不想看的话，最多弹 10 次就自动停</li></ul>',
    '<h4>v' + NOTICE_VER + ' 榜分改成「现在手里有多少」</h4><ul><li>以前排行榜算的是「每颗星球累计赚到过多少」，而游戏里别处显示的是现金 / 股市口径，两套账容易对不上（星球里显示一个数、外面合计又是另一个数）</li><li>现在全游戏只剩一个合计：<b>各星球钱包里的星尘相加，再加上当前星球压在股市里的钱</b>，星系页、统计页、排行榜看到的永远是同一个数</li><li>界面上原来的「累计」字样一并改成「星尘」；身份面板里的那一项改叫「历史最高」，只用来解释身份为什么达标，不再参与排行</li><li>榜分不再只升不降：花掉星尘、股市亏了会真的掉分，排行榜从此反映的是当下的持有量</li></ul>',
    '<h4>v' + NOTICE_VER + ' 后面几颗星球不再一冲就过</h4><ul><li>有玩家反馈「第一颗星球挺耐玩，从第二颗开始反而越玩越快」，查下来是宠物、股市、天赋、星章这些加成会跨星球累积，收入涨得比身份门槛快</li><li>这一版把第 2 颗（地球）到第 13 颗（幽灵星）的身份门槛依次抬高：地球 ×2.0、土星 ×2.2、太阳 ×2.4、中子星 ×2.6、黑洞 ×2.8、曜金 ×3.0、终焉 ×3.2、星云 ×3.4、永恒 ×3.6、熔核 ×3.8、晶体 ×4.0、幽灵 ×4.2</li><li>只动身份 / 声望 / 资产这一条线，升级价格、点击收益、宠物探索都不变；第一颗星球（月亮）完全不动，新玩家开局手感不受影响</li><li>已经拿到的身份不会退回去，只是下一级会比以前难一点；声望和资产价格同步抬高，不会出现「星尘够了声望买不满」</li></ul>',
    '<h4>v' + NOTICE_VER + ' 背景音乐全部换成真人原曲</h4><ul><li>之前那套背景音乐是代码实时合成的「氛围改编」，听起来就是一片电子嗡嗡声，跟原曲一点关系都没有；这一版<b>全部换成真实原曲音频</b>，10 首在游戏里直接播放</li><li>曲目还是那 10 首：For Ya、5:20AM、Dancin、Astronomia、Numb、Believer、起风了、溯 Reverse、阿拉斯加海湾、热爱105°C的你</li><li>第一次点播才下载那一首（每首 2.5-5MB），之后走浏览器缓存；点同一首再点一下是暂停，音量、切歌都在原来的设置里</li><li>流量紧的话建议连 Wi-Fi 听；手机上放歌和音效可以分开调，互不影响</li></ul>',
    '<h4>🐧 玩家群开放了 · 群号 ' + QQ_GROUP.num + '</h4><ul><li>版本预告、卡关求助、报 Bug 都放群里，群里偶尔也会发星章</li><li>游戏里点星系总览最下面的 <b>🐧 玩家群</b>，或者页面最底下那行小字，就能一键复制群号 / 跳去 QQ 加群</li></ul>',

    '<h4>v' + NOTICE_VER + ' 宠物探索收益再翻十倍</h4><ul><li>宠物探索的基础收益从 ×2 提到 ×20（在原来基础上再 ×10）：同样一趟 5 分钟探索，带回来的星尘是原来的 10 倍</li><li>流派「潮汐共鸣」、卫星探索加成、金曜星探索速度照旧叠加；已经出门的那趟还是出发时算好的数值，新出发的才吃新倍率</li></ul>',

    '<h4>v' + NOTICE_VER + ' 拍卖改成每天中午 12:00 换新</h4><ul><li>拍卖场次从「每天零点」改成「每天中午 12:00」换新：12 点之前看到的是上一场，12 点一到换成新的两颗拍品</li><li>晚上出的价和 1 小时保护期不会再在半夜被吞掉：哪怕跨过 0 点，还是按同一场继续算，直到中午 12 点才换场</li><li>今天凌晨按旧规则发出的那一场已经作废重发，换成新的两颗；之前拍到的还没领取，不影响任何人的存档</li></ul>',

    '<h4>v' + NOTICE_VER + ' 金曜星能升了 · 药水降价 · 会员签到 20 星章 · 星系更好看</h4><ul><li>金曜星祭坛修好了：以前只认金曜星自己的星章，主星球星章再多也点不动；现在先花金曜星的，不够自动从当前星球补，星章够就能升级</li><li>老 VIP 存档里没有金曜星卫星记录的，进游戏会自动补上，祭坛入口不会再消失</li><li>星章药水大降价：1~2 枚星章一瓶（原来 4~8 枚）</li><li>会员签到：每天 20 星章（原来 5 枚），直接进当前正在玩的星球；连签 7 天照旧额外 +10</li><li>星系总览改版：轨道上的每颗星球都画成有颜色的球体，带高光和光晕，当前星球会呼吸发光；轨道半径按屏幕自适应，手机上也能看全</li></ul>',

    '<h4>v' + NOTICE_VER + ' 数值再平衡 + 音效升级</h4><ul><li>为什么再改：上次按「5 次/秒」算的曲线，实测玩家是几根手指一起点、50 次/秒往上，再加上星章/股市/天赋/宠物探索叠满，一颗星 1 分钟就过了。这次把点击、宠物探索、挂机、声望、星章、卫星、股市、天赋全放进模拟器一起算了</li><li>新基准（50 次/秒 + 正常加成）：第 1 颗星球约 45 分钟，第 13 颗约 129 分钟，全线约 19 小时；肝满的老玩家约 2.6 小时全线</li><li>乘区收敛，不再叠成天文数字：星章 3%/个→1%，股市系数 0.42→0.15，共振天赋 ×2.5→×1.5，天赋树 ×2.5→×1.4，黄金卫星 ×2→×1.3</li><li>宠物探索是最大漏洞：以前 60 分钟的探索一次给 5 天挂机产出，三只一起跑给 15 天，等于通关都靠探索。现在缩短到约 4 小时（收益倍率 30/44/60 → 1/1.5/2）</li><li>挂机补偿：离线效率 55%→75%，无人机产出翻倍，不点也能慢慢推</li><li>音效升级：加了压缩器和程序生成混响，声音不再干瘪；每颗星球有自己一段低频环境铺底；连击越猛屏幕边缘光晕越亮；晋升时有全屏冲击波</li></ul>',
    '<h4>v' + NOTICE_VER + ' 修复全星球累计对不上</h4><ul><li>拉云存档时，服务器顶层数字是「全星球累计之和」，以前会被误当成本星球累计，导致某颗星球一进去就显示几万亿、排行榜再加一遍就翻倍。现在拉档会还原成每颗星球自己的真实累计</li><li>当前星球的累计改成每秒写进快照，星系页、排行榜、上下传看到的是同一个数，不再出现「里面已经涨了、外面还是旧值」</li><li>后台自动收集不再凭空生成半截星球存档，进老星球不会再丢升级</li></ul>',
    '<h4>v2.1.01 修复：顶部数字被省略号截断</h4><ul><li>手机小屏上「星尘」一变长就被截成「1.2…」，现在按长度自动缩字号，12.34万、999.9万亿都能完整显示</li><li>小游戏的每日次数扣掉后立刻存盘，刷新页面不会再把次数白刷回来</li><li>小游戏脚本没加载出来时，不再白白扣掉一次游玩次数</li></ul>',
    '<h4>v2.1.00 金曜星改回卫星</h4><ul><li>旧的「第 11 颗星球」版金曜星整个删了：它不再出现在星球列表、不占主线进度、不写星球存档，也不会再把身份门槛和数值带歪</li><li>现在它是一颗真正的卫星：VIP 拥有后，整个星系的总产出直接 ×' + GOLD_SAT_RATE + '，换哪颗星球都生效</li><li>「🌟 金曜星祭坛」保留：用金曜星自己的星章升总产量 +15%／探索速度 +15%，30 星章招募皮卡丘；星章不占任何星球的库存，VIP 每天额外发 2 枚</li><li>旧存档里那份假星球的进度会被丢弃，主线按你原本所在的星球继续算；VIP 和账号不受影响</li></ul>',
    '<h4>v5.2 修复：星球数据不再串</h4><ul><li>星尘按星球各算各的：第二颗星球赚到 90 亿，第一颗星球还是它自己的数，切来切去互不影响</li><li>探索队也按星球分开：在哪颗星球派的伙伴就只在那颗星球出门，换星球不会看到别人的队伍</li><li>探索位跟着本星球伙伴数走：只有两只伙伴就只画两个位</li><li>已通关星球的后台收入记在它自己账上，不再倒进当前星球</li></ul>',
    '<h4>会动的星系轨道</h4><p>星系总览里，已拥有的星球会沿各自轨道公转，点轨道上的星球直接进入经营。</p>',
    '<h4>曜金星球 · 终焉星球</h4><p>第一宇宙收尾两颗新星球，各有 9 级专属身份、建筑与奇观资产线。</p>',
    '<h4>新增第 9、10 颗星球</h4><p>星云星球与永恒星球，各有专属身份、升级、资产、伙伴与天色。</p>',
    '<h4>两套新玩法</h4><ul><li>星云星球「星云涌动」：星云值随时间和点击积攒，满了点状态条释放，18 秒全产出 ×2.6</li><li>永恒星球「永恒回响」：每次点击叠 1 层，满 12 层下一击引爆，点击收益 ×5.2</li></ul>',
    '<h4>全新星系主界面</h4><p>进入游戏先看到自己的星系（玩家名 + 星系），有排行榜、星球预览、天赋树、统计；点星球才进去经营。</p>',
    '<h4>星章改为每颗星球独立库存</h4><p>各存各的，<b>不能跨星球拼凑</b>；解锁天赋必须指定一颗星球支付。</p>',
    '<h4>新增系统</h4><ul><li>天赋树：2 超级 + 4 基础，消耗星章和天赋点</li><li>每日签到：天赋点 ×2、星尘、星章、加速券，连签第 7 天额外奖励</li><li>VIP：每天 30 星章、解锁全部天赋、金曜星卫星（全星系 ×10 产出 + 祭坛）、排行榜称号</li><li>星球拍卖：每天两颗，星尘出价，最高价保持 1 小时无人加价成交</li></ul>',
    '<h4>玩法调整</h4><ul><li>每颗星球小游戏次数按 15 / 30 / 45… 递增</li><li>所有已通关星球后台持续自动收集星尘</li></ul>',
    '<h4>难度大幅上调</h4><p>星球起点 ×3、每级门槛倍率 +0.9、身份线系数 ×2.5，后期明显更硬。</p>',
    '<h4>第二宇宙关闭</h4><p>十颗星球通关即毕业。</p>',
    '<h4>全服进度重置</h4><p>所有玩家进度已清零，账号保留，从第一颗星球重新开始。</p>'
  ].join('');

  /* 把公告内容画进弹窗。自动弹（老玩家）和设置里主动看（所有人）共用这一份 */
  var noticeAuto = false; // 这次弹窗是不是自动弹的（自动弹才计次，主动翻日志不算）
  function renderNotice() {
    const m = gxEl('noticeModal');
    const body = gxEl('noticeBody');
    if (!m || !body) return null;
    const t = gxEl('noticeTitle');
    if (t) t.textContent = '📢 v' + NOTICE_VER + ' 更新公告';
    body.innerHTML = NOTICE_HTML;
    return m;
  }
  function maybeShowNotice() {
    if (!state.veteran) return;
    if (!state.notice || typeof state.notice !== 'object') state.notice = { seen: 0 };
    // 版本号从 5.3 换成 2.0.01：只是改编号，不该再弹一遍旧公告
    if (state.notice.ver === '5.3') state.notice.ver = NOTICE_VER;
    // 真出新版本时才重新计次，老玩家也能看到本次更新
    if (state.notice.ver !== NOTICE_VER) state.notice.seen = 0;
    if (num(state.notice.seen) >= 2) return;
    const m = renderNotice();
    if (m) {
      noticeAuto = true;
      m.classList.remove('hidden');
    }
  }
  /* 设置里的「📢 更新日志」：任何人随时都能翻，不计入自动弹出次数 */
  function openNoticeLog() {
    const m = renderNotice();
    if (m) {
      noticeAuto = false;
      m.classList.remove('hidden');
    }
  }
  function closeNotice() {
    const m = gxEl('noticeModal');
    if (m) m.classList.add('hidden');
    if (!state.notice || typeof state.notice !== 'object') state.notice = { seen: 0 };
    // 主动从设置里翻日志：不消耗老玩家的自动弹出次数
    if (noticeAuto) state.notice.seen = num(state.notice.seen) + 1;
    state.notice.ver = NOTICE_VER;
    save();
  }

  function gxAction(name) {
    if (name === 'rank') { showLeader(); return; }
    if (name === 'preview') { hideGalaxy(); openPreview(state.world); return; }
    if (name === 'talent') { renderTalentModal(); openGxModal('talModal'); return; }
    if (name === 'shop') { renderShopModal(); openGxModal('shopModal'); return; }
    if (name === 'stats') { renderStatModal(); openGxModal('statModal'); return; }
    if (name === 'signin') { renderSignModal(); openGxModal('signModal'); return; }
    if (name === 'vip') { renderVipModal(); openGxModal('vipModal'); return; }
    if (name === 'auction') { renderAuctionModal(); openGxModal('auctionModal'); return; }
    if (name === 'boss') {
      // 星域共点：界面和请求都在 boss.js 里，这里只负责打开
      if (window.Boss) { window.Boss.open(); return; }
      flashTip('共讨模块没加载出来，刷新一下试试', 3000);
      return;
    }
    if (name === 'settings') {
      // 设置统一放在星球外面（星系总览）：复用登录门上的设置按钮，打开同一套面板
      const b = document.getElementById('setBtn');
      if (b) b.click();
      return;
    }
    if (name === 'qq') { openQQ(); return; }
  }

  /* ---------- 玩家群 ---------- */
  function qqNum() {
    return String(QQ_GROUP.num || '').replace(/\D/g, '');
  }
  function renderQQ() {
    const no = qqNum();
    const numEl = gxEl('qqNum');
    if (numEl) numEl.textContent = no || '暂未公布';
    const join = gxEl('qqJoin');
    if (!join) return;
    if (!no) { join.classList.add('hidden'); return; }
    join.classList.remove('hidden');
    join.href = QQ_GROUP.join || ('mqqapi://card/show_pslcard?src_type=internal&version=1&uin=' + no + '&card_type=group&source=qrcode');
  }
  function openQQ() {
    renderQQ();
    hideQQPromo(true); // 已经点进来看了，推广条不用再出现
    openGxModal('qqModal');
  }
  function copyQQ() {
    const no = qqNum();
    if (!no) { toast('群号还没公布', 1800); return; }
    const done = () => toast('群号已复制：' + no, 2000);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(no).then(done, () => copyQQFallback(no, done));
    } else {
      copyQQFallback(no, done);
    }
  }
  function copyQQFallback(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      done();
    } catch (e) {
      toast('复制失败，手动记一下：' + text, 3200);
    }
  }
  function maybeShowQQPromo() {
    const bar = gxEl('qqPromo');
    if (!bar) return;
    let seen = 0;
    try { seen = Number(localStorage.getItem(QQ_PROMO_KEY)) || 0; } catch (e) {}
    if (seen < 0) return; // 点过「查看」，永久不再弹
    if (Date.now() - seen < 3 * 24 * 3600 * 1000) return; // 三天一次
    const sub = gxEl('qqPromoSub');
    const no = qqNum();
    if (sub) sub.textContent = no ? ('群号 ' + no + ' · 版本预告 / 卡关求助') : '版本预告 / 卡关求助';
    bar.classList.remove('hidden');
  }
  function hideQQPromo(forever) {
    const bar = gxEl('qqPromo');
    if (bar) bar.classList.add('hidden');
    try { localStorage.setItem(QQ_PROMO_KEY, forever ? '-1' : String(Date.now())); } catch (e) {}
  }

  function bindGalaxy() {
    if (gxBound) return;
    const root = gxEl('galaxyView');
    if (!root) return;
    gxBound = true;
    root.addEventListener('click', e => {
      // 宇宙切换：第二宇宙没开启时点不进去，直接说明原因
      const tabBtn = e.target.closest('[data-uni-tab]');
      if (tabBtn) {
        const t = Number(tabBtn.dataset.uniTab);
        if (t === 2 && !uni2Unlocked()) {
          toast('第二宇宙封印中：先打通第一宇宙 13 颗星球，再完成一次轮回', 3200);
          return;
        }
        gxUniTab = t;
        renderGalaxy();
        return;
      }
      const rbBtn = e.target.closest('[data-rebirth]');
      if (rbBtn) { doRebirth(); renderGalaxy(); return; }
      const goBtn = e.target.closest('[data-goto]');
      if (goBtn) { gxEnterPlanet(Number(goBtn.dataset.goto)); return; }
      const holeCard = e.target.closest('[data-hole]');
      if (holeCard) { hideGalaxy(); enterHole(Number(holeCard.dataset.hole)); return; }
      const card = e.target.closest('[data-planet]');
      if (card) { gxEnterPlanet(Number(card.dataset.planet)); return; }
      if (e.target.closest('[data-sat]')) { renderGoldModal(); openGxModal('goldModal'); return; }
      const btn = e.target.closest('[data-gx]');
      if (btn) { gxAction(btn.dataset.gx); return; }
      if (e.target.closest('#gxClose')) hideGalaxy();
    });
    // 设置统一放在星球外面（星系总览右上角）：复用登录门上的设置按钮，打开同一套面板
    const gxSettings = gxEl('gxSettings');
    if (gxSettings && !gxSettings.dataset.bound) {
      gxSettings.dataset.bound = '1';
      gxSettings.addEventListener('click', () => {
        const b = document.getElementById('setBtn');
        if (b) b.click();
      });
    }
    document.querySelectorAll('[data-close]').forEach(b => {
      b.addEventListener('click', () => closeGxModal(b.dataset.close));
    });

    // 今日天象：顶栏按钮和星系页横条都能点开说明（只绑一次）
    ['skyChip', 'gxSky'].forEach(id => {
      const b = $(id);
      if (b && b.dataset.skyBound !== '1') {
        b.dataset.skyBound = '1';
        b.addEventListener('click', () => {
          paintSky();
          openGxModal('skyModal');
        });
      }
    });
    const skyOk = $('skyOk');
    if (skyOk && skyOk.dataset.skyBound !== '1') {
      skyOk.dataset.skyBound = '1';
      skyOk.addEventListener('click', () => closeGxModal('skyModal'));
    }
    const talList = gxEl('talList');
    if (talList) {
      talList.addEventListener('click', e => {
        const conv = e.target.closest('[data-convtp]');
        if (conv) { convertTp(); return; }
        const spBtn = e.target.closest('[data-sptal]');
        if (spBtn) {
          if (buySpecialTal(spBtn.dataset.sptal)) { renderTalentModal(); renderGalaxy(); }
          return;
        }
        const un = e.target.closest('[data-unlock]');
        if (un) {
          const id = un.dataset.unlock;
          const n = talNode(id);
          if (!n) return;
          if (isVip()) { unlockAllTalent(); save(); renderTalentModal(); return; }
          doTalentUnlock(id);
        }
      });
    }
    const shopList = gxEl('shopList');
    if (shopList) {
      shopList.addEventListener('click', e => {
        const b = e.target.closest('[data-shop]');
        if (!b) return;
        const id = b.dataset.shop;
        if (buyShopItem(id)) { renderShopModal(); renderGalaxy(); }
      });
    }
    const signBtn = gxEl('signBtn');
    if (signBtn) signBtn.addEventListener('click', () => { doSignin(); renderSignModal(); renderGalaxy(); });
    const ticketActs = gxEl('ticketActs');
    if (ticketActs) {
      ticketActs.addEventListener('click', e => {
        const b = e.target.closest('[data-ticket]');
        if (!b) return;
        useTicket(b.dataset.ticket);
        renderSignModal();
      });
    }
    const auctionBody = gxEl('auctionBody');
    if (auctionBody) {
      auctionBody.addEventListener('click', e => {
        const b = e.target.closest('[data-bid]');
        if (!b) return;
        auctionBid(Number(b.dataset.bid));
      });
    }
    const vipActs = gxEl('vipActs');
    if (vipActs) {
      vipActs.addEventListener('click', e => {
        // 会员签到
        if (e.target.closest('[data-vip-sign]')) {
          doVipSignin();
          return;
        }
        // 换取激活码：只有作者签发的码能通过
        if (e.target.closest('[data-vip-redeem]')) {
          const inp = gxEl('vipCodeInput');
          const r = redeemVipCode(inp ? inp.value : '');
          if (!r.ok) { toast('❌ ' + r.why, 2400); return; }
          toast('⭐ VIP 激活成功：' + r.days + ' 天', 3000);
          renderVipModal();
          renderGalaxy();
          return;
        }
        // 作者工具：生成 / 直接开通
        if (e.target.closest('[data-vip-gen]')) {
          const inp = gxEl('vipGenDays');
          const code = makeVipCode(inp ? inp.value : 30);
          const out = gxEl('vipGenOut');
          if (out) {
            out.textContent = code;
            out.classList.add('on');
            out.addEventListener('click', () => {
              try {
                navigator.clipboard.writeText(code);
                toast('激活码已复制', 1600);
              } catch (_) {}
            });
          }
          return;
        }
        if (e.target.closest('[data-vip-self]')) {
          if (!vipIsAuthor()) return;
          const inp = gxEl('vipGenDays');
          applyVip(inp ? inp.value : 30);
          toast('⭐ 作者已直接开通 VIP', 2400);
          renderVipModal();
          renderGalaxy();
        }
      });
    }
    const noticeOk = gxEl('noticeOk');
    if (noticeOk) noticeOk.addEventListener('click', closeNotice);
    // 玩家群：页脚入口 / 复制群号 / 推广条
    const qqLink = gxEl('qqLink');
    if (qqLink) qqLink.addEventListener('click', openQQ);
    const qqCopy = gxEl('qqCopy');
    if (qqCopy) qqCopy.addEventListener('click', copyQQ);
    const qqPromoOpen = gxEl('qqPromoOpen');
    if (qqPromoOpen) qqPromoOpen.addEventListener('click', () => { hideQQPromo(true); openQQ(); });
    const qqPromoClose = gxEl('qqPromoClose');
    if (qqPromoClose) qqPromoClose.addEventListener('click', () => hideQQPromo(false));
    setTimeout(maybeShowQQPromo, 20000);
    const gxOpen = gxEl('gxOpen');
    if (gxOpen) gxOpen.addEventListener('click', showGalaxy);
    // 金曜星祭坛：入口 + 弹窗里的升级按钮
    if (el.goldOpen) el.goldOpen.addEventListener('click', () => { renderGoldModal(); openGxModal('goldModal'); });
    const goldBody = gxEl('goldBody');
    if (goldBody) {
      goldBody.addEventListener('click', e => {
        const b2 = e.target.closest('[data-gold]');
        if (!b2) return;
        goldBuy(b2.dataset.gold);
        renderGoldModal();
      });
    }
  }

  window.DD = {
    get state() {
      return state;
    },
    worlds: WORLDS,
    featOpen: function (id) {
      return unlocked(id);
    },
    fmt: fmt,
    toast: toast,
    save: save,
    render: render,
    checkRanks: checkRanks,
    checkAchs: checkAchs,
    // 身份判定用的星尘（现金 + 股市里压着的钱）和它的两个构成项
    rankDust: rankDust,
    stockInvest: stockInvest,
    stockHeld: stockHeld,
    refreshRank: function () {
      recountRank();
      checkRanks();
      render();
    },
    switchTab: switchTab,
    // 第二宇宙
    laws: LAWS,
    // 星洞 / 轮回（调试与外部入口共用）
    enterHole: enterHole,
    leaveHole: leaveHole,
    holeHit: holeHit,
    holeBurst: holeBurst,
    holeTotalOf: holeTotalOf,
    doRebirth: doRebirth,
    rebirthReady: rebirthReady,
    enterUni2: enterUni2,
    switchUni: switchUni,
    upgradeColony: upgradeColony,
    buyTalent: buyTalent,
    lawId: lawId,
    colonyLevel: colonyLevel,
    renderUni: renderUni,
    // 登录门收起、跃迁等场景调用：把焦点从输入框上摘掉，让键盘继续能连点
    releaseKeys: blurField,
    // v3 星章独立库存 / 天赋点 / VIP 接口
    badgeStockOf: badgeStockOf,
    badgeStockAdd: badgeStockAdd,
    badgeStockSpend: badgeStockSpend,
    badgeStockSpendTotal: badgeStockSpendTotal,
    badgeStockTotal: badgeStockTotal,
    badgeStockTotal: badgeStockTotal,
    tpNow: tpNow,
    isVip: isVip,
    // VIP 激活码：expand.js / 作者页都要用
    makeVipCode: makeVipCode,
    redeemVipCode: redeemVipCode,
    vipIsAuthor: vipIsAuthor,
    applyVip: applyVip,
    renderVipModal: renderVipModal,
    maybeShowNotice: maybeShowNotice,
    grantSat: signinSatAward,
    vipSignDone: vipSignDone,
    doVipSignin: doVipSignin,
    talOn: talOn,
    talNodes: TAL_NODES,
    unlockTalent: unlockTalent,
    convertTp: convertTp,
    unlockAllTalent: unlockAllTalent,
    addDust: function (n) {
      if (!(n > 0)) return;
      state.dust += n;
      state.total += n;
      checkRanks();
      checkAchs();
      render();
    },
    get cps() {
      return cps();
    },
    get clickPower() {
      return clickPower();
    },
    // 连击数：state 里没有 combo 字段，fx.js 之前读 S().combo 永远是 0
    get combo() {
      return combo;
    },
    // 小游戏计分用：升级后的总倍率（不含本星球倍率，星球倍率用 worlds[world].gain）
    get upgMult() {
      return (
        (1 + sumUp('click')) *
        (1 + sumUp('mult')) *
        Math.pow(RANK_CLICK, state.rank) *
        resoMult() *
        sysMult()
      );
    },
    get rep() {
      return totalRep();
    },
    // 探索收益吃「潮汐共鸣」流派；pets.js 的 launch 里用
    get buffExp() {
      return buffExp();
    },
    // 卫星技能：pets.js 的探索收益 / 战力吃这两个乘数（同类只取最高）
    get satExplore() {
      return 1 + satBest('explore');
    },
    get satPower() {
      return 1 + satBest('power');
    },
    get buffName() {
      const b = buffOf();
      return b ? b.name : '';
    },
    get energy() {
      return state.energy || 0;
    },
    get energyMax() {
      return ENERGY_MAX;
    },

    // ===== 账号同步用：整份导出 / 整份替换，不做任何字段合并 =====
    exportData: function () {
      stashPlanet();
      prunePlanets();
      const d = JSON.parse(JSON.stringify(state));
      // 服务器的榜分只认存档顶层 total（它原本是「本星球累计」），所以上传副本里
      // 换成「当前星球现有的星尘」；真实的本星球累计另存 boardTotal，拉档时还原，
      // 绝不会把本机存档里的 total 改成榜分。
      try {
        const bs = boardScore();
        d.boardScore = bs;
        d.boardTotal = Number(state.total) || 0;
        d.total = bs;
      } catch (e) {}
      return d;
    },
    importData: function (d) {
      if (!d || typeof d !== 'object') return false;
      hydrate(d);
      applyWorld();
      // 切号 / 拉云档时把上一份存档留下的弹窗收掉
      el.buffModal.classList.add('hidden');
      hideSkillPop();
      if (window.DD && window.DD.scene) window.DD.scene.setWorld(state.world);
      buildUpgrades();
      buildAssets();
      buildRanks();
      buildAchs();
      buildWorldCards();
      render();
      // 立刻落盘：不然刷新页面会读回上一个账号的本地旧档
      try {
        save();
      } catch (e) {}
      return true;
    },
    // 星域共点名次奖励到账：星章直接进当前星球的库存
    medals: function (n) {
      n = Math.floor(Number(n) || 0);
      if (!(n > 0)) return;
      if (!state.medalShop) state.medalShop = {};
      badgeStockAdd(state.world, n);
      try { save(); } catch (e) {}
      render();
    },
    // 共点前三名的当天点击 +10%（服务端给日期，页面开着也立即生效）
    setBcBuff: function (d) {
      if (typeof d !== 'string' || !d) return;
      state.bcBuff = d;
      try { save(); } catch (e) {}
      render();
    },
    // 站长补发的星尘：钱包 + 累计 + 当前星球快照一起加
    credit: function (n) {
      n = Number(n) || 0;
      if (!(n > 0)) return;
      state.dust = (Number(state.dust) || 0) + n;
      state.total = (Number(state.total) || 0) + n;
      if (!state.pdata || typeof state.pdata !== 'object') state.pdata = {};
      if (!state.pdata[state.world]) state.pdata[state.world] = snapshotPlanet();
      const p = state.pdata[state.world];
      p.total = (Number(p.total) || 0) + n;
      try {
        save();
      } catch (e) {}
      render();
    },
    // 退出登录 / 切号前把内存和本地都清干净，绝不能残留上一个账号的进度
    clearAll: function () {
      try {
        for (const k of SAVE_KEYS) localStorage.removeItem(k);
        localStorage.removeItem(SAVE_BAK);
      } catch (e) {}
      state = newState();
      applyWorld();
      el.buffModal.classList.add('hidden');
      hideSkillPop();
      if (window.DD && window.DD.scene) window.DD.scene.setWorld(0);
      buildUpgrades();
      buildAssets();
      buildRanks();
      buildAchs();
      buildWorldCards();
      render();
    },
    // 排行榜 / 统计（星球外独立页）
    showLeader: showLeader,
    hideLeader: hideLeader,
    allTotal: allPlanetsTotal,
    boardScore: boardScore,
    rebuild: function () {
      buildUpgrades();
      buildAssets();
      buildRanks();
      buildAchs();
      buildWorldCards();
      render();
    }
  };
  window.DD.scene = scene;
  if (window.DDPets) window.DDPets.attach();
  if (window.DDSystems) window.DDSystems.attach();
})();
