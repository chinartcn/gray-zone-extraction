/**
 * 局外元数据系统：勋章 / 名片 / 段位 / CAT 干员 / 快捷配装。
 * 与 ProfileData 分开持久化，避免影响战局与存档契约；按真实战绩自动解锁。
 */
import { autoAdd } from '@gray-zone/inventory'
import { getItemDef } from '@gray-zone/items'
import { cloneProfile, equipFromStash, moveStashItemToLoadout, unequipToStash, type ProfileData } from '@gray-zone/raid'

const META_KEY = 'gray-zone-meta-v1'

export interface MedalDef {
  id: string
  name: string
  desc: string
  tier: 'gold' | 'silver' | 'bronze'
  check: (m: MetaState, p: ProfileData) => boolean
  progress: (m: MetaState, p: ProfileData) => [number, number]
}

export interface RankTier {
  id: string
  name: string
  code: string
  minScore: number
  color: string
}

export interface CardDef {
  id: string
  name: string
  desc: string
  unlockText: string
  accent: string
  unlock: (m: MetaState, p: ProfileData) => boolean
}

export interface OperatorDef {
  id: string
  name: string
  codename: string
  role: string
  bio: string
  trait: string
  accent: string
  unlockText: string
  unlock: (m: MetaState, p: ProfileData) => boolean
}

export interface QuickKitDef {
  id: string
  name: string
  desc: string
  primary: string
  secondary: string
  armor: string
  helmet: string
  backpack: string
  ammo: string
  meds: string[]
}

export interface MetaState {
  operatorId: string
  cardId: string
  rankScore: number
  medals: string[]
  bestLootValue: number
  totalDamage: number
  redRoomExtractions: number
  flawlessExtractions: number
  streak: number
  bestStreak: number
  kitId: string
  kitNames: string[]
}

export interface LastRaidResult {
  success: boolean
  lootValue: number
  damageDealt: number
  kills: number
  redCard: boolean
}

export const RANK_TIERS: RankTier[] = [
  { id: 'r1', name: '灰区新兵', code: 'I', minScore: 0, color: '#8ea897' },
  { id: 'r2', name: '拾荒者', code: 'II', minScore: 120, color: '#9fd8b4' },
  { id: 'r3', name: '码头熟手', code: 'III', minScore: 320, color: '#6ee7b7' },
  { id: 'r4', name: '旧港老兵', code: 'IV', minScore: 680, color: '#49e0a0' },
  { id: 'r5', name: '灰岸精英', code: 'V', minScore: 1200, color: '#e8bc5a' },
  { id: 'r6', name: '微光先锋', code: 'VI', minScore: 2000, color: '#f2ce76' },
  { id: 'r7', name: '临渊传说', code: 'VII', minScore: 3200, color: '#ffdf9a' },
]

export const MEDAL_DEFS: MedalDef[] = [
  { id: 'first_extract', name: '首次撤离', desc: '从旧港区成功撤离 1 次', tier: 'bronze',
    check: (_m, p) => p.stats.extractions >= 1, progress: (_m, p) => [Math.min(1, p.stats.extractions), 1] },
  { id: 'veteran_extract', name: '熟门熟路', desc: '累计成功撤离 5 次', tier: 'silver',
    check: (_m, p) => p.stats.extractions >= 5, progress: (_m, p) => [Math.min(5, p.stats.extractions), 5] },
  { id: 'harbor_regular', name: '旧港常客', desc: '累计成功撤离 15 次', tier: 'gold',
    check: (_m, p) => p.stats.extractions >= 15, progress: (_m, p) => [Math.min(15, p.stats.extractions), 15] },
  { id: 'first_blood', name: '第一枪', desc: '击杀 1 名敌对干员', tier: 'bronze',
    check: (_m, p) => p.stats.kills >= 1, progress: (_m, p) => [Math.min(1, p.stats.kills), 1] },
  { id: 'sharp_shooter', name: '清道夫', desc: '累计击杀 10 名敌对干员', tier: 'silver',
    check: (_m, p) => p.stats.kills >= 10, progress: (_m, p) => [Math.min(10, p.stats.kills), 10] },
  { id: 'gray_hunter', name: '灰岸猎手', desc: '累计击杀 30 名敌对干员', tier: 'gold',
    check: (_m, p) => p.stats.kills >= 30, progress: (_m, p) => [Math.min(30, p.stats.kills), 30] },
  { id: 'scavenger', name: '满载而归', desc: '单局带出估值达到 ₽80,000', tier: 'silver',
    check: (m) => m.bestLootValue >= 80000, progress: (m) => [Math.min(80000, m.bestLootValue), 80000] },
  { id: 'tycoon', name: '港口巨贾', desc: '单局带出估值达到 ₽250,000', tier: 'gold',
    check: (m) => m.bestLootValue >= 250000, progress: (m) => [Math.min(250000, m.bestLootValue), 250000] },
  { id: 'red_key', name: '档案破译', desc: '持海关红卡权限成功撤离 1 次', tier: 'gold',
    check: (m) => m.redRoomExtractions >= 1, progress: (m) => [Math.min(1, m.redRoomExtractions), 1] },
  { id: 'untouched', name: '毫发无伤', desc: '零受伤成功撤离 1 次', tier: 'silver',
    check: (m) => m.flawlessExtractions >= 1, progress: (m) => [Math.min(1, m.flawlessExtractions), 1] },
  { id: 'streak3', name: '连战连捷', desc: '连续 3 次成功撤离', tier: 'silver',
    check: (m) => m.bestStreak >= 3, progress: (m) => [Math.min(3, m.bestStreak), 3] },
  { id: 'survivor', name: '灰潮余烬', desc: '累计行动 10 次', tier: 'bronze',
    check: (_m, p) => p.stats.raids >= 10, progress: (_m, p) => [Math.min(10, p.stats.raids), 10] },
]

export const CARD_DEFS: CardDef[] = [
  { id: 'card_glimmer', name: '微光回收队 · 制式', desc: '雾港市封锁区通行名片，灰绿色暗纹压印。',
    unlockText: '默认解锁', accent: '#18d68c', unlock: () => true },
  { id: 'card_quay', name: '旧港夜航', desc: '带有岸桥剪影与潮汐坐标的旧港区限定名片。',
    unlockText: '成功撤离 3 次解锁', accent: '#6ee7b7', unlock: (_m, p) => p.stats.extractions >= 3 },
  { id: 'card_ashcoast', name: '灰岸密档', desc: '灰岸生物内部流转的加密名片，金边三角压纹。',
    unlockText: '累计击杀 10 人解锁', accent: '#e8bc5a', unlock: (_m, p) => p.stats.kills >= 10 },
  { id: 'card_legend', name: '临渊通行', desc: '仅有极少数干员携出灰区的金色铭牌。',
    unlockText: '段位达到「灰岸精英」解锁', accent: '#ffdf9a', unlock: (m) => rankOf(m).index >= 4 },
]

export const OPERATORS: OperatorDef[] = [
  {
    id: 'op_lan', name: '岚', codename: 'GLIMMER-01', role: '微光回收队 · 前锋侦察',
    bio: '雾港市旧港区出生，灰潮爆发前是港务局航道调度员。熟悉每一条集装箱巷道与排水暗渠，灰潮后加入微光回收队，专责高风险封锁区渗透与货物回收。',
    trait: '巷道熟图：对集装箱区与旧仓库区的路线辨识度极高',
    accent: '#18d68c', unlockText: '默认解锁', unlock: () => true,
  },
  {
    id: 'op_zhou', name: '舟', codename: 'GLIMMER-04', role: '微光回收队 · 破拆工程',
    bio: '北岸重工前结构工程师，擅长处理海关锁柜与隔离舱机械锁，常携带改装工具组深入红卡档案室。',
    trait: '机械精通：长搜容器与锁柜处置效率更高',
    accent: '#e8bc5a', unlockText: '累计撤离 3 次解锁', unlock: (_m, p) => p.stats.extractions >= 3,
  },
  {
    id: 'op_yan', name: '砚', codename: 'GLIMMER-09', role: '深潮能源 · 联络干员',
    bio: '深潮能源派驻的灰潮观测员，负责记录航道辐射与灰岸生物活动，偶尔与回收队共享撤离情报。',
    trait: '潮汐预判：对码头与海面撤离窗口有额外情报',
    accent: '#7fd6e8', unlockText: '累计击杀 10 人解锁', unlock: (_m, p) => p.stats.kills >= 10,
  },
]

export const QUICK_KITS: QuickKitDef[] = [
  { id: 'kit_assault', name: '突击配装', desc: 'M4A1 + 6B23 + FAST，正面推进标准套装。',
    primary: 'wpn_m4a1', secondary: 'wpn_g17', armor: 'armor_6b23', helmet: 'helmet_fast', backpack: 'pack_assault',
    ammo: 'ammo_556_a1', meds: ['med_ifak', 'med_bandage', 'med_pain'] },
  { id: 'kit_scout', name: '轻装跑刀', desc: 'MP5 + PACA + 斜挎包，低负重快速搜刮。',
    primary: 'wpn_mp5', secondary: 'wpn_g17', armor: 'armor_paca', helmet: 'helmet_ssh68', backpack: 'pack_sling',
    ammo: 'ammo_9_ap', meds: ['med_bandage', 'med_ifak'] },
  { id: 'kit_heavy', name: '重装清仓', desc: 'AK-74N + 6B45 + 野战包，高防护大容量。',
    primary: 'wpn_ak74', secondary: 'wpn_g17', armor: 'armor_zhuk', helmet: 'helmet_fast', backpack: 'pack_field',
    ammo: 'ammo_545_bp', meds: ['med_salewa', 'med_cms', 'med_pain'] },
  { id: 'kit_marksman', name: '岸线狙击', desc: '莫辛纳甘 + 6B23 + 突击包，远距压制。',
    primary: 'wpn_mosin', secondary: 'wpn_mp5', armor: 'armor_6b23', helmet: 'helmet_ssh68', backpack: 'pack_assault',
    ammo: 'ammo_762_snb', meds: ['med_ifak', 'med_bandage'] },
]

export function defaultMeta(): MetaState {
  return {
    operatorId: 'op_lan',
    cardId: 'card_glimmer',
    rankScore: 0,
    medals: [],
    bestLootValue: 0,
    totalDamage: 0,
    redRoomExtractions: 0,
    flawlessExtractions: 0,
    streak: 0,
    bestStreak: 0,
    kitId: 'kit_assault',
    kitNames: QUICK_KITS.map((k) => k.name),
  }
}

export function loadMeta(): MetaState {
  try {
    const raw = localStorage.getItem(META_KEY)
    if (!raw) return defaultMeta()
    const parsed = JSON.parse(raw) as Partial<MetaState>
    const d = defaultMeta()
    return {
      ...d, ...parsed,
      medals: Array.isArray(parsed.medals) ? parsed.medals.filter((x) => typeof x === 'string') : d.medals,
      kitNames: Array.isArray(parsed.kitNames) && parsed.kitNames.length === QUICK_KITS.length
        ? parsed.kitNames.map(String) : d.kitNames,
    }
  } catch {
    return defaultMeta()
  }
}

export function saveMeta(m: MetaState): void {
  try { localStorage.setItem(META_KEY, JSON.stringify(m)) } catch { /* 忽略存储不可用 */ }
}

export function resetMeta(): MetaState {
  const m = defaultMeta()
  saveMeta(m)
  return m
}

export function rankOf(m: MetaState): { index: number; tier: RankTier; next: RankTier | null; progress: number } {
  let index = 0
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (m.rankScore >= RANK_TIERS[i]!.minScore) index = i
  }
  const tier = RANK_TIERS[index]!
  const next = RANK_TIERS[index + 1] ?? null
  const progress = next
    ? Math.max(0, Math.min(1, (m.rankScore - tier.minScore) / (next.minScore - tier.minScore)))
    : 1
  return { index, tier, next, progress }
}

export function unlockedMedals(m: MetaState, p: ProfileData): MedalDef[] {
  return MEDAL_DEFS.filter((d) => d.check(m, p))
}

/** 按真实战绩与最近一局结果刷新勋章 / 段位 / 名片 / 干员解锁 */
export function syncMetaWithProfile(
  m: MetaState,
  p: ProfileData,
  lastRaid?: LastRaidResult,
): { state: MetaState; newMedals: string[] } {
  const next: MetaState = { ...m, medals: [...m.medals] }
  if (lastRaid) {
    next.bestLootValue = Math.max(next.bestLootValue, lastRaid.lootValue)
    next.totalDamage += lastRaid.damageDealt
    if (lastRaid.success) {
      next.streak += 1
      next.bestStreak = Math.max(next.bestStreak, next.streak)
      next.rankScore += 40 + lastRaid.kills * 18 + Math.round(lastRaid.lootValue / 2200)
      if (lastRaid.redCard) next.redRoomExtractions += 1
      if (lastRaid.damageDealt === 0) next.flawlessExtractions += 1
    } else {
      next.streak = 0
      next.rankScore = Math.max(0, next.rankScore - 15)
    }
  }
  const newMedals: string[] = []
  for (const d of MEDAL_DEFS) {
    if (d.check(next, p) && !next.medals.includes(d.id)) {
      next.medals.push(d.id)
      newMedals.push(d.name)
    }
  }
  if (!CARD_DEFS.find((c) => c.id === next.cardId)?.unlock(next, p)) next.cardId = 'card_glimmer'
  if (!OPERATORS.find((o) => o.id === next.operatorId)?.unlock(next, p)) next.operatorId = 'op_lan'
  saveMeta(next)
  return { state: next, newMedals }
}

/** 套用快捷配装：卸下当前装备并优先从仓库取预设物品；缺失时补发基础装备 */
export function applyQuickKit(profile: ProfileData, kit: QuickKitDef): ProfileData {
  let cur = cloneProfile(profile)
  for (const slot of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
    if (cur.loadout[slot]) cur = unequipToStash(cur, slot).profile
  }
  for (const [slot, itemId] of [
    ['backpack', kit.backpack], ['armor', kit.armor], ['helmet', kit.helmet],
    ['primary', kit.primary], ['secondary', kit.secondary],
  ] as const) {
    if (!cur.stash.items.some((i) => i.itemId === itemId)) {
      cur.stash.items.push({
        uid: `kit-${itemId}-${Date.now()}-${slot}`, itemId, x: 0, y: 0, rotated: false, count: 1,
      })
    }
    const found = cur.stash.items.find((i) => i.itemId === itemId)
    if (found) cur = equipFromStash(cur, found.uid, slot).profile
  }
  const main = cur.loadout.primary ?? cur.loadout.secondary
  if (main) {
    const def = getItemDef(main.itemId)
    if (def.weapon) main.ammoLoaded = def.weapon.magazine
  }
  // 弹药与医疗：优先从仓库转移，缺货则直接补进背包/口袋
  for (const [itemId, count] of [[kit.ammo, 30], ...kit.meds.map((id) => [id, 1] as const)] as [string, number][]) {
    const fromStash = cur.stash.items.find((i) => i.itemId === itemId)
    if (fromStash) {
      const dest = cur.loadout.bag.width > 0 ? 'bag' : 'pockets'
      const r = moveStashItemToLoadout(cur, fromStash.uid, dest)
      if (r.ok) { cur = r.profile; continue }
    }
    const dest = cur.loadout.bag.width > 0 ? cur.loadout.bag : cur.loadout.pockets
    const added = autoAdd(dest, { itemId, count }, `kit-${itemId}`)
    cur = { ...cur, loadout: { ...cur.loadout, [dest === cur.loadout.bag ? 'bag' : 'pockets']: added.grid } }
  }
  return cur
}
