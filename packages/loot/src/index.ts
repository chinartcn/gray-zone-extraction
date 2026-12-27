import { type ItemId, type LootRoll, type Seed } from '@gray-zone/contracts'
import { autoAdd, createLoadout, type GridContainer, type Loadout, makeGrid, type NewItemSpec } from '@gray-zone/inventory'
import { ammoForCalibre, getItemDef } from '@gray-zone/items'
import { prngAlea } from 'ts-seedrandom'

export interface LootPoolEntry {
  itemId: ItemId
  weight: number
  /** 数量区间（仅对堆叠物品有意义；武器/装备数量受 stackMax=1 自动夹取） */
  min?: number
  max?: number
}

export interface LootTableDef {
  id: string
  /** 抽卡次数区间 [min, max] */
  rolls: [number, number]
  /** 必出条目（优先进入网格，不被后续随机杂物挤占） */
  guaranteed?: { itemId: ItemId; count: number }[]
  /** 保底抽卡池（保底稀有点专属，不随人数/随机稀释） */
  floorPool?: LootPoolEntry[]
  /** 保底池抽卡次数 */
  floorRolls?: number
  pool: LootPoolEntry[]
}

/** container.txt 容器分组标签 */
export type ContainerGroupLabel =
  | '保底/核心稀有点'
  | '科技/实验/情报'
  | '武装/军用'
  | '环境日常/基础搜刮'
  | '地图特色'
  | '遗体'

export interface LootSourceArchetype {
  id: string
  name: string
  /** 视觉模型键；'model/none' 时由表现层选择占位外观 */
  modelKey: string
  gridWidth: number
  gridHeight: number
  tableId: string
  /** 稀有战利品容器标签（用于 UI 高亮） */
  tier: 'common' | 'military' | 'high'
  /** container.txt 分组 */
  group: ContainerGroupLabel
  /** 首次打开所需搜刮耗时（秒）：大保险/海运集装箱为长搜条，小保险/寄存柜为快搜 */
  searchSec: number
  /** 搜刮声纹传播半径（米）：越大越会把附近 AI 吸引过来 */
  noiseRadius: number
  /** 允许开始搜刮的中心距离上限（米），大型海运集装箱更大 */
  interactRange: number
  /** GLB 视觉尺寸 [宽X, 高Y, 深Z]（米），用于摆放防重叠与提示点高度 */
  sizeMeters: [number, number, number]
  /** 容器自身默认需要的钥匙/房卡（低温样本柜等） */
  lockedByKeyId?: ItemId
  /** 所属地图 id 列表（通用容器为多个或省略表示全图通用） */
  maps?: string[]
  /** 玩法与产出简介（用于容器图鉴 / Tooltip） */
  description: string
}

const COMMON_BARTER: LootPoolEntry[] = [
  { itemId: 'bar_tool', weight: 10 },
  { itemId: 'bar_batt', weight: 7 },
  { itemId: 'bar_filter', weight: 6 },
  { itemId: 'prov_mre', weight: 10 },
  { itemId: 'prov_vodka', weight: 9 },
  { itemId: 'val_chain', weight: 5 },
  { itemId: 'val_gold_watch', weight: 4 },
]

const INDUSTRIAL_POOL: LootPoolEntry[] = [
  { itemId: 'bar_tool', weight: 12 },
  { itemId: 'bar_bearing', weight: 10 },
  { itemId: 'bar_copper', weight: 9 },
  { itemId: 'bar_batt', weight: 7 },
  { itemId: 'bar_filter', weight: 6 },
  { itemId: 'bar_fuel', weight: 5 },
]

const TECH_POOL: LootPoolEntry[] = [
  { itemId: 'tech_hdd', weight: 12 },
  { itemId: 'tech_board', weight: 10 },
  { itemId: 'bar_batt', weight: 8 },
  { itemId: 'val_usb', weight: 9 },
  { itemId: 'val_gpu', weight: 3 },
  { itemId: 'tech_radio', weight: 4 },
]

const BIO_POOL: LootPoolEntry[] = [
  { itemId: 'bio_vial', weight: 10 },
  { itemId: 'bio_culture', weight: 4 },
  { itemId: 'med_ifak', weight: 12 },
  { itemId: 'med_salewa', weight: 7 },
  { itemId: 'med_bandage', weight: 14, min: 1, max: 2 },
  { itemId: 'bar_filter', weight: 7 },
]

const KEY_CARD_POOL: LootPoolEntry[] = [
  { itemId: 'key_customs', weight: 6 },
  { itemId: 'key_harbor', weight: 7 },
  { itemId: 'key_old_auth', weight: 3 },
]

const SAFE_FLOOR_POOL: LootPoolEntry[] = [
  { itemId: 'val_gold_watch', weight: 22 },
  { itemId: 'val_chain', weight: 20 },
  { itemId: 'val_usb', weight: 14 },
  { itemId: 'val_intel', weight: 10 },
  { itemId: 'val_statue', weight: 8 },
  { itemId: 'val_gpu', weight: 5 },
  { itemId: 'val_bitcoin', weight: 4 },
  { itemId: 'key_old_auth', weight: 2 },
  { itemId: 'core_ashcoast', weight: 1 },
]

const TABLE_DEFS: LootTableDef[] = [
  {
    id: 'table_wood',
    rolls: [2, 4],
    pool: [
      ...COMMON_BARTER,
      { itemId: 'ammo_9_fmj', weight: 12, min: 20, max: 40 },
      { itemId: 'ammo_545_ps', weight: 10, min: 20, max: 40 },
      { itemId: 'med_bandage', weight: 10, min: 1, max: 2 },
      { itemId: 'med_ifak', weight: 5 },
      { itemId: 'med_pain', weight: 4, min: 1, max: 2 },
      { itemId: 'armor_paca', weight: 2 },
      { itemId: 'helmet_ssh68', weight: 2 },
      { itemId: 'wpn_g17', weight: 2 },
      { itemId: 'val_usb', weight: 3 },
      { itemId: 'val_gpu', weight: 1 },
    ],
  },
  {
    id: 'table_duffel',
    rolls: [3, 5],
    pool: [
      ...COMMON_BARTER,
      { itemId: 'med_ifak', weight: 8 },
      { itemId: 'med_salewa', weight: 4 },
      { itemId: 'med_pain', weight: 6, min: 1, max: 2 },
      { itemId: 'ammo_9_ap', weight: 7, min: 20, max: 45 },
      { itemId: 'ammo_556_fmj', weight: 8, min: 20, max: 50 },
      { itemId: 'val_chain', weight: 6 },
      { itemId: 'val_gold_watch', weight: 5 },
      { itemId: 'pack_sling', weight: 4 },
      { itemId: 'pack_assault', weight: 2 },
      { itemId: 'key_customs', weight: 2 },
      { itemId: 'val_intel', weight: 2 },
      { itemId: 'val_gpu', weight: 1 },
      { itemId: 'val_bitcoin', weight: 1 },
    ],
  },
  {
    id: 'table_military',
    rolls: [3, 5],
    guaranteed: [{ itemId: 'ammo_556_fmj', count: 30 }],
    pool: [
      { itemId: 'ammo_545_ps', weight: 12, min: 30, max: 60 },
      { itemId: 'ammo_545_bp', weight: 7, min: 20, max: 45 },
      { itemId: 'ammo_556_fmj', weight: 12, min: 30, max: 60 },
      { itemId: 'ammo_556_a1', weight: 6, min: 20, max: 40 },
      { itemId: 'ammo_762_lps', weight: 8, min: 15, max: 30 },
      { itemId: 'ammo_762_snb', weight: 4, min: 10, max: 20 },
      { itemId: 'wpn_ak74', weight: 5 },
      { itemId: 'wpn_m4a1', weight: 3 },
      { itemId: 'wpn_mosin', weight: 3 },
      { itemId: 'armor_6b23', weight: 3 },
      { itemId: 'helmet_ssh68', weight: 4 },
      { itemId: 'helmet_fast', weight: 2 },
      { itemId: 'bar_batt', weight: 6 },
      { itemId: 'med_ifak', weight: 8 },
      { itemId: 'key_customs', weight: 1 },
      { itemId: 'val_intel', weight: 2 },
      { itemId: 'val_bitcoin', weight: 1 },
    ],
  },
  {
    id: 'table_weapon',
    rolls: [1, 2],
    pool: [
      { itemId: 'wpn_ak74', weight: 22 },
      { itemId: 'wpn_m4a1', weight: 14 },
      { itemId: 'wpn_mp5', weight: 20 },
      { itemId: 'wpn_mosin', weight: 16 },
      { itemId: 'wpn_g17', weight: 16 },
      { itemId: 'ammo_556_a1', weight: 10, min: 30, max: 60 },
      { itemId: 'ammo_545_bp', weight: 10, min: 30, max: 60 },
    ],
  },
  {
    id: 'table_med',
    rolls: [2, 4],
    pool: [
      { itemId: 'med_bandage', weight: 18, min: 1, max: 3 },
      { itemId: 'med_ifak', weight: 16, min: 1, max: 2 },
      { itemId: 'med_salewa', weight: 10 },
      { itemId: 'med_pain', weight: 12, min: 1, max: 2 },
      { itemId: 'med_cms', weight: 4 },
      { itemId: 'bar_filter', weight: 5 },
      { itemId: 'bio_vial', weight: 2 },
      { itemId: 'val_bitcoin', weight: 1 },
    ],
  },
  {
    id: 'table_safe',
    rolls: [2, 4],
    pool: [
      { itemId: 'val_gold_watch', weight: 16 },
      { itemId: 'val_chain', weight: 18 },
      { itemId: 'val_usb', weight: 14 },
      { itemId: 'val_intel', weight: 8 },
      { itemId: 'val_statue', weight: 5 },
      { itemId: 'val_gpu', weight: 5 },
      { itemId: 'val_bitcoin', weight: 4 },
      { itemId: 'key_customs', weight: 3 },
      { itemId: 'ammo_762_snb', weight: 6, min: 10, max: 20 },
    ],
  },
  {
    id: 'table_red_office',
    rolls: [5, 7],
    guaranteed: [{ itemId: 'val_intel', count: 1 }],
    pool: [
      { itemId: 'val_gpu', weight: 16 },
      { itemId: 'val_bitcoin', weight: 14 },
      { itemId: 'val_statue', weight: 14 },
      { itemId: 'val_gold_watch', weight: 12 },
      { itemId: 'val_intel', weight: 10 },
      { itemId: 'wpn_m4a1', weight: 8 },
      { itemId: 'armor_zhuk', weight: 6 },
      { itemId: 'helmet_fast', weight: 8 },
      { itemId: 'ammo_556_a1', weight: 10, min: 40, max: 60 },
      { itemId: 'ammo_762_snb', weight: 10, min: 20, max: 30 },
    ],
  },
  {
    id: 'table_scav',
    rolls: [2, 4],
    pool: [
      ...COMMON_BARTER.slice(0, 6),
      { itemId: 'med_bandage', weight: 12, min: 1, max: 2 },
      { itemId: 'med_ifak', weight: 7 },
      { itemId: 'med_pain', weight: 5 },
      { itemId: 'ammo_9_fmj', weight: 10, min: 15, max: 35 },
      { itemId: 'ammo_545_ps', weight: 10, min: 15, max: 35 },
      { itemId: 'val_usb', weight: 3 },
      { itemId: 'key_customs', weight: 1 },
    ],
  },
  // ── container.txt 通用容器专属表 ──────────────────────────────────────
  {
    // 大保险：核心稀有点，保底池抽 2 次，高阶房卡/核心舱/贵重物不稀释
    id: 'table_safe_large',
    rolls: [2, 4],
    floorPool: SAFE_FLOOR_POOL,
    floorRolls: 2,
    pool: [
      { itemId: 'val_gold_watch', weight: 14 },
      { itemId: 'val_chain', weight: 14 },
      { itemId: 'val_intel', weight: 12 },
      { itemId: 'val_gpu', weight: 8 },
      { itemId: 'val_statue', weight: 8 },
      { itemId: 'val_bitcoin', weight: 5 },
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: k.weight * 1.6 })),
      { itemId: 'core_ashcoast', weight: 2 },
    ],
  },
  {
    // 小保险：快搜但单次暴率略低于大保险，仍有 1 次保底
    id: 'table_safe_small',
    rolls: [1, 3],
    floorPool: SAFE_FLOOR_POOL,
    floorRolls: 1,
    pool: [
      { itemId: 'val_chain', weight: 22 },
      { itemId: 'val_gold_watch', weight: 20 },
      { itemId: 'val_usb', weight: 16 },
      { itemId: 'prov_vodka', weight: 10 },
      { itemId: 'bar_batt', weight: 8 },
      ...KEY_CARD_POOL,
    ],
  },
  {
    // 隔离保险箱：隔离核心固定稀有点——必出灰岸核心舱 + 高阶门禁卡/情报
    id: 'table_quarantine',
    rolls: [3, 5],
    guaranteed: [{ itemId: 'core_ashcoast', count: 1 }],
    floorPool: [
      { itemId: 'key_old_auth', weight: 10 },
      { itemId: 'key_customs', weight: 8 },
      { itemId: 'val_intel', weight: 10 },
    ],
    floorRolls: 1,
    pool: [
      { itemId: 'val_gpu', weight: 18 },
      { itemId: 'val_bitcoin', weight: 12 },
      { itemId: 'val_intel', weight: 14 },
      { itemId: 'val_statue', weight: 12 },
      { itemId: 'bio_culture', weight: 10 },
      { itemId: 'bio_vial', weight: 12 },
    ],
  },
  {
    // 抽屉柜：办公室/宿舍日常，小概率摸出低阶房卡或钥匙
    id: 'table_drawer',
    rolls: [2, 3],
    pool: [
      { itemId: 'prov_mre', weight: 12 },
      { itemId: 'prov_vodka', weight: 8 },
      { itemId: 'bar_tool', weight: 8 },
      { itemId: 'med_bandage', weight: 12, min: 1, max: 2 },
      { itemId: 'med_pain', weight: 8 },
      { itemId: 'val_chain', weight: 5 },
      { itemId: 'val_gold_watch', weight: 4 },
      { itemId: 'val_usb', weight: 6 },
      { itemId: 'info_manifest', weight: 3 },
      { itemId: 'key_customs', weight: 1.5 },
      { itemId: 'key_harbor', weight: 1.5 },
      { itemId: 'key_old_auth', weight: 0.5 },
    ],
  },
  {
    // 手提箱：偏情报与便携高价值，钥匙卡概率高于普通箱
    id: 'table_suitcase',
    rolls: [3, 4],
    pool: [
      { itemId: 'val_intel', weight: 7 },
      { itemId: 'info_manifest', weight: 12 },
      { itemId: 'val_usb', weight: 12 },
      { itemId: 'val_gold_watch', weight: 12 },
      { itemId: 'val_chain', weight: 12 },
      { itemId: 'smug_goods', weight: 8 },
      { itemId: 'bar_batt', weight: 7 },
      { itemId: 'val_bitcoin', weight: 2 },
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: k.weight * 1.2 })),
    ],
  },
  {
    // 实验服：药品、生物样本、权限卡
    id: 'table_labcoat',
    rolls: [2, 4],
    pool: [
      ...BIO_POOL,
      { itemId: 'med_pain', weight: 10 },
      { itemId: 'med_cms', weight: 3 },
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: k.weight * 0.8 })),
      { itemId: 'val_intel', weight: 3 },
    ],
  },
  {
    // 登山包：野外/撤离点附近遗留，补给+户外背包+弹药
    id: 'table_hiking',
    rolls: [3, 5],
    pool: [
      { itemId: 'prov_mre', weight: 16 },
      { itemId: 'prov_vodka', weight: 10 },
      { itemId: 'med_ifak', weight: 10 },
      { itemId: 'med_bandage', weight: 12, min: 1, max: 2 },
      { itemId: 'med_pain', weight: 8 },
      { itemId: 'bar_tool', weight: 8 },
      { itemId: 'bar_filter', weight: 7 },
      { itemId: 'pack_sling', weight: 5 },
      { itemId: 'pack_assault', weight: 2.5 },
      { itemId: 'ammo_556_fmj', weight: 10, min: 20, max: 40 },
      { itemId: 'ammo_545_ps', weight: 10, min: 20, max: 40 },
    ],
  },
  {
    // 电脑机箱：电子件/硬盘/显卡/数据
    id: 'table_pc',
    rolls: [2, 4],
    pool: [
      ...TECH_POOL,
      { itemId: 'bar_copper', weight: 7 },
      { itemId: 'val_intel', weight: 3 },
      { itemId: 'key_old_auth', weight: 1 },
    ],
  },
  {
    // 收银台：零钱贵重金属小件与票据钥匙
    id: 'table_cash',
    rolls: [2, 4],
    pool: [
      { itemId: 'val_chain', weight: 20 },
      { itemId: 'val_gold_watch', weight: 16 },
      { itemId: 'prov_mre', weight: 14 },
      { itemId: 'prov_vodka', weight: 12 },
      { itemId: 'info_manifest', weight: 6 },
      { itemId: 'val_usb', weight: 8 },
      ...KEY_CARD_POOL,
    ],
  },
  {
    // 木制板条箱：量大管饱暴率低，基础工具食物弹药
    id: 'table_plank',
    rolls: [2, 3],
    pool: [
      { itemId: 'bar_tool', weight: 14 },
      { itemId: 'bar_bearing', weight: 10 },
      { itemId: 'bar_copper', weight: 8 },
      { itemId: 'prov_mre', weight: 14 },
      { itemId: 'prov_vodka', weight: 10 },
      { itemId: 'bar_filter', weight: 8 },
      { itemId: 'ammo_9_fmj', weight: 12, min: 15, max: 30 },
      { itemId: 'ammo_545_ps', weight: 10, min: 15, max: 30 },
      { itemId: 'med_bandage', weight: 10 },
    ],
  },
  // ── 旧港区特色容器表 ─────────────────────────────────────────────────
  {
    // 海运集装箱：大容量慢搜，工业料、走私货、成箱杂物（roll 多但单件偏工业料）
    id: 'table_sea_container',
    rolls: [6, 9],
    pool: [
      ...INDUSTRIAL_POOL.map((p) => ({ ...p, weight: p.weight * 1.5 })),
      { itemId: 'prov_mre', weight: 10 },
      { itemId: 'smug_goods', weight: 9 },
      { itemId: 'info_manifest', weight: 6 },
      { itemId: 'val_gold_watch', weight: 3 },
      { itemId: 'val_intel', weight: 2 },
      { itemId: 'wpn_mp5', weight: 1.5 },
      { itemId: 'key_harbor', weight: 1 },
    ],
  },
  {
    // 海关锁柜：房卡、港务密钥、工具零件（中价值，房卡出货主力）
    id: 'table_customs_lock',
    rolls: [2, 4],
    pool: [
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: k.weight * 1.8 })),
      ...INDUSTRIAL_POOL,
      { itemId: 'val_gold_watch', weight: 8 },
      { itemId: 'val_chain', weight: 8 },
      { itemId: 'info_manifest', weight: 8 },
      { itemId: 'val_intel', weight: 4 },
    ],
  },
  {
    // 吊机控制箱：电子零件、工具、港务/门禁密钥
    id: 'table_crane_box',
    rolls: [3, 4],
    pool: [
      ...TECH_POOL,
      { itemId: 'bar_tool', weight: 12 },
      { itemId: 'bar_bearing', weight: 10 },
      { itemId: 'bar_copper', weight: 10 },
      { itemId: 'key_harbor', weight: 8 },
      { itemId: 'key_customs', weight: 4 },
      { itemId: 'key_old_auth', weight: 2 },
      { itemId: 'info_manifest', weight: 5 },
    ],
  },
  // ── 其余地图特色容器表（数据目录先行，跨地图复用） ─────────────────────
  {
    id: 'table_locker_fast',
    rolls: [1, 3],
    pool: [
      ...COMMON_BARTER,
      { itemId: 'prov_mre', weight: 12 },
      { itemId: 'med_bandage', weight: 12 },
      { itemId: 'med_pain', weight: 8 },
      { itemId: 'val_usb', weight: 5 },
      { itemId: 'val_chain', weight: 5 },
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: 0.6 })),
    ],
  },
  {
    id: 'table_station_tech',
    rolls: [2, 4],
    pool: [
      ...TECH_POOL,
      { itemId: 'info_manifest', weight: 8 },
      { itemId: 'bar_bearing', weight: 8 },
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: k.weight * 1.2 })),
    ],
  },
  {
    id: 'table_npp_rare',
    rolls: [3, 5],
    floorPool: [
      { itemId: 'tech_radio', weight: 12 },
      { itemId: 'tech_board', weight: 14 },
      { itemId: 'bar_fuel', weight: 8 },
      { itemId: 'key_old_auth', weight: 5 },
    ],
    floorRolls: 1,
    pool: [
      { itemId: 'tech_board', weight: 16 },
      { itemId: 'tech_radio', weight: 10 },
      { itemId: 'tech_hdd', weight: 10 },
      { itemId: 'bar_batt', weight: 12 },
      { itemId: 'bar_fuel', weight: 8 },
      { itemId: 'val_gpu', weight: 6 },
      { itemId: 'key_customs', weight: 4 },
    ],
  },
  {
    id: 'table_npp_maint',
    rolls: [2, 4],
    pool: [
      ...INDUSTRIAL_POOL,
      ...TECH_POOL.slice(0, 3),
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: k.weight * 1.3 })),
      { itemId: 'key_old_auth', weight: 2 },
    ],
  },
  {
    id: 'table_bio_cold',
    rolls: [3, 5],
    floorPool: BIO_POOL,
    floorRolls: 1,
    pool: [
      ...BIO_POOL.map((p) => ({ ...p, weight: p.weight * 1.4 })),
      { itemId: 'val_intel', weight: 4 },
      { itemId: 'key_old_auth', weight: 2 },
    ],
  },
  {
    id: 'table_server',
    rolls: [3, 5],
    pool: [
      ...TECH_POOL.map((p) => ({ ...p, weight: p.weight * 1.5 })),
      { itemId: 'info_manifest', weight: 10 },
      { itemId: 'val_intel', weight: 8 },
      { itemId: 'key_old_auth', weight: 3 },
    ],
  },
  {
    id: 'table_industrial_heavy',
    rolls: [3, 5],
    pool: [
      ...INDUSTRIAL_POOL.map((p) => ({ ...p, weight: p.weight * 1.6 })),
      { itemId: 'wpn_ak74', weight: 2 },
      { itemId: 'wpn_mosin', weight: 2 },
      { itemId: 'bar_fuel', weight: 6 },
    ],
  },
  {
    id: 'table_winter_cache',
    rolls: [2, 4],
    pool: [
      { itemId: 'prov_mre', weight: 14 },
      { itemId: 'prov_vodka', weight: 14 },
      { itemId: 'med_ifak', weight: 10 },
      { itemId: 'med_pain', weight: 10 },
      { itemId: 'armor_6b23', weight: 4 },
      { itemId: 'val_gold_watch', weight: 6 },
      { itemId: 'val_intel', weight: 3 },
      ...KEY_CARD_POOL.map((k) => ({ ...k, weight: 0.8 })),
    ],
  },
  {
    id: 'table_mona_mil',
    rolls: [4, 6],
    guaranteed: [{ itemId: 'ammo_545_bp', count: 30 }],
    pool: [
      { itemId: 'wpn_ak74', weight: 14 },
      { itemId: 'wpn_m4a1', weight: 8 },
      { itemId: 'wpn_mp5', weight: 10 },
      { itemId: 'wpn_mosin', weight: 5 },
      { itemId: 'armor_6b23', weight: 8 },
      { itemId: 'armor_zhuk', weight: 3 },
      { itemId: 'helmet_fast', weight: 6 },
      { itemId: 'ammo_556_a1', weight: 10, min: 30, max: 60 },
      { itemId: 'ammo_545_bp', weight: 12, min: 30, max: 60 },
      { itemId: 'ammo_762_snb', weight: 6, min: 15, max: 25 },
      { itemId: 'med_ifak', weight: 8 },
    ],
  },
  {
    id: 'table_oil_smug',
    rolls: [3, 5],
    pool: [
      { itemId: 'bar_fuel', weight: 18 },
      { itemId: 'smug_goods', weight: 14 },
      { itemId: 'bar_tool', weight: 10 },
      { itemId: 'bar_bearing', weight: 8 },
      { itemId: 'tech_board', weight: 5 },
      { itemId: 'val_intel', weight: 4 },
      { itemId: 'key_harbor', weight: 3 },
    ],
  },
  {
    id: 'table_smuggler',
    rolls: [3, 4],
    floorPool: [
      { itemId: 'val_gold_watch', weight: 14 },
      { itemId: 'val_chain', weight: 14 },
      { itemId: 'smug_goods', weight: 14 },
      ...KEY_CARD_POOL,
    ],
    floorRolls: 1,
    pool: [
      { itemId: 'smug_goods', weight: 22 },
      { itemId: 'bar_fuel', weight: 10 },
      { itemId: 'val_bitcoin', weight: 4 },
      { itemId: 'val_intel', weight: 8 },
      { itemId: 'tech_radio', weight: 8 },
    ],
  },
]
export const LOOT_TABLES: Readonly<Record<string, LootTableDef>> = Object.fromEntries(TABLE_DEFS.map((t) => [t.id, t] as const))

/**
 * 容器原型目录（container.txt 全量落地）：
 * - 通用 11 类：大保险、小保险、抽屉柜、手提箱、实验服、登山包、医疗包、武器箱(crate_weapon)、电脑机箱、收银台、木制板条箱
 * - 固定稀缺点：隔离保险箱（灰岸核心舱，仅隔离舱产出）
 * - 6 张地图特色容器全量登记（旧港区 3 个在首图刷新；其余地图容器数据/模型已可复用）
 * - 兼容既有 ID（crate_military / crate_wood / duffel / safe / medcase / red_safe / corpse_scav）
 */
const ARCHETYPE_DEFS: LootSourceArchetype[] = [
  // ── 通用 11 种 ──────────────────────────────────────────────────────────
  { id: 'safe_large', name: '大保险', modelKey: 'loot/safe_large', gridWidth: 6, gridHeight: 5, tableId: 'table_safe_large', tier: 'high', group: '保底/核心稀有点', searchSec: 8, noiseRadius: 14, interactRange: 3.5, sizeMeters: [0.96, 1.16, 0.76], description: '核心保底稀有点，不随人数稀释；长搜条 8 秒，保底贵重品/房卡双抽。' },
  { id: 'safe_small', name: '小保险', modelKey: 'loot/safe_small', gridWidth: 4, gridHeight: 3, tableId: 'table_safe_small', tier: 'high', group: '保底/核心稀有点', searchSec: 2.2, noiseRadius: 6, interactRange: 3.1, sizeMeters: [0.52, 0.46, 0.46], description: '核心保底稀有点；快搜 2.2 秒，单次概率略低于大保险但有 1 次保底。' },
  { id: 'drawer_cabinet', name: '抽屉柜', modelKey: 'loot/drawer_cabinet', gridWidth: 4, gridHeight: 4, tableId: 'table_drawer', tier: 'common', group: '环境日常/基础搜刮', searchSec: 3.0, noiseRadius: 6, interactRange: 3.2, sizeMeters: [0.6, 1.05, 0.56], description: '办公室/宿舍/安保部常见，生活杂物里偶尔摸出钥匙卡。' },
  { id: 'suitcase', name: '手提箱', modelKey: 'loot/suitcase', gridWidth: 5, gridHeight: 3, tableId: 'table_suitcase', tier: 'common', group: '科技/实验/情报', searchSec: 3.4, noiseRadius: 5, interactRange: 3.2, sizeMeters: [0.62, 0.48, 0.22], description: '偏情报与便携高价值物，房卡出货率高于日常容器。' },
  { id: 'lab_coat', name: '实验服', modelKey: 'loot/lab_coat', gridWidth: 3, gridHeight: 4, tableId: 'table_labcoat', tier: 'common', group: '科技/实验/情报', searchSec: 2.4, noiseRadius: 3, interactRange: 3.2, sizeMeters: [0.62, 1.68, 0.3], description: '挂在医务/实验区衣架上的白大褂，出产药品、血清样本与小概率房卡。' },
  { id: 'hiking_pack', name: '登山包', modelKey: 'loot/hiking_pack', gridWidth: 5, gridHeight: 4, tableId: 'table_hiking', tier: 'common', group: '武装/军用', searchSec: 3.4, noiseRadius: 5, interactRange: 3.2, sizeMeters: [0.56, 0.86, 0.42], description: '野外与撤离点附近遗留的登山包，补给、药品与弹药充足。' },
  { id: 'med_kit', name: '医疗包', modelKey: 'loot/med_kit', gridWidth: 3, gridHeight: 3, tableId: 'table_med', tier: 'common', group: '武装/军用', searchSec: 2.2, noiseRadius: 3, interactRange: 3.0, sizeMeters: [0.5, 0.36, 0.32], description: '红十字急救软包，稳定出产止血绷带、急救包与止痛药。' },
  { id: 'crate_weapon', name: '武器箱', modelKey: 'loot/weapon_box', gridWidth: 7, gridHeight: 3, tableId: 'table_weapon', tier: 'military', group: '武装/军用', searchSec: 3.6, noiseRadius: 8, interactRange: 3.5, sizeMeters: [1.25, 0.26, 0.42], description: '战术硬壳武器箱，整枪、穿甲弹与改装弹药来源。' },
  { id: 'pc_case', name: '电脑机箱', modelKey: 'loot/pc_case', gridWidth: 3, gridHeight: 4, tableId: 'table_pc', tier: 'common', group: '科技/实验/情报', searchSec: 3.2, noiseRadius: 8, interactRange: 3.1, sizeMeters: [0.28, 0.5, 0.52], description: '办公与监控机房里的电脑主机，拆硬盘、电路板、电池和显卡。' },
  { id: 'cash_register', name: '收银台', modelKey: 'loot/cash_register', gridWidth: 3, gridHeight: 2, tableId: 'table_cash', tier: 'common', group: '环境日常/基础搜刮', searchSec: 2.4, noiseRadius: 5, interactRange: 3.1, sizeMeters: [0.46, 0.42, 0.42], description: '便利店/车站/食堂收银机，零钱贵重小件与票据钥匙。' },
  { id: 'plank_crate', name: '木制板条箱', modelKey: 'loot/plank_crate', gridWidth: 4, gridHeight: 4, tableId: 'table_plank', tier: 'common', group: '环境日常/基础搜刮', searchSec: 2.6, noiseRadius: 8, interactRange: 3.2, sizeMeters: [0.85, 0.65, 0.85], description: '仓库与装卸区常客，量大管饱但暴率低，基础工具与口粮。' },

  // ── 隔离核心固定稀缺点 ─────────────────────────────────────────────────
  { id: 'quarantine_safe', name: '隔离保险箱', modelKey: 'loot/quarantine_safe', gridWidth: 6, gridHeight: 5, tableId: 'table_quarantine', tier: 'high', group: '保底/核心稀有点', searchSec: 10, noiseRadius: 26, interactRange: 3.7, sizeMeters: [1.1, 1.32, 0.86], description: '灰岸核心舱专属隔离保险箱：长搜 10 秒、声纹大，必出「灰岸核心舱」与高价值物资。' },

  // ── 旧港区特色容器（首图全量刷新） ─────────────────────────────────────
  { id: 'sea_container_loot', name: '海运集装箱', modelKey: 'loot/sea_container_loot', gridWidth: 10, gridHeight: 6, tableId: 'table_sea_container', tier: 'military', group: '地图特色', searchSec: 12, noiseRadius: 28, interactRange: 5.2, sizeMeters: [6.1, 2.59, 2.46], maps: ['old_port'], description: '海运货柜大容量慢搜（12 秒长搜、声纹半径 28m），出产工业料、燃料与走私货。' },
  { id: 'customs_lockbox', name: '海关锁柜', modelKey: 'loot/customs_lockbox', gridWidth: 4, gridHeight: 4, tableId: 'table_customs_lock', tier: 'military', group: '地图特色', searchSec: 4.2, noiseRadius: 10, interactRange: 3.4, sizeMeters: [0.95, 0.68, 0.62], maps: ['old_port'], description: '海关监管锁柜，房卡、港务密钥与工具零件的主要产地。' },
  { id: 'crane_control_box', name: '吊机控制箱', modelKey: 'loot/crane_control_box', gridWidth: 4, gridHeight: 3, tableId: 'table_crane_box', tier: 'military', group: '地图特色', searchSec: 3.5, noiseRadius: 12, interactRange: 3.4, sizeMeters: [0.72, 1.08, 0.48], maps: ['old_port'], description: '龙门吊电控箱，出产电子件、工具零件与港务/门禁密钥。' },

  // ── 雾港站特色容器（目录与模型已就绪，供后续地图复用） ──────────────────
  { id: 'luggage_locker', name: '行李寄存柜', modelKey: 'loot/luggage_locker', gridWidth: 5, gridHeight: 4, tableId: 'table_locker_fast', tier: 'common', group: '地图特色', searchSec: 2.0, noiseRadius: 4, interactRange: 3.2, sizeMeters: [1.2, 1.62, 0.56], maps: ['fogport_station'], description: '雾港站快搜容器，生活杂物中偶尔摸出高价值小件。' },
  { id: 'metro_locker', name: '地铁储物柜', modelKey: 'loot/metro_locker', gridWidth: 4, gridHeight: 4, tableId: 'table_locker_fast', tier: 'common', group: '地图特色', searchSec: 2.0, noiseRadius: 4, interactRange: 3.2, sizeMeters: [0.9, 1.82, 0.52], maps: ['fogport_station'], description: '地铁站员工/乘客储物柜，快搜、低噪音。' },
  { id: 'signal_cabinet', name: '信号控制柜', modelKey: 'loot/signal_cabinet', gridWidth: 4, gridHeight: 4, tableId: 'table_station_tech', tier: 'military', group: '地图特色', searchSec: 4.0, noiseRadius: 10, interactRange: 3.3, sizeMeters: [0.95, 1.5, 0.62], maps: ['fogport_station'], description: '地下信号机柜，出产电子件、票务钥匙与情报。' },
  { id: 'ticket_machine', name: '售票机', modelKey: 'loot/ticket_machine', gridWidth: 3, gridHeight: 3, tableId: 'table_station_tech', tier: 'common', group: '地图特色', searchSec: 3.2, noiseRadius: 6, interactRange: 3.2, sizeMeters: [0.62, 1.68, 0.62], maps: ['fogport_station'], description: '自动售票终端，破拆可取出电子模块与票务钥匙。' },

  // ── 潮岸核电站特色容器 ────────────────────────────────────────────────
  { id: 'lead_shield_box', name: '铅屏蔽箱', modelKey: 'loot/lead_shield_box', gridWidth: 5, gridHeight: 4, tableId: 'table_npp_rare', tier: 'high', group: '地图特色', searchSec: 9.0, noiseRadius: 26, interactRange: 3.6, sizeMeters: [1.05, 0.62, 0.75], maps: ['tidal_npp'], description: '厚重铅封屏蔽箱，慢搜声纹大，稀有能源与科技物资。' },
  { id: 'nuclear_canister', name: '核料罐', modelKey: 'loot/nuclear_canister', gridWidth: 4, gridHeight: 4, tableId: 'table_npp_rare', tier: 'high', group: '地图特色', searchSec: 8.5, noiseRadius: 24, interactRange: 3.5, sizeMeters: [0.72, 1.14, 0.72], maps: ['tidal_npp'], description: '密封核燃料转运罐，开启耗时且辐射警示明显。' },
  { id: 'reactor_service_box', name: '反应堆检修箱', modelKey: 'loot/reactor_service_box', gridWidth: 4, gridHeight: 4, tableId: 'table_npp_maint', tier: 'military', group: '地图特色', searchSec: 4.0, noiseRadius: 14, interactRange: 3.3, sizeMeters: [0.92, 0.74, 0.58], maps: ['tidal_npp'], description: '压力表与阀门齐备的检修箱，出产工具零件、保险箱与控制室权限。' },
  { id: 'power_dist_cabinet', name: '配电柜', modelKey: 'loot/power_dist_cabinet', gridWidth: 4, gridHeight: 4, tableId: 'table_npp_maint', tier: 'military', group: '地图特色', searchSec: 3.8, noiseRadius: 12, interactRange: 3.3, sizeMeters: [0.88, 1.72, 0.5], maps: ['tidal_npp'], description: '电站配电柜，拆铜线圈、电路板与控制室权限卡。' },

  // ── 灰岸生物特色容器 ──────────────────────────────────────────────────
  { id: 'cryo_sample_cabinet', name: '低温样本柜', modelKey: 'loot/cryo_sample_cabinet', gridWidth: 4, gridHeight: 4, tableId: 'table_bio_cold', tier: 'high', group: '地图特色', searchSec: 4.5, noiseRadius: 8, interactRange: 3.4, sizeMeters: [0.72, 1.72, 0.68], lockedByKeyId: 'key_old_auth', maps: ['ashcoast_bio'], description: '灰岸生物低温柜（需旧权限密钥或对应房卡开启），生物样本与医疗物资最富集。' },
  { id: 'cooler_box', name: '冷藏箱', modelKey: 'loot/cooler_box', gridWidth: 4, gridHeight: 3, tableId: 'table_bio_cold', tier: 'common', group: '地图特色', searchSec: 3.0, noiseRadius: 5, interactRange: 3.2, sizeMeters: [0.86, 0.5, 0.52], maps: ['ashcoast_bio'], description: '便携医药冷藏箱，出产药品、血清与低温培养组。' },
  { id: 'server_rack', name: '服务器机柜', modelKey: 'loot/server_rack', gridWidth: 4, gridHeight: 4, tableId: 'table_server', tier: 'high', group: '地图特色', searchSec: 5.0, noiseRadius: 10, interactRange: 3.4, sizeMeters: [0.66, 1.92, 0.86], maps: ['ashcoast_bio'], description: '19 英寸服务器机柜，硬盘、显卡、数据权限卡的专属来源。' },

  // ── 北岸区特色容器 ────────────────────────────────────────────────────
  { id: 'heavy_tool_cabinet', name: '重型工具柜', modelKey: 'loot/heavy_tool_cabinet', gridWidth: 5, gridHeight: 4, tableId: 'table_industrial_heavy', tier: 'military', group: '地图特色', searchSec: 4.0, noiseRadius: 10, interactRange: 3.4, sizeMeters: [0.96, 1.02, 0.54], maps: ['northshore'], description: '带脚轮的重型维修柜，工业零件与枪械改装件。' },
  { id: 'machine_tool_box', name: '机床箱', modelKey: 'loot/machine_tool_box', gridWidth: 5, gridHeight: 4, tableId: 'table_industrial_heavy', tier: 'military', group: '地图特色', searchSec: 5.0, noiseRadius: 12, interactRange: 3.5, sizeMeters: [1.2, 0.68, 0.62], maps: ['northshore'], description: '北岸重工机床备件箱，工业零件、改装件与燃料。' },
  { id: 'frozen_hiking_pack', name: '冻僵登山包', modelKey: 'loot/frozen_hiking_pack', gridWidth: 5, gridHeight: 4, tableId: 'table_winter_cache', tier: 'common', group: '地图特色', searchSec: 2.2, noiseRadius: 4, interactRange: 3.2, sizeMeters: [0.58, 0.86, 0.44], maps: ['northshore'], description: '雪山限定快搜，补给与遗留贵重品。' },
  { id: 'victim_belongings', name: '遇难者遗物', modelKey: 'loot/victim_belongings', gridWidth: 4, gridHeight: 4, tableId: 'table_winter_cache', tier: 'common', group: '地图特色', searchSec: 2.0, noiseRadius: 4, interactRange: 3.2, sizeMeters: [0.95, 0.52, 0.75], maps: ['northshore'], description: '雪山遇难者遗留的头盔、背包与私人物品，快搜。' },

  // ── 对峙港特色容器 ────────────────────────────────────────────────────
  { id: 'mona_armory_crate', name: '连队军械箱', modelKey: 'loot/mona_armory_crate', gridWidth: 6, gridHeight: 4, tableId: 'table_mona_mil', tier: 'military', group: '地图特色', searchSec: 4.5, noiseRadius: 12, interactRange: 3.6, sizeMeters: [1.3, 0.56, 0.68], maps: ['standoff_port'], description: '莫纳连队军械箱，制式枪械、穿甲弹、护甲与军用物资。' },
  { id: 'ammo_locker', name: '弹药铁柜', modelKey: 'loot/ammo_locker', gridWidth: 5, gridHeight: 5, tableId: 'table_mona_mil', tier: 'military', group: '地图特色', searchSec: 4.2, noiseRadius: 12, interactRange: 3.4, sizeMeters: [0.84, 1.46, 0.48], maps: ['standoff_port'], description: '军营双门弹药铁柜，成箱弹药与制式装备。' },
  { id: 'oil_sample_can', name: '油样罐', modelKey: 'loot/oil_sample_can', gridWidth: 4, gridHeight: 4, tableId: 'table_oil_smug', tier: 'military', group: '地图特色', searchSec: 4.8, noiseRadius: 16, interactRange: 3.4, sizeMeters: [0.92, 0.68, 0.56], maps: ['standoff_port'], description: '油井/制油厂油样架与燃料桶，出产燃料、化工与工业物资。' },
  { id: 'smuggler_stash', name: '走私暗格', modelKey: 'loot/smuggler_stash', gridWidth: 4, gridHeight: 4, tableId: 'table_smuggler', tier: 'high', group: '地图特色', searchSec: 3.5, noiseRadius: 6, interactRange: 3.2, sizeMeters: [0.92, 0.62, 0.68], maps: ['standoff_port'], description: '港口伪装暗格，藏有违禁品、燃料与高价值走私货。' },

  // ── 兼容既有原型 ID（保留旧档与测试引用） ───────────────────────────────
  { id: 'crate_military', name: '军用物资箱', modelKey: 'loot/military_crate', gridWidth: 5, gridHeight: 4, tableId: 'table_military', tier: 'military', group: '武装/军用', searchSec: 3.4, noiseRadius: 8, interactRange: 3.4, sizeMeters: [1.1, 0.45, 0.62], description: '制式军用物资箱，弹药、护甲与配件。' },
  { id: 'crate_wood', name: '木制补给箱', modelKey: 'loot/wood_crate', gridWidth: 4, gridHeight: 4, tableId: 'table_wood', tier: 'common', group: '环境日常/基础搜刮', searchSec: 2.5, noiseRadius: 8, interactRange: 3.2, sizeMeters: [0.88, 0.88, 0.88], description: '老式实木补给箱。' },
  { id: 'duffel', name: '旅行挎包', modelKey: 'loot/duffel', gridWidth: 4, gridHeight: 4, tableId: 'table_duffel', tier: 'common', group: '武装/军用', searchSec: 2.8, noiseRadius: 5, interactRange: 3.2, sizeMeters: [0.72, 0.41, 0.34], description: '软质帆布挎包，补给与杂物。' },
  { id: 'safe', name: '老式保险柜', modelKey: 'loot/safe', gridWidth: 4, gridHeight: 4, tableId: 'table_safe', tier: 'high', group: '保底/核心稀有点', searchSec: 4.5, noiseRadius: 10, interactRange: 3.3, sizeMeters: [0.75, 0.95, 0.62], description: '经典转盘保险柜。' },
  { id: 'medcase', name: '医疗箱', modelKey: 'loot/med_box', gridWidth: 3, gridHeight: 3, tableId: 'table_med', tier: 'common', group: '武装/军用', searchSec: 2.4, noiseRadius: 3, interactRange: 3.1, sizeMeters: [0.5, 0.34, 0.32], description: '硬质医疗箱。' },
  { id: 'red_safe', name: '档案室重型保险箱', modelKey: 'loot/safe', gridWidth: 6, gridHeight: 5, tableId: 'table_red_office', tier: 'high', group: '保底/核心稀有点', searchSec: 6.5, noiseRadius: 14, interactRange: 3.5, sizeMeters: [0.75, 0.95, 0.62], description: '红卡档案室内的重型保险箱，保底情报与高价值战利品。' },
  { id: 'corpse_scav', name: '阵亡者遗体', modelKey: 'loot/body_bag', gridWidth: 8, gridHeight: 5, tableId: 'table_scav', tier: 'common', group: '遗体', searchSec: 1.6, noiseRadius: 4, interactRange: 3.2, sizeMeters: [0.8, 0.28, 1.9], description: '阵亡者遗体，搜刮其随身装备与背包物资。' },
]
export const LOOT_ARCHETYPES: Readonly<Record<string, LootSourceArchetype>> = Object.fromEntries(ARCHETYPE_DEFS.map((a) => [a.id, a] as const))

export function getLootArchetype(id: string): LootSourceArchetype {
  const a = LOOT_ARCHETYPES[id]
  if (!a) throw new Error(`未知战利品容器类型: ${id}`)
  return a
}

/** 从权重池抽一次 */
function pickWeighted(pool: readonly LootPoolEntry[], rng: () => number): LootPoolEntry {
  const totalWeight = pool.reduce((s, p) => s + p.weight, 0)
  let pick = rng() * totalWeight
  for (const p of pool) {
    pick -= p.weight
    if (pick <= 0) return p
  }
  return pool[pool.length - 1]!
}

/** 纯函数战利品表抽取，返回契约 LootRoll（同 itemId 合并数量；必出与保底先于普通池写入，保证优先放入网格） */
export function rollLootTable(tableId: string, seed: Seed, sourceId: string): LootRoll {
  const table = LOOT_TABLES[tableId]
  if (!table) throw new Error(`未知战利品表: ${tableId}`)
  const rng = prngAlea(`${seed}|${sourceId}|${tableId}`)
  const merged = new Map<ItemId, number>()

  const add = (itemId: ItemId, quantity: number) => {
    merged.set(itemId, (merged.get(itemId) ?? 0) + quantity)
  }
  const rollEntry = (entry: LootPoolEntry) => {
    const min = entry.min ?? 1
    const max = entry.max ?? min
    add(entry.itemId, Math.floor(rng() * (max - min + 1)) + min)
  }

  for (const g of table.guaranteed ?? []) add(g.itemId, g.count)
  const floorCount = table.floorRolls ?? 0
  if (table.floorPool && floorCount > 0) {
    for (let i = 0; i < floorCount; i++) rollEntry(pickWeighted(table.floorPool, rng))
  }
  const [rMin, rMax] = table.rolls
  const rollCount = Math.floor(rng() * (rMax - rMin + 1)) + rMin
  for (let r = 0; r < rollCount; r++) rollEntry(pickWeighted(table.pool, rng))

  return {
    seed,
    sourceId,
    entries: [...merged.entries()].map(([itemId, quantity]) => ({ itemId, quantity })),
  }
}

/** 生成带合理耐久/膛内弹药的新物品参数 */
export function makeLootItemSpec(itemId: ItemId, rng: () => number): NewItemSpec {
  const def = getItemDef(itemId)
  const spec: NewItemSpec = { itemId, count: 1 }
  if (def.protection) {
    spec.durability = Math.round(def.protection.maxDurability * (0.7 + rng() * 0.3))
  }
  if (def.weapon) {
    const options = ammoForCalibre(def.weapon.calibre)
    const ammoDef = options[rng() < 0.3 && options.length > 1 ? options.length - 1 : 0]
    spec.ammoItemId = ammoDef?.id
    spec.ammoLoaded = Math.floor(def.weapon.magazine * (0.4 + rng() * 0.6))
  }
  return spec
}

/** 生成一个已装满战利品的容器网格 */
export function generateContainerGrid(sourceId: string, archetypeId: string, seed: Seed): GridContainer {
  const arch = getLootArchetype(archetypeId)
  const roll = rollLootTable(arch.tableId, seed, sourceId)
  const rng = prngAlea(`${seed}|items|${sourceId}`)
  let grid = makeGrid(arch.gridWidth, arch.gridHeight)
  for (const entry of roll.entries) {
    // 堆叠物合并传入 autoAdd，非堆叠逐个传（支持不同耐久/膛内弹）
    const def = getItemDef(entry.itemId)
    if (def.stackMax > 1) {
      grid = autoAdd(grid, { ...makeLootItemSpec(entry.itemId, rng), count: entry.quantity }, `${sourceId}-s${grid.items.length}`).grid
    } else {
      for (let i = 0; i < entry.quantity; i++) {
        grid = autoAdd(grid, makeLootItemSpec(entry.itemId, rng), `${sourceId}-u${grid.items.length}-${i}`).grid
      }
    }
  }
  return grid
}

/** 为 AI 角色生成装备与随身战利品 */
export function generateBotLoadout(seed: Seed, botIndex: number, elite = false): Loadout {
  const rng = prngAlea(`${seed}|bot|${botIndex}`)
  let lo = createLoadout()
  const pickFrom = <T>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)]!

  const primaries = elite ? ['wpn_m4a1', 'wpn_ak74', 'wpn_mosin'] : ['wpn_ak74', 'wpn_mp5', 'wpn_mosin', 'wpn_g17']
  const primaryId = pickFrom(primaries)
  const pSpec = makeLootItemSpec(primaryId, rng)
  const pDef = getItemDef(primaryId)
  lo.primary = {
    uid: `bot${botIndex}-primary`,
    itemId: primaryId,
    x: 0, y: 0, rotated: false, count: 1,
    ammoLoaded: pSpec.ammoLoaded ?? pDef.weapon?.magazine ?? 30,
    ammoItemId: pSpec.ammoItemId,
  }

  const armorChoices = elite ? ['armor_6b23', 'armor_zhuk'] : ['armor_paca', 'armor_6b23']
  const armorId = pickFrom(armorChoices)
  lo.armor = { uid: `bot${botIndex}-armor`, itemId: armorId, x: 0, y: 0, rotated: false, count: 1, durability: getItemDef(armorId).protection!.maxDurability }
  if (rng() < (elite ? 0.9 : 0.5)) {
    const hId = elite ? 'helmet_fast' : 'helmet_ssh68'
    lo.helmet = { uid: `bot${botIndex}-helmet`, itemId: hId, x: 0, y: 0, rotated: false, count: 1, durability: getItemDef(hId).protection!.maxDurability }
  }
  const bagId = elite ? 'pack_assault' : pickFrom(['pack_sling', 'pack_assault'])
  const bagDef = getItemDef(bagId)
  lo.backpack = { uid: `bot${botIndex}-bag`, itemId: bagId, x: 0, y: 0, rotated: false, count: 1 }
  lo.bag = makeGrid(bagDef.backpack!.gridWidth, bagDef.backpack!.gridHeight)

  // 备弹与医疗
  const ammoId = ammoForCalibre(pDef.weapon!.calibre)[0]!.id
  lo.pockets = autoAdd(lo.pockets, { itemId: ammoId, count: pDef.weapon!.magazine * 2 }, `bot${botIndex}-am`).grid
  lo.pockets = autoAdd(lo.pockets, { itemId: rng() < 0.5 ? 'med_bandage' : 'med_ifak', count: 1 }, `bot${botIndex}-med`).grid

  // 战利品收益：口袋/包中塞点货，击杀后搜尸有正反馈
  const lootCount = elite ? 4 : Math.floor(rng() * 3) + 1
  for (let i = 0; i < lootCount; i++) {
    const bonus = pickFrom([
      'val_gold_watch', 'val_chain', 'val_usb', 'prov_vodka', 'bar_batt', 'med_pain', 'ammo_556_a1', 'bar_tool',
      ...(elite ? ['val_gpu', 'val_intel', 'key_customs'] : ['key_customs']),
    ] as const)
    const count = bonus.startsWith('ammo') ? 30 : 1
    lo.bag = autoAdd(lo.bag, { itemId: bonus, count }, `bot${botIndex}-l${i}`).grid
  }
  if (lo.bag.items.length === 0) lo.bag = autoAdd(lo.bag, { itemId: 'prov_mre' }, `bot${botIndex}-mre`).grid
  return lo
}
