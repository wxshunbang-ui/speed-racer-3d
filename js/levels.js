// ============================================================
// LEVEL DEFINITIONS - 30 Levels across 6 Worlds (ES Module)
// ============================================================

export const WORLDS = [
  { name: '城市赛道', color: '#00aaff', icon: '🏙️' },
  { name: '高速公路', color: '#00cc44', icon: '🛣️' },
  { name: '山地越野', color: '#ff8800', icon: '⛰️' },
  { name: '海滨飞驰', color: '#00cccc', icon: '🏖️' },
  { name: '太空站', color: '#aa00ff', icon: '🚀' },
  { name: '霓虹都市', color: '#ff0088', icon: '🌃' },
];

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}

function genOval(rx, rz, n, v) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * (rx + (Math.random() - 0.5) * v), 0, Math.sin(a) * (rz + (Math.random() - 0.5) * v)]);
  }
  return pts;
}

function genTrack(seed, complexity) {
  const pts = [], segs = 8 + Math.floor(complexity * 4);
  let x = 0, z = 0, angle = 0;
  const rng = mulberry32(seed);
  for (let i = 0; i < segs; i++) {
    angle += (rng() - 0.5) * (0.5 + complexity * 0.3);
    const dist = 30 + rng() * 40;
    x += Math.cos(angle) * dist;
    z += Math.sin(angle) * dist;
    pts.push([x, Math.max(0, (rng() - 0.3) * complexity * 5), z]);
  }
  let cx = 0, cz = 0;
  pts.forEach(p => { cx += p[0]; cz += p[2]; });
  cx /= pts.length; cz /= pts.length;
  pts.forEach(p => { p[0] -= cx; p[2] -= cz; });
  return pts;
}

const L = (name, world, tp, laps, aiCount, aiDiff, tw, env, sky, fog, fogD, ground, req, tips) => ({
  name, world, trackPoints: tp, laps, aiCount, aiDifficulty: aiDiff, trackWidth: tw || 14,
  envType: env, skyColor: sky, fogColor: fog, fogDensity: fogD, groundColor: ground,
  requiredPosition: req, tips
});

export const LEVELS = [
  // World 1: City
  L('新手大道',0,genOval(100,80,12,10),2,3,0.5,15,'city',0x87CEEB,0xc0d8f0,0.003,0x2a5a2a,4,'按住加速按钮前进'),
  L('城市环线',0,genOval(120,90,16,20),2,4,0.55,14,'city',0x87CEEB,0xc0d8f0,0.003,0x2a5a2a,3,'弯道前减速弯道后加速'),
  L('商业街道',0,genTrack(100,0.3),2,4,0.6,13,'city',0x6EB5E0,0xb0c8e0,0.003,0x2a5a2a,3,'学会漂移过弯'),
  L('立交桥',0,genTrack(200,0.5),3,4,0.65,12,'city',0x6EB5E0,0xb0c8e0,0.004,0x2a5a2a,3,'漂移积攒氮气'),
  L('午夜飞车',0,genTrack(300,0.6),3,5,0.7,12,'city_night',0x0a0a2e,0x0a0a1e,0.005,0x1a2a1a,3,'夜间注意弯道'),
  // World 2: Highway
  L('高速入口',1,genOval(150,60,14,15),2,4,0.65,16,'highway',0x87CEEB,0xd0e0f0,0.002,0x3a6a3a,3,'高速赛道更宽速度更快'),
  L('环城快速',1,genTrack(400,0.4),2,4,0.7,15,'highway',0x87CEEB,0xd0e0f0,0.002,0x3a6a3a,3,'直道用氮气加速'),
  L('隧道穿越',1,genTrack(500,0.5),3,5,0.72,14,'highway',0x7AB5D0,0xc0d0e0,0.003,0x3a6a3a,3,'提前漂移保持高速'),
  L('交叉路口',1,genTrack(600,0.6),3,5,0.75,13,'highway',0xF0A050,0xe0c0a0,0.003,0x4a6a3a,3,'黄昏竞速'),
  L('极速狂飙',1,genTrack(700,0.7),3,5,0.78,12,'highway_night',0x0a0a2e,0x101030,0.004,0x1a3a1a,3,'夜间高速精准操控'),
  // World 3: Mountain
  L('山间小路',2,genTrack(800,0.5),2,4,0.7,11,'mountain',0x87CEEB,0xc0d0c0,0.004,0x4a7a3a,3,'山路狭窄注意护栏'),
  L('盘山公路',2,genTrack(900,0.6),3,4,0.73,11,'mountain',0x87CEEB,0xb0d0b0,0.004,0x4a7a3a,3,'上坡减速下坡控制'),
  L('悬崖边缘',2,genTrack(1000,0.7),3,5,0.76,10,'mountain',0x6AB0D0,0xa0c0b0,0.005,0x5a7a4a,3,'窄弯精准漂移'),
  L('云端赛道',2,genTrack(1100,0.8),3,5,0.8,10,'mountain_cloud',0xC0D0E0,0xd0d8e0,0.006,0x5a7a4a,2,'云雾中凭记忆过弯'),
  L('雪山极限',2,genTrack(1200,0.85),3,5,0.82,10,'mountain_snow',0xD0D8E0,0xe0e4e8,0.005,0xd0d8e0,2,'雪地更滑漂移更容易'),
  // World 4: Beach
  L('沙滩漫步',3,genOval(130,100,16,25),2,4,0.75,13,'beach',0x60C0E0,0xa0d0e0,0.003,0xd4b896,3,'海滨风光但别忘了比赛'),
  L('椰林大道',3,genTrack(1300,0.5),3,5,0.78,12,'beach',0x60C0E0,0xa0d0e0,0.003,0xd4b896,3,'直道超车好时机'),
  L('环岛赛道',3,genTrack(1400,0.65),3,5,0.8,12,'beach_sunset',0xF08040,0xe0a060,0.003,0xc4a886,2,'日落竞速'),
  L('港口弯道',3,genTrack(1500,0.75),3,5,0.83,11,'beach',0x50B0D0,0x90c0d0,0.004,0xb4a076,2,'急弯连续做好准备'),
  L('海上飞驰',3,genTrack(1600,0.85),3,5,0.85,11,'beach_night',0x0a1020,0x0a1830,0.005,0x1a2a3a,2,'月光海滨赛道'),
  // World 5: Space
  L('空间站入口',4,genTrack(1700,0.6),3,5,0.8,12,'space',0x050510,0x0a0a20,0.004,0x202030,3,'感受零重力漂移'),
  L('星际通道',4,genTrack(1800,0.7),3,5,0.83,11,'space',0x050510,0x0a0a20,0.004,0x202030,2,'星光中高速竞赛'),
  L('引力弯道',4,genTrack(1900,0.8),3,5,0.85,11,'space',0x050510,0x0a0a20,0.005,0x202030,2,'利用引力漂移'),
  L('黑洞边缘',4,genTrack(2000,0.9),3,5,0.88,10,'space_dark',0x020208,0x050510,0.006,0x151520,2,'空间扭曲中竞速'),
  L('虫洞穿越',4,genTrack(2100,1.0),3,5,0.9,10,'space_warp',0x100020,0x0a0018,0.005,0x1a0a2a,2,'速度的极限'),
  // World 6: Neon
  L('霓虹街头',5,genTrack(2200,0.7),3,5,0.85,12,'neon',0x0a001a,0x100020,0.004,0x0a0a15,3,'霓虹灯下竞速'),
  L('电子迷宫',5,genTrack(2300,0.8),3,5,0.87,11,'neon',0x0a001a,0x100020,0.004,0x0a0a15,2,'复杂电子迷宫'),
  L('光速公路',5,genTrack(2400,0.9),3,5,0.9,11,'neon',0x08001a,0x0a0018,0.005,0x080812,2,'接近光速'),
  L('数据风暴',5,genTrack(2500,1.0),3,5,0.92,10,'neon_storm',0x08001a,0x0a0018,0.005,0x080812,2,'极限挑战'),
  L('终极对决',5,genTrack(2600,1.1),5,5,0.95,10,'neon_final',0x050010,0x080015,0.005,0x060610,1,'只有冠军能通关'),
];
