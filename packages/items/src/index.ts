import type { ItemId, ModelKey, WeaponStats } from '@gray-zone/contracts'

export type ItemCategory =
  | 'weapon'
  | 'ammo'
  | 'armor'
  | 'helmet'
  | 'backpack'
  | 'meds'
  | 'valuable'
  | 'key'

export interface AmmoSpec {
  calibre: string
  /** 穿透力 0-100，对抗护甲等级时换算 */
  penetration: number
  /** 相对武器基础肉伤的倍率 */
  damageMult: number
  /** 对护甲耐久损耗系数 */
  armorDamage: number
  /** 初速 m/s，用于弹道下坠与音速估算 */
  velocity: number
  tracer?: boolean
}

export interface ProtectionSpec {
  /** 护甲等级 1-6 */
  armorClass: number
  /** 满耐久 */
  maxDurability: number
  /** 覆盖的身体部位 id */
  covers: string[]
  /** 移动速度惩罚 0-0.3 */
  speedPenalty: number
}

export interface BackpackSpec {
  gridWidth: number
  gridHeight: number
}

export type MedKind = 'bandage' | 'ifak' | 'surgical' | 'painkiller'

export interface MedSpec {
  kind: MedKind
  /** 单次治疗总奶量（分摊给受损部位） */
  healAmount: number
  /** 单次使用耗时（秒） */
  useTimeSec: number
  stopsBleeding: boolean
  repairsBlackLimb: boolean
  painReliefSec: number
}

export interface ItemDef {
  id: ItemId
  name: string
  category: ItemCategory
  /** 背包格宽/高（未旋转时） */
  width: number
  height: number
  /** 单件（或单颗弹药）重量 kg */
  weight: number
  /** 最大堆叠数，非堆叠物品为 1 */
  stackMax: number
  /** 单件（非整堆）参考价值 ₽ */
  baseValue: number
  /** 只传字符串模型键，不碰二进制 */
  modelKey: ModelKey
  description: string
  weapon?: WeaponStats
  ammo?: AmmoSpec
  protection?: ProtectionSpec
  backpack?: BackpackSpec
  med?: MedSpec
  keyData?: { unlocksDoorId: string }
}

const weapon = (
  id: string,
  name: string,
  modelKey: string,
  size: [number, number],
  weight: number,
  value: number,
  stats: Omit<WeaponStats, 'id'>,
  description: string,
): ItemDef => ({
  id,
  name,
  category: 'weapon',
  width: size[0],
  height: size[1],
  weight,
  stackMax: 1,
  baseValue: value,
  modelKey,
  description,
  weapon: { ...stats, id },
})

export const ITEM_LIST: readonly ItemDef[] = [
  // ─── 武器 ────────────────────────────────────────────────────────────────
  weapon('wpn_m4a1', 'M4A1 卡宾枪', 'weapon/m4a1', [5, 2], 3.4, 52000, {
    calibre: '5.56x45',
    fireMode: 'auto',
    rpm: 800,
    magazine: 30,
    damage: 44,
    spread: 0.011,
    recoil: 0.024,
    attachments: ['scope_holo', 'grip_vertical'],
  }, '经典 AR 平台，后坐温和、改装潜力大，适合中近距离全自动压制。'),
  weapon('wpn_ak74', 'AK-74N 突击步枪', 'weapon/ak74', [5, 2], 3.6, 38000, {
    calibre: '5.45x39',
    fireMode: 'auto',
    rpm: 650,
    magazine: 30,
    damage: 46,
    spread: 0.013,
    recoil: 0.029,
    attachments: ['scope_pko'],
  }, '可靠耐造的苏式步枪，单发威力足，配件弹药在灰区遍地都是。'),
  weapon('wpn_mp5', 'MP5 冲锋枪', 'weapon/mp5', [4, 2], 2.9, 29000, {
    calibre: '9x19',
    fireMode: 'auto',
    rpm: 800,
    magazine: 30,
    damage: 35,
    spread: 0.012,
    recoil: 0.015,
    attachments: ['suppressor_9'],
  }, '低后坐近战利器，9mm 弹药便宜量大，但穿透力有限。'),
  weapon('wpn_mosin', '莫辛纳甘 M91/30', 'weapon/mosin', [7, 1], 4.0, 26000, {
    calibre: '7.62x54R',
    fireMode: 'bolt',
    rpm: 42,
    magazine: 5,
    damage: 80,
    spread: 0.005,
    recoil: 0.068,
    attachments: ['scope_pu'],
  }, '大口径栓动步枪，命中胸腹极易造成重创，容错率低。'),
  weapon('wpn_g17', '格洛克 17 手枪', 'weapon/g17', [2, 1], 0.9, 15000, {
    calibre: '9x19',
    fireMode: 'semi',
    rpm: 360,
    magazine: 17,
    damage: 32,
    spread: 0.02,
    recoil: 0.016,
    attachments: [],
  }, '轻便副武器，贴身防身最后一道保险。'),

  // ─── 弹药（按口径堆叠） ─────────────────────────────────────────────────
  ammo('ammo_9_fmj', '9x19 FMJ 弹', '9x19', 18, 1.0, 0.35, 380, false, 95, '常见手枪弹，打软目标稳定，对四级以上护甲乏力。'),
  ammo('ammo_9_ap', '9x19 PBP 穿甲弹', '9x19', 32, 0.86, 0.55, 410, true, 220, '高膛压穿甲手枪弹，可威胁三级护甲。'),
  ammo('ammo_545_ps', '5.45x39 PS 弹', '5.45x39', 35, 1.0, 0.42, 880, true, 150, 'AK-74 标配钢芯弹，性价比极高。'),
  ammo('ammo_545_bp', '5.45x39 BP 穿甲弹', '5.45x39', 48, 0.94, 0.62, 890, true, 330, '强化穿甲弹，正面击穿中高级战术背心。'),
  ammo('ammo_556_fmj', '5.56x45 M855', '5.56x45', 32, 1.0, 0.4, 920, true, 170, 'M4A1 通用弹药，穿透与肉伤均衡。'),
  ammo('ammo_556_a1', '5.56x45 M855A1', '5.56x45', 47, 0.93, 0.6, 960, false, 380, '改进钢芯弹尖，对四级甲有很高击穿率。'),
  ammo('ammo_762_lps', '7.62x54R LPS', '7.62x54R', 44, 1.0, 0.52, 815, true, 210, '全威力步枪弹，射程远、穿透强。'),
  ammo('ammo_762_snb', '7.62x54R SNB', '7.62x54R', 64, 0.95, 0.75, 830, false, 480, '特种狙击穿甲弹，五级甲也难以全身而退。'),

  // ─── 防弹衣与头盔 ───────────────────────────────────────────────────────
  armor('armor_paca', 'PACA 软质防弹衣', 'armor/paca', [4, 3], 2.4, 16000, 2, 40, ['thorax', 'stomach'], 0.03, '轻便的内穿软甲，能挡手枪弹与破片。'),
  armor('armor_6b23', '6B23 战术防弹衣', 'armor/6b23', [4, 4], 7.8, 58000, 4, 65, ['thorax', 'stomach'], 0.08, '四级插板背心，灰区主流防护。'),
  armor('armor_zhuk', '6B45 重型突击甲', 'armor/zhuk', [5, 4], 12.5, 115000, 5, 85, ['thorax', 'stomach'], 0.14, '五级重甲，正面硬扛步枪穿甲弹，代价是机动性。'),
  armor('helmet_ssh68', 'SSH-68 钢盔', 'helmet/ssh68', [2, 2], 1.3, 22000, 3, 35, ['head'], 0.01, '老式苏式钢盔，便宜但防跳弹看脸。'),
  armor('helmet_fast', 'FAST 高切头盔', 'helmet/fast', [2, 2], 1.4, 54000, 4, 45, ['head'], 0.01, '四级复合材料头盔，兼顾视野与防护。'),

  // ─── 背包 ───────────────────────────────────────────────────────────────
  pack('pack_sling', '斜挎战术包', 'backpack/sling', 3, 2, 4, 3, 1.1, 14000, '小巧轻便，适合快速跑刀搜刮。'),
  pack('pack_assault', '突击背包', 'backpack/assault', 4, 3, 5, 4, 1.6, 36000, '20 格大容量，兼顾负重与机动。'),
  pack('pack_field', '野战大型背包', 'backpack/field', 4, 4, 6, 5, 2.4, 72000, '30 格重装背包，能吞下一整把莫辛纳甘。'),

  // ─── 医疗用品 ───────────────────────────────────────────────────────────
  {
    id: 'med_bandage', name: '无菌绷带', category: 'meds', width: 2, height: 1, weight: 0.08, stackMax: 5,
    baseValue: 900, modelKey: 'med/bandage', description: '快速止血，一次消耗一卷。',
    med: { kind: 'bandage', healAmount: 0, useTimeSec: 1.4, stopsBleeding: true, repairsBlackLimb: false, painReliefSec: 0 },
  },
  {
    id: 'med_ifak', name: 'IFAK 单兵急救包', category: 'meds', width: 2, height: 1, weight: 0.4, stackMax: 3,
    baseValue: 7800, modelKey: 'med/ifak', description: '回满 300 点部位血量并止血（单部位上限内分配）。',
    med: { kind: 'ifak', healAmount: 300, useTimeSec: 2.6, stopsBleeding: true, repairsBlackLimb: false, painReliefSec: 0 },
  },
  {
    id: 'med_salewa', name: 'SALEWA 急救包', category: 'meds', width: 2, height: 2, weight: 0.7, stackMax: 2,
    baseValue: 14500, modelKey: 'med/salewa', description: '大容量急救包，恢复 450 血量并止血。',
    med: { kind: 'ifak', healAmount: 450, useTimeSec: 3.0, stopsBleeding: true, repairsBlackLimb: false, painReliefSec: 0 },
  },
  {
    id: 'med_cms', name: 'CMS 手术包', category: 'meds', width: 2, height: 2, weight: 0.9, stackMax: 2,
    baseValue: 21000, modelKey: 'med/cms', description: '修复被打黑（归零）的四肢部位并恢复部分血量。',
    med: { kind: 'surgical', healAmount: 80, useTimeSec: 5.0, stopsBleeding: true, repairsBlackLimb: true, painReliefSec: 0 },
  },
  {
    id: 'med_pain', name: '布洛芬止痛药', category: 'meds', width: 1, height: 1, weight: 0.05, stackMax: 5,
    baseValue: 3200, modelKey: 'med/painkiller', description: '180 秒内屏蔽腿部黑掉导致的减速与手臂后坐惩罚。',
    med: { kind: 'painkiller', healAmount: 0, useTimeSec: 1.2, stopsBleeding: false, repairsBlackLimb: false, painReliefSec: 180 },
  },

  // ─── 高价值战利品 / 杂货 ─────────────────────────────────────────────────
  lootItem('val_usb', '加密 U 盘', [1, 1], 0.02, 38000, 'valuable/usb', '存有灰区货运账本的加密存储器，情报商高价回收。'),
  lootItem('val_chain', '24K 金项链', [1, 1], 0.08, 29000, 'valuable/chain', '沉甸甸的金链子，硬通货。'),
  lootItem('val_gold_watch', '金壳机械表', [1, 1], 0.16, 44000, 'valuable/watch', '海关仓库里常见的高档手表。'),
  lootItem('bar_tool', '多功能工具组', [2, 1], 0.45, 9800, 'valuable/tool', '维修枪械和载具都用得上。'),
  lootItem('bar_batt', '军用锂电池', [1, 2], 1.2, 26000, 'valuable/battery', '无人机与夜视仪的备用电源。'),
  lootItem('bar_filter', 'HEPA 空气滤芯', [2, 2], 0.8, 23000, 'valuable/filter', '防毒面具替换滤芯，藏身处建材热门货。'),
  lootItem('prov_mre', '军用口粮罐头', [1, 2], 0.6, 12000, 'valuable/mre', '保质期十年的牛肉炖土豆。'),
  lootItem('prov_vodka', '红星伏特加', [1, 2], 1.0, 17500, 'valuable/vodka', '灰区硬通货，比钱更管用。'),
  lootItem('val_intel', '绝密情报文件夹', [2, 2], 0.2, 128000, 'valuable/intel', '盖着红章的调度与布防文件，极度抢手。'),
  lootItem('val_statue', '青铜狮首雕像', [2, 2], 3.8, 165000, 'valuable/statue', '沉甸甸的古董摆件，重但很值钱。'),
  lootItem('val_gpu', '发烧级显卡', [2, 2], 1.1, 225000, 'valuable/gpu', '显卡矿潮遗物，一张顶一身全装。'),
  lootItem('val_bitcoin', '实体纪念比特币', [1, 1], 0.05, 280000, 'valuable/bitcoin', '传说藏在海关保险箱里的金色硬币。'),

  // ─── 钥匙卡 ─────────────────────────────────────────────────────────────
  {
    id: 'key_customs', name: '海关档案室门卡', category: 'key', width: 1, height: 1, weight: 0.01, stackMax: 1,
    baseValue: 185000, modelKey: 'key/card', description: '低阶房卡，刷开旧港区海关楼一层的红色档案室门禁，撤离时可带回仓库。',
    keyData: { unlocksDoorId: 'door_customs_red' },
  },
  {
    id: 'key_old_auth', name: '旧权限密钥（房卡）', category: 'key', width: 1, height: 1, weight: 0.01, stackMax: 1,
    baseValue: 320000, modelKey: 'key/old_auth', description: '灰潮前旧机构签发的权限密钥，可开启旧港区总部的灰岸隔离舱门禁与低温样本柜。',
    keyData: { unlocksDoorId: 'door_harbor_quarantine' },
  },
  {
    id: 'key_harbor', name: '港务密钥', category: 'key', width: 1, height: 1, weight: 0.04, stackMax: 1,
    baseValue: 96000, modelKey: 'key/harbor', description: '黄铜港务机械钥匙，能打开集装箱区龙门吊旁的港务调度小门，也可用于部分锁柜。',
    keyData: { unlocksDoorId: 'door_crane_office' },
  },

  // ─── 工业零件 / 燃料（container.txt 海运、海关、油井主题掉落） ────────────
  lootItem('bar_bearing', '精密轴承组', [1, 1], 0.65, 14500, 'industrial/bearing', '机床与吊机通用的高精度轴承，工业回收硬通货。'),
  lootItem('bar_copper', '无氧铜线圈', [1, 2], 1.4, 23000, 'industrial/coil', '配电柜与电机拆出的高纯度铜线圈。'),
  lootItem('bar_fuel', '精炼航空燃油桶', [2, 2], 5.8, 52000, 'fuel/canister', '20L 密封铁桶，废船与吊机最紧俏的燃料储备。'),
  // ─── 电子 / 数据物资 ───────────────────────────────────────────────────
  lootItem('tech_hdd', '企业级机械硬盘', [1, 1], 0.52, 34000, 'tech/hdd', '灰岸生物旧服务器拆下的企业级硬盘，里面或许还有未损毁的数据。'),
  lootItem('tech_board', '军用级电路板', [2, 1], 0.28, 47000, 'tech/board', '抗电磁脉冲加固板卡，北岸重工与信号柜里的抢手货。'),
  lootItem('tech_radio', '北岸战术电台', [2, 2], 2.3, 72000, 'tech/radio', '北岸重工出品的短波战术电台，走私市场溢价极高。'),
  // ─── 医疗生物样本（灰岸生物 / 实验服 / 低温柜） ──────────────────────────
  lootItem('bio_vial', '灰潮血清样本', [1, 1], 0.14, 58000, 'bio/vial', '密封在低温试管里的抗灰潮血清原型，灰岸生物最核心的实验样本。'),
  lootItem('bio_culture', '低温菌株培养组', [2, 2], 0.9, 92000, 'bio/culture', '整套低温保存的培养皿组，黑市生物实验室梦寐以求的货。'),
  // ─── 固定稀缺点：隔离核心 / 走私货 / 情报 ────────────────────────────────
  lootItem('core_ashcoast', '灰岸核心舱', [2, 2], 3.4, 680000, 'valuable/ashcoast_core', '灰岸生物核心实验舱密封组件，无法量产，只能进入隔离区域抢夺。'),
  lootItem('smug_goods', '走私违禁货盒', [2, 1], 1.8, 64000, 'smug/box', '贴有海运假单的违禁品铁盒，港口走私暗格里的常客。'),
  lootItem('info_manifest', '港务机密舱单', [1, 2], 0.08, 39000, 'info/manifest', '记录着灰潮前最后一批秘密货柜去向的港务舱单。'),
]

function ammo(
  id: string, name: string, calibre: string, penetration: number, damageMult: number,
  armorDamage: number, velocity: number, tracer: boolean, unitPrice: number, description: string,
): ItemDef {
  return {
    id, name, category: 'ammo', width: 1, height: 2, weight: 0.012, stackMax: 60,
    baseValue: unitPrice, modelKey: 'ammo/box', description,
    ammo: { calibre, penetration, damageMult, armorDamage, velocity, tracer },
  }
}

function armor(
  id: string, name: string, modelKey: string, size: [number, number], weight: number, value: number,
  armorClass: number, maxDurability: number, covers: string[], speedPenalty: number, description: string,
): ItemDef {
  const category: ItemCategory = id.startsWith('helmet') ? 'helmet' : 'armor'
  return {
    id, name, category, width: size[0], height: size[1], weight, stackMax: 1, baseValue: value,
    modelKey, description, protection: { armorClass, maxDurability, covers, speedPenalty },
  }
}

function pack(
  id: string, name: string, modelKey: string, w: number, h: number, gw: number, gh: number,
  weight: number, value: number, description: string,
): ItemDef {
  return {
    id, name, category: 'backpack', width: w, height: h, weight, stackMax: 1, baseValue: value,
    modelKey, description, backpack: { gridWidth: gw, gridHeight: gh },
  }
}

function lootItem(id: string, name: string, size: [number, number], weight: number, value: number, modelKey: string, description: string): ItemDef {
  const category: ItemCategory = id.startsWith('val_') ? 'valuable' : id.startsWith('bar_') ? 'valuable' : 'valuable'
  return { id, name, category, width: size[0], height: size[1], weight, stackMax: 1, baseValue: value, modelKey, description }
}

export const ITEM_CATALOG: Readonly<Record<ItemId, ItemDef>> = Object.fromEntries(ITEM_LIST.map((d) => [d.id, d]))

export function getItemDef(id: ItemId): ItemDef {
  const def = ITEM_CATALOG[id]
  if (!def) throw new Error(`未知物品 ID: ${id}`)
  return def
}

export function tryGetItemDef(id: ItemId): ItemDef | undefined {
  return ITEM_CATALOG[id]
}

export function ammoForCalibre(calibre: string): ItemDef[] {
  return ITEM_LIST.filter((i) => i.ammo && i.ammo.calibre === calibre)
}

/** 商人进货清单（不卖给玩家的稀有物只在战利品里出） */
export const TRADER_STOCK: readonly ItemId[] = [
  'wpn_g17', 'wpn_mp5', 'wpn_ak74', 'wpn_m4a1', 'wpn_mosin',
  'ammo_9_fmj', 'ammo_9_ap', 'ammo_545_ps', 'ammo_545_bp', 'ammo_556_fmj', 'ammo_556_a1', 'ammo_762_lps',
  'armor_paca', 'armor_6b23', 'helmet_ssh68', 'helmet_fast',
  'pack_sling', 'pack_assault', 'pack_field',
  'med_bandage', 'med_ifak', 'med_salewa', 'med_pain', 'med_cms',
]
