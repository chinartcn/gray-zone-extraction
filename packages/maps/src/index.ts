import { getLootArchetype } from '@gray-zone/loot'

/** 世界观主地名与势力（map.txt） */
export const WORLD_LORE = {
  region: '临渊封锁带',
  city: '雾港市',
  disaster: {
    name: '灰潮',
    en: 'Ashtide',
    description: '周期回涌的污染/静默脉冲，到点没撤就被吞',
  },
  organizations: [
    { name: '灰岸生物', en: 'Ashcoast Bio', role: '灾变前医疗与生物科技集团' },
    { name: '深潮能源', en: 'Deep Tide Energy', role: '灰岸生物旗下能源板块' },
    { name: '北岸重工', en: 'Northshore Heavy', role: '军工重工背景集团' },
  ],
  playerSquad: { name: '微光回收队', en: 'Glimmer Recovery' },
  fixedRares: [
    { name: '密钥房卡（旧权限密钥）', itemId: 'key_old_auth' },
    { name: '隔离保险箱（灰岸核心舱）', itemId: 'core_ashcoast' },
  ],
} as const

/** 可复用美术主题令牌（纯数据；three 场景、HUD 主题与地图预览共用） */
export interface MapArtTheme {
  fogColorHex: number
  fogDensity: number
  skyTurbidity: number
  skyRayleigh: number
  sunAzimuthDeg: number
  sunPolarDeg: number
  sunColorHex: number
  sunIntensity: number
  hemiSkyHex: number
  hemiGroundHex: number
  hemiIntensity: number
  envIntensity: number
  exposure: number
  accentCss: string
  minimapBg: string
  /** 模型材质线性色令牌（供客户端 assets/models.ts 分类读取，禁止硬编码正则写死颜色） */
  materialEnvIntensity: number
  materialDarkLinear: readonly [number, number, number]
  materialPolymerLinear: readonly [number, number, number]
  materialSteelLinear: readonly [number, number, number]
  materialDoorplateLinear: readonly [number, number, number]
  materialLensLinear: readonly [number, number, number]
  /** 材质分类正则令牌：替代客户端硬编码材质名匹配 */
  materialMatchers: {
    doorplate: string
    steelcase: string
    lens: string
    darkKeep: string
    polymer: string
    steel: string
  }
}

export interface MapZoneRect {
  name: string
  x: number // 中心 X（米，向东为正）
  z: number // 中心 Z（米，向南为正）
  w: number
  d: number
  color: string
}

export interface MapMeta {
  id: string
  name: string
  order: number
  subtitle: string
  region: string
  faction: string
  background: string
  zones: readonly string[]
  positioning: string
  playNotes: string[]
  specialContainerIds: readonly string[]
  /** 第一个地图立即可玩，其余展示世界观与设定并标记封锁待开放 */
  playable: boolean
  difficulty: '入门' | '进阶' | '高危' | '硬核'
  botCountHint: number
  zoneRects: readonly MapZoneRect[]
  art: MapArtTheme
}

const makeArt = (partial: Partial<MapArtTheme> & Pick<MapArtTheme, 'fogColorHex' | 'accentCss'>): MapArtTheme => ({
  fogDensity: 0.004,
  skyTurbidity: 7.5,
  skyRayleigh: 2.2,
  sunAzimuthDeg: 128,
  sunPolarDeg: 62,
  sunColorHex: 0xfff0d0,
  sunIntensity: 2.6,
  hemiSkyHex: 0xd9e6f2,
  hemiGroundHex: 0x575344,
  hemiIntensity: 1.4,
  envIntensity: 0.45,
  exposure: 1.08,
  minimapBg: '#18221a',
  materialEnvIntensity: 1.2,
  materialDarkLinear: [0.022, 0.024, 0.026],
  materialPolymerLinear: [0.032, 0.033, 0.031],
  materialSteelLinear: [0.05, 0.052, 0.056],
  materialDoorplateLinear: [0.085, 0.09, 0.095],
  materialLensLinear: [0.2, 0.65, 0.56],
  materialMatchers: {
    doorplate: 'doorplate',
    steelcase: 'steelcase',
    lens: 'lens',
    darkKeep: 'rubber|tire|bumper|glass|black',
    polymer: 'poly|grip|stock|plastic',
    steel: 'steel|rail|anodized|barrel|metal',
  },
  ...partial,
})

/** 第一张地图「旧港区」三区矩形：供 3D 地图生成、小地图/全图与藏身处示意图共用 */
export const OLD_PORT_ZONES: readonly MapZoneRect[] = [
  { name: '集装箱区', x: -83, z: 28, w: 126, d: 230, color: '#3c6b70' },
  { name: '旧仓库区', x: 66, z: -48, w: 160, d: 86, color: '#5d6244' },
  { name: '旧港区总部', x: 66, z: 74, w: 160, d: 140, color: '#6d523d' },
]

export const MAP_LIST: readonly MapMeta[] = [
  {
    id: 'old_port',
    name: '旧港区',
    order: 1,
    subtitle: '雾港曾经最繁忙的港口',
    region: WORLD_LORE.region,
    faction: '旧港驻守散兵 / 灰潮残兵',
    background: '雾港曾经最繁忙的港口。灰潮后航道封闭、吊机锈死，只剩少量驻守士兵在集装箱堆里游荡。',
    zones: ['集装箱区', '旧仓库区', '旧港区总部'],
    positioning: '入门图，动线直、撤离近；基础枪械、药品、低阶房卡，适合练搜刮和第一枪。',
    playNotes: [
      '北临雾港海湾码头岸线（可乘快艇撤离），西翼集装箱街区、北翼仓库群、南翼旧港区总部；主干道穿门延伸出封锁围墙外，尽头设封锁空气墙。',
      '集装箱区：海运集装箱（大容量慢搜）、吊机控制箱、海关锁柜与龙门吊吊臂掩体。',
      '旧仓库区：武器箱、木制板条箱、登山包与海关档案室红卡房。',
      '旧港区总部：抽屉柜/电脑机箱办公室、港务密钥调度室，以及需「旧权限密钥」开启的隔离舱——内藏隔离保险箱（灰岸核心舱）。',
    ],
    specialContainerIds: ['sea_container_loot', 'customs_lockbox', 'crane_control_box'],
    playable: true,
    difficulty: '入门',
    botCountHint: 20,
    zoneRects: OLD_PORT_ZONES,
    art: makeArt({
      fogColorHex: 0x868f80,
      fogDensity: 0.0038,
      accentCss: '#e3b85c',
      sunAzimuthDeg: 128,
      sunPolarDeg: 62,
      hemiIntensity: 1.45,
      sunIntensity: 2.7,
    }),
  },
  {
    id: 'fogport_station',
    name: '雾港站',
    order: 2,
    subtitle: '整体封锁的市车站，只能从地下管网摸入',
    region: WORLD_LORE.region,
    faction: '封锁站残兵',
    background: '雾港市车站，灰潮后被整体封锁。地面入口封死，只能从地下管网摸进去。',
    zones: ['雾港地下站', '地下管网', '地铁总部', '火车轨道', '装卸区', '火车总部'],
    positioning: '地下近战图，声纹和脚步压力拉满；撤离口窄，装卸区和火车总部偏补给/高价值点。',
    playNotes: ['脚步与长搜声纹在地下空间被放大，快搜容器与窄撤离口博弈激烈。', '行李寄存柜/地铁储物柜快搜，信号控制柜/售票机出电子件与票务钥匙。'],
    specialContainerIds: ['luggage_locker', 'metro_locker', 'signal_cabinet', 'ticket_machine'],
    playable: false,
    difficulty: '进阶',
    botCountHint: 24,
    zoneRects: [
      { name: '雾港地下站', x: 0, z: 0, w: 110, d: 50, color: '#355868' },
      { name: '装卸区', x: -62, z: -40, w: 50, d: 40, color: '#58634a' },
      { name: '火车总部', x: 62, z: -38, w: 50, d: 42, color: '#6a5240' },
    ],
    art: makeArt({
      fogColorHex: 0x2b3d45, fogDensity: 0.011, sunIntensity: 1.6, hemiIntensity: 1.1, accentCss: '#6fd3e6',
      materialDarkLinear: [0.018, 0.025, 0.03], materialSteelLinear: [0.04, 0.055, 0.065],
    }),
  },
  {
    id: 'tidal_npp',
    name: '潮岸核电站',
    order: 3,
    subtitle: '封锁带最危险的临海能源核心',
    region: WORLD_LORE.region,
    faction: '深潮能源驻守人机',
    background: '临海而建的核电站，灰潮后成了整片封锁带最危险的能源核心。',
    zones: ['石棺', '核心反应堆', '汽轮机室', '仿星器实验室', '压水堆', '科学院', '备用电站', '控制室'],
    positioning: '高风险高回报核心图；固定保险箱、高阶房卡、科技/能源物资，辐射、断电、冷却异常和人机重兵都往这堆。',
    playNotes: ['铅屏蔽箱与核料罐慢搜且声纹大，需重兵掩护开启。', '反应堆检修箱与配电柜出产控制室权限与保险箱钥匙。'],
    specialContainerIds: ['lead_shield_box', 'nuclear_canister', 'reactor_service_box', 'power_dist_cabinet'],
    playable: false,
    difficulty: '高危',
    botCountHint: 32,
    zoneRects: [
      { name: '石棺 / 核心反应堆', x: 0, z: -36, w: 80, d: 70, color: '#4f6646' },
      { name: '仿星器实验室', x: -62, z: 28, w: 46, d: 52, color: '#38686a' },
      { name: '控制室', x: 62, z: 28, w: 46, d: 52, color: '#6c5c34' },
    ],
    art: makeArt({ fogColorHex: 0x5b7055, fogDensity: 0.0068, skyTurbidity: 10, sunColorHex: 0xd8f0c0, accentCss: '#9ef06c' }),
  },
  {
    id: 'ashcoast_bio',
    name: '灰岸生物',
    order: 4,
    subtitle: '医疗与生物科技中枢，灰潮真相埋点',
    region: WORLD_LORE.region,
    faction: '灰岸安保残部',
    background: '灰岸生物集团总部，灾变前的医疗与生物科技中枢，也是灰潮真相的埋点。',
    zones: ['灰岸生物大楼', '安保部', '白塔生物所', '雾港市老城区'],
    positioning: '医疗/生物样本、权限卡和剧情核心；楼内近战 + 老城区巷战切换，房卡和保险箱藏在安保/白塔一带。',
    playNotes: ['低温样本柜需旧权限密钥开启，出产血清样本与低温菌株培养组。', '服务器机柜专出企业级硬盘、显卡与数据权限卡。'],
    specialContainerIds: ['cryo_sample_cabinet', 'cooler_box', 'server_rack'],
    playable: false,
    difficulty: '进阶',
    botCountHint: 26,
    zoneRects: [
      { name: '灰岸生物大楼', x: -30, z: -22, w: 64, d: 60, color: '#426a6c' },
      { name: '白塔生物所', x: 46, z: -34, w: 50, d: 48, color: '#5c7280' },
      { name: '老城区', x: 34, z: 48, w: 80, d: 40, color: '#685645' },
    ],
    art: makeArt({
      fogColorHex: 0x7c8e96, fogDensity: 0.0045, sunColorHex: 0xe4f4ff, accentCss: '#7ee8d8',
      materialPolymerLinear: [0.032, 0.04, 0.038], materialLensLinear: [0.15, 0.72, 0.66],
    }),
  },
  {
    id: 'northshore',
    name: '北岸区',
    order: 5,
    subtitle: '北岸重工与深潮能源的雪山工业场',
    region: WORLD_LORE.region,
    faction: '北岸重工重装守卫',
    background: '北岸重工与深潮能源的地盘，工业、电力与雪山连成一片，是封锁带北缘的硬核大场。',
    zones: ['工业区', '北岸重工总部', '深潮能源发电厂', '雪山'],
    positioning: '大图/24 人主图，长距离转移、重装物资、分散保险箱；风雪/低温环境压力，适合拖时间撤离。',
    playNotes: ['重型工具柜与机床箱出工业零件和枪械改装件。', '冻僵登山包与遇难者遗物是雪山上低成本快搜点。'],
    specialContainerIds: ['heavy_tool_cabinet', 'machine_tool_box', 'frozen_hiking_pack', 'victim_belongings'],
    playable: false,
    difficulty: '硬核',
    botCountHint: 24,
    zoneRects: [
      { name: '工业区', x: -42, z: 30, w: 90, d: 70, color: '#4c5860' },
      { name: '北岸重工总部', x: 52, z: 34, w: 62, d: 54, color: '#5d4e48' },
      { name: '雪山', x: 0, z: -56, w: 170, d: 54, color: '#7d939e' },
    ],
    art: makeArt({ fogColorHex: 0xb8c8d4, fogDensity: 0.009, sunColorHex: 0xeef6ff, skyTurbidity: 4, accentCss: '#b8e6ff' }),
  },
  {
    id: 'standoff_port',
    name: '对峙港',
    order: 6,
    subtitle: '莫纳连队割据的港口与油田军阀营地',
    region: WORLD_LORE.region,
    faction: '莫纳连队（第三方武装）',
    background: '灰潮之后被第三方武装「莫纳连队」接管的港口与油田区。这里不听雾港市旧命令，也不认灰岸生物，只认枪、油和过路费；重兵把守，但物资和撤离路线也最野。',
    zones: ['莫纳连队总部', '军营', '仓库', '食堂', '制油厂', '油井', '港口'],
    positioning: '第三方武装 AI 比旧港散兵成建制，能驻守、巡逻、甚至和灰潮残兵互殴；进去搜刮像闯军阀营地。',
    playNotes: [
      '军营、仓库、总部：制式枪械、弹药、护甲、军用物资，AI 巡逻最密，硬骨头。',
      '食堂：食品、医疗、低价值生活物资，混着情报/钥匙类小物件。',
      '制油厂、油井：燃料、工业化工品、爆炸物，环境危险，容易起火/泄漏。',
      '港口：海上撤离点、走私船、重货集装箱，适合高风险快速撤，也适合被人堵船。',
    ],
    specialContainerIds: ['mona_armory_crate', 'ammo_locker', 'oil_sample_can', 'smuggler_stash'],
    playable: false,
    difficulty: '高危',
    botCountHint: 30,
    zoneRects: [
      { name: '军营 / 总部', x: -46, z: -26, w: 80, d: 72, color: '#5b5e3c' },
      { name: '制油厂 / 油井', x: 50, z: -30, w: 78, d: 68, color: '#6e4f34' },
      { name: '港口码头', x: 0, z: 60, w: 170, d: 42, color: '#365e6e' },
    ],
    art: makeArt({ fogColorHex: 0xa28b6b, fogDensity: 0.0048, sunColorHex: 0xffd9a0, skyTurbidity: 11, accentCss: '#f2a24c' }),
  },
]

export const MAP_CATALOG: Readonly<Record<string, MapMeta>> = Object.fromEntries(MAP_LIST.map((m) => [m.id, m]))

export function getMapMeta(id: string): MapMeta {
  const m = MAP_CATALOG[id]
  if (!m) throw new Error(`未知地图 id: ${id}`)
  return m
}

export interface AshtideStatus {
  phase: 'calm' | 'pulse' | 'final'
  label: string
  /** 0..1 强度，用于场景雾密度/HUD 脉冲提示 */
  intensity: number
  remainingSec: number
  nextPulseInSec: number
}

/** 灰潮（Ashtide）周期回涌：纯函数、按 elapsedSec 确定性计算；到点未撤由 raid 核心判 MIA 被灰潮吞没 */
export const ASHTIDE_PULSE_PERIOD_SEC = 150
export const ASHTIDE_PULSE_DURATION_SEC = 22

export function getAshtideStatus(elapsedSec: number, durationSec: number): AshtideStatus {
  const remainingSec = Math.max(0, durationSec - elapsedSec)
  if (remainingSec <= 180) {
    return {
      phase: 'final',
      label: `灰潮全面回涌 · ${Math.ceil(remainingSec)}s 后吞没`,
      intensity: 0.65 + 0.35 * (1 - remainingSec / 180),
      remainingSec,
      nextPulseInSec: 0,
    }
  }
  const cycle = elapsedSec % ASHTIDE_PULSE_PERIOD_SEC
  if (cycle < ASHTIDE_PULSE_DURATION_SEC) {
    const p = Math.sin((cycle / ASHTIDE_PULSE_DURATION_SEC) * Math.PI)
    return {
      phase: 'pulse',
      label: '灰潮静默脉冲 · 能见度下降',
      intensity: p,
      remainingSec,
      nextPulseInSec: ASHTIDE_PULSE_DURATION_SEC - cycle,
    }
  }
  return {
    phase: 'calm',
    label: '灰潮间歇期',
    intensity: 0,
    remainingSec,
    nextPulseInSec: ASHTIDE_PULSE_PERIOD_SEC - cycle,
  }
}

/** 校验地图特色容器引用合法性（供单测与工具链调用） */
export function validateMapCatalogContainers(): string[] {
  const errors: string[] = []
  for (const m of MAP_LIST) {
    for (const cid of m.specialContainerIds) {
      try {
        getLootArchetype(cid)
      } catch {
        errors.push(`${m.name} 引用了未知特色容器 ${cid}`)
      }
    }
  }
  return errors
}
