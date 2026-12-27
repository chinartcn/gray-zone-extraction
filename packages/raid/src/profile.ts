import type { ExtractionResult, SaveSnapshot } from '@gray-zone/contracts'
import {
  autoAdd,
  canPlaceAt,
  cloneItem,
  countInGrid,
  createLoadout,
  equipFromGrid,
  type GridContainer,
  type GridItem,
  type Loadout,
  makeGrid,
  type NewItemSpec,
  replaceCarryGrids,
  resizeLoadoutBag,
  transferItem,
  unequipToGrid,
} from '@gray-zone/inventory'
import { getItemDef, tryGetItemDef, TRADER_STOCK } from '@gray-zone/items'
import type { RaidState } from './types.js'

export const SAVE_VERSION = 1
export const STASH_WIDTH = 10
export const STASH_HEIGHT = 24

export interface ProfileStats {
  raids: number
  extractions: number
  kills: number
  totalLootValue: number
}

export interface ProfileData {
  money: number
  stash: GridContainer
  loadout: Loadout
  stats: ProfileStats
}

export function cloneLoadout(lo: Loadout): Loadout {
  return JSON.parse(JSON.stringify(lo)) as Loadout
}

export function cloneProfile(p: ProfileData): ProfileData {
  return JSON.parse(JSON.stringify(p)) as ProfileData
}

export function makeLoadoutItem(itemId: string, extra?: Partial<GridItem>): GridItem {
  const def = getItemDef(itemId)
  const it: GridItem = { uid: `init-${itemId}-${Math.abs(hashStr(itemId))}`, itemId, x: 0, y: 0, rotated: false, count: 1 }
  if (def.weapon) {
    it.ammoLoaded = def.weapon.magazine
    it.ammoItemId = def.weapon.calibre
  }
  if (def.protection) it.durability = def.protection.maxDurability
  return { ...it, ...extra }
}

function hashStr(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0
  return h
}

export function createDefaultProfile(): ProfileData {
  let loadout = createLoadout()
  const mp5 = makeLoadoutItem('wpn_mp5', { ammoItemId: 'ammo_9_fmj', ammoLoaded: 30 })
  loadout.primary = mp5
  loadout.armor = makeLoadoutItem('armor_paca')
  const starterPack = getItemDef('pack_assault')
  loadout.backpack = makeLoadoutItem('pack_assault')
  loadout.bag = makeGrid(starterPack.backpack!.gridWidth, starterPack.backpack!.gridHeight)
  loadout.pockets = autoAdd(loadout.pockets, { itemId: 'ammo_9_fmj', count: 60 }, 'init-p-am').grid
  loadout.pockets = autoAdd(loadout.pockets, { itemId: 'med_bandage', count: 2 }, 'init-p-bd').grid
  loadout.bag = autoAdd(loadout.bag, { itemId: 'med_ifak', count: 1 }, 'init-b-med').grid
  loadout.bag = autoAdd(loadout.bag, { itemId: 'ammo_9_fmj', count: 30 }, 'init-b-am').grid

  let stash = makeGrid(STASH_WIDTH, STASH_HEIGHT)
  const starterStash: NewItemSpec[] = [
    { itemId: 'wpn_ak74', ammoLoaded: 30, ammoItemId: 'ammo_545_ps' },
    { itemId: 'wpn_mosin', ammoLoaded: 5, ammoItemId: 'ammo_762_lps' },
    { itemId: 'helmet_ssh68', durability: 35 },
    { itemId: 'pack_assault' },
    { itemId: 'ammo_545_ps', count: 60 },
    { itemId: 'ammo_762_lps', count: 30 },
    { itemId: 'ammo_9_fmj', count: 60 },
    { itemId: 'med_ifak', count: 2 },
    { itemId: 'med_bandage', count: 3 },
    { itemId: 'med_pain', count: 2 },
    { itemId: 'key_customs' },
  ]
  starterStash.forEach((spec, i) => {
    stash = autoAdd(stash, spec, `stash-init-${i}`).grid
  })

  return {
    money: 350000,
    stash,
    loadout,
    stats: { raids: 0, extractions: 0, kills: 0, totalLootValue: 0 },
  }
}

// ─── 交易系统 ─────────────────────────────────────────────────────────────

export function buyUnitPrice(itemId: string): number {
  return getItemDef(itemId).baseValue
}

export function sellUnitPrice(item: GridItem): number {
  const def = getItemDef(item.itemId)
  let mult = 0.85
  if (def.protection && item.durability !== undefined) {
    mult *= 0.5 + 0.5 * (item.durability / def.protection.maxDurability)
  }
  return Math.max(1, Math.round(def.baseValue * mult)) * item.count
}

export function buyFromTrader(profile: ProfileData, itemId: string, qty: number): { profile: ProfileData; ok: boolean; message: string } {
  if (!TRADER_STOCK.includes(itemId)) return { profile, ok: false, message: '商人不出售该物品' }
  const def = tryGetItemDef(itemId)
  if (!def || qty <= 0) return { profile, ok: false, message: '数量非法' }
  const totalCost = buyUnitPrice(itemId) * qty
  if (profile.money < totalCost) return { profile, ok: false, message: `资金不足（需要 ₽${totalCost.toLocaleString()}）` }
  const spec: NewItemSpec = { itemId, count: qty }
  if (def.weapon) {
    // 新枪配一盒基础口径弹药入袋由玩家自理，枪膛给半匣方便验枪？统一满匣
    spec.ammoLoaded = def.weapon.magazine
    spec.ammoItemId = undefined
  }
  const added = autoAdd(profile.stash, spec, `buy-${itemId}-${profile.money}-${profile.stash.items.length}`)
  if (added.added < qty) return { profile, ok: false, message: '仓库空间不足，无法购入' }
  const next = cloneProfile(profile)
  next.money -= totalCost
  next.stash = added.grid
  return { profile: next, ok: true, message: `已购入 ${def.name} x${qty}，已放入仓库` }
}

export function sellStashItem(profile: ProfileData, uid: string): { profile: ProfileData; ok: boolean; earned: number; message: string } {
  const idx = profile.stash.items.findIndex((i) => i.uid === uid)
  if (idx < 0) return { profile, ok: false, earned: 0, message: '未找到该物品' }
  const it = profile.stash.items[idx]!
  const earned = sellUnitPrice(it)
  const next = cloneProfile(profile)
  next.stash = { ...next.stash, items: next.stash.items.filter((i) => i.uid !== uid) }
  next.money += earned
  return { profile: next, ok: true, earned, message: `出售 ${getItemDef(it.itemId).name}，获得 ₽${earned.toLocaleString()}` }
}

export function sellAllValuablesInStash(profile: ProfileData): { profile: ProfileData; earned: number; soldCount: number } {
  const next = cloneProfile(profile)
  let earned = 0
  let sold = 0
  const kept: GridItem[] = []
  for (const it of next.stash.items) {
    const cat = getItemDef(it.itemId).category
    if (cat === 'valuable') {
      earned += sellUnitPrice(it)
      sold++
    } else {
      kept.push(it)
    }
  }
  next.stash = { ...next.stash, items: kept }
  next.money += earned
  return { profile: next, earned, soldCount: sold }
}

/** 仓库与身上装备/背包格之间的整理操作 */
export function equipFromStash(profile: ProfileData, uid: string, slot: 'primary' | 'secondary' | 'armor' | 'helmet' | 'backpack'): { profile: ProfileData; ok: boolean } {
  const res = equipFromGrid(profile.loadout, profile.stash, uid, slot)
  if (!res.ok) return { profile, ok: false }
  const next = cloneProfile(profile)
  next.loadout = res.loadout
  next.stash = res.grid
  return { profile: next, ok: true }
}

export function unequipToStash(profile: ProfileData, slot: 'primary' | 'secondary' | 'armor' | 'helmet' | 'backpack'): { profile: ProfileData; ok: boolean } {
  // 卸背包前先把包里的物品尽量倒回仓库
  let lo = cloneLoadout(profile.loadout)
  let stash = { ...profile.stash, items: profile.stash.items.map(cloneItem) }
  if (slot === 'backpack' && lo.bag.items.length > 0) {
    const keepItems: GridItem[] = []
    for (const it of lo.bag.items) {
      const moved = transferItem(lo.bag, stash, it.uid, 'auto', 'bag2stash')
      if (moved.ok) {
        lo.bag = moved.src
        stash = moved.dst
      } else {
        keepItems.push(it)
      }
    }
    if (keepItems.length > 0) return { profile, ok: false }
    lo.bag.items = []
  }
  const res = unequipToGrid(lo, slot, stash, 'uneq-stash')
  if (!res.ok) return { profile, ok: false }
  const next = cloneProfile(profile)
  next.loadout = res.loadout
  next.stash = res.grid
  return { profile: next, ok: true }
}

export function moveStashItemToLoadout(profile: ProfileData, uid: string, dest: 'pockets' | 'bag' | 'secure'): { profile: ProfileData; ok: boolean } {
  if (dest === 'bag' && (profile.loadout.bag.width === 0 || profile.loadout.bag.height === 0)) return { profile, ok: false }
  const res = transferItem(profile.stash, profile.loadout[dest], uid, 'auto', 's2l')
  if (!res.ok) return { profile, ok: false }
  const next = cloneProfile(profile)
  next.stash = res.src
  next.loadout = { ...next.loadout, [dest]: res.dst }
  return { profile: next, ok: true }
}

export function moveLoadoutGridItemToStash(profile: ProfileData, gridKey: 'pockets' | 'bag' | 'secure', uid: string): { profile: ProfileData; ok: boolean } {
  const res = transferItem(profile.loadout[gridKey], profile.stash, uid, 'auto', 'l2s')
  if (!res.ok) return { profile, ok: false }
  const next = cloneProfile(profile)
  next.stash = res.dst
  next.loadout = { ...next.loadout, [gridKey]: res.src }
  return { profile: next, ok: true }
}

/** 一键战备：自动从仓库挑最好的枪/甲/头/包穿到身上，塞备弹和药品进口袋与背包 */
export function autoKitFromStash(profile: ProfileData): { profile: ProfileData; message: string } {
  let cur = cloneProfile(profile)
  // 先卸下现有装备回仓库（若卸不下就算了）
  for (const slot of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
    const r = unequipToStash(cur, slot)
    if (r.ok) cur = r.profile
  }

  const tryBest = (slot: 'primary' | 'secondary' | 'armor' | 'helmet' | 'backpack', score: (id: string) => number): boolean => {
    const candidates = cur.stash.items
      .filter((it) => {
        const d = getItemDef(it.itemId)
        if (slot === 'primary' || slot === 'secondary') return d.category === 'weapon' && score(it.itemId) > 0
        if (slot === 'armor') return d.category === 'armor'
        if (slot === 'helmet') return d.category === 'helmet'
        return d.category === 'backpack'
      })
      .sort((a, b) => score(b.itemId) - score(a.itemId))
    for (const c of candidates) {
      const r = equipFromStash(cur, c.uid, slot)
      if (r.ok) {
        cur = r.profile
        return true
      }
    }
    return false
  }

  tryBest('backpack', (id) => (getItemDef(id).backpack?.gridWidth ?? 0) * (getItemDef(id).backpack?.gridHeight ?? 0))
  tryBest('primary', (id) => getItemDef(id).baseValue)
  tryBest('secondary', (id) => (getItemDef(id).width <= 2 ? getItemDef(id).baseValue : 0))
  tryBest('armor', (id) => (getItemDef(id).protection?.armorClass ?? 0) * 100 + (getItemDef(id).protection?.maxDurability ?? 0))
  tryBest('helmet', (id) => (getItemDef(id).protection?.armorClass ?? 0) * 100 + (getItemDef(id).protection?.maxDurability ?? 0))

  const mainW = cur.loadout.primary ?? cur.loadout.secondary
  if (mainW) {
    const calibre = getItemDef(mainW.itemId).weapon!.calibre
    // 满弹匣
    mainW.ammoLoaded = getItemDef(mainW.itemId).weapon!.magazine
    const ammoStacks = cur.stash.items
      .filter((i) => getItemDef(i.itemId).ammo?.calibre === calibre)
      .sort((a, b) => (getItemDef(b.itemId).ammo?.penetration ?? 0) - (getItemDef(a.itemId).ammo?.penetration ?? 0))
    let ammoAdded = 0
    for (const st of ammoStacks) {
      const r = moveStashItemToLoadout(cur, st.uid, 'pockets')
      if (r.ok) {
        cur = r.profile
        ammoAdded++
        if (ammoAdded >= 2) break
      }
    }
    mainW.ammoItemId = ammoStacks[0]?.itemId ?? ammoStacks[0]?.itemId
    if (mainW.ammoItemId === undefined) {
      // 穿在枪上的弹种设为其口径基础弹，方便换弹识别
      const baseAmmo = cur.loadout.pockets.items.find((i) => getItemDef(i.itemId).ammo?.calibre === calibre)
      mainW.ammoItemId = baseAmmo?.itemId
    }
  }
  // 医疗品：急救包/绷带
  let meds = 0
  for (const uid of cur.stash.items.filter((i) => getItemDef(i.itemId).category === 'meds').map((i) => i.uid)) {
    const target = meds < 2 ? 'pockets' : cur.loadout.bag.width > 0 ? 'bag' : 'pockets'
    const r = moveStashItemToLoadout(cur, uid, target)
    if (r.ok) {
      cur = r.profile
      meds++
      if (meds >= 4) break
    }
  }
  cur.loadout = resizeLoadoutBag(cur.loadout)
  return { profile: cur, message: '已根据仓库装备完成一键配装（枪、甲、头、包、备弹、药品）' }
}

/** 破产救济：没有枪且存款过低时发放基础 MP5 + 弹药，杜绝卡死 */
export function ensureNotSoftlocked(profile: ProfileData): { profile: ProfileData; granted: boolean } {
  const hasAnyWeapon =
    profile.loadout.primary !== null ||
    profile.loadout.secondary !== null ||
    profile.stash.items.some((i) => getItemDef(i.itemId).category === 'weapon')
  if (hasAnyWeapon || profile.money >= 25000) return { profile, granted: false }
  const next = cloneProfile(profile)
  next.money += 15000
  next.loadout.primary = makeLoadoutItem('wpn_mp5', { uid: `relief-mp5-${profile.stats.raids}`, ammoLoaded: 30, ammoItemId: 'ammo_9_fmj' })
  next.loadout.pockets = autoAdd(next.loadout.pockets, { itemId: 'ammo_9_fmj', count: 60 }, 'relief-am').grid
  next.loadout.pockets = autoAdd(next.loadout.pockets, { itemId: 'med_bandage', count: 2 }, 'relief-bd').grid
  if (!next.loadout.armor) next.loadout.armor = makeLoadoutItem('armor_paca', { uid: `relief-armor-${profile.stats.raids}` })
  return { profile: next, granted: true }
}

export interface RaidSettlementSummary {
  result: ExtractionResult
  status: RaidState['status']
  kills: number
  damageDealt: number
  shotsFired: number
  extractedLootValue: number
  lostValueEstimate: number
  notes: string[]
}

/** 对局结束后把玩家身上物资与统计写回档案（装备原样保留或按阵亡丢失，安全箱始终带回） */
export function applyRaidToProfile(profile: ProfileData, state: RaidState): { profile: ProfileData; summary: RaidSettlementSummary } {
  const next = cloneProfile(profile)
  const notes: string[] = []
  const raidLo = state.player.loadout
  const result: ExtractionResult = state.result ?? { raidId: state.raidId, success: false, carriedOut: [], lost: [] }

  next.stats.raids += 1
  next.stats.kills += state.stats.kills

  let extractedLootValue = 0
  let lostValueEstimate = 0

  if (result.success) {
    next.stats.extractions += 1
    extractedLootValue =
      raidLo.bag.items.reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0) +
      raidLo.pockets.items.reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0)
    next.stats.totalLootValue += extractedLootValue
    next.loadout = cloneLoadout(raidLo)
    notes.push('成功撤离！携带的装备与搜刮所得已全部带回。')
  } else {
    lostValueEstimate = raidLo.pockets.items.concat(raidLo.bag.items).reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0)
    // 只保留安全箱及其中物品
    const fresh = createLoadout()
    fresh.secure = JSON.parse(JSON.stringify(raidLo.secure)) as GridContainer
    next.loadout = fresh
    notes.push(result.success ? '' : state.status === 'mia' ? '行动超时未撤离（MIA），遗失了除安全箱外的所有携带物资。' : '你在行动中被击杀（KIA），遗失了除安全箱外的装备与物资。')
  }

  const safe = ensureNotSoftlocked(next)
  if (safe.granted) notes.push('藏身处发放了低保救济物资（MP5 + 弹药 + 软甲）。')

  return {
    profile: safe.profile,
    summary: {
      result,
      status: state.status,
      kills: state.stats.kills,
      damageDealt: Math.round(state.stats.damageDealt),
      shotsFired: state.stats.shotsFired,
      extractedLootValue,
      lostValueEstimate,
      notes,
    },
  }
}

/** 将身上所有非安全箱物品一键存入仓库（放不下则留在身上） */
export function stowLoadoutToStash(profile: ProfileData): { profile: ProfileData; movedCount: number } {
  let cur = cloneProfile(profile)
  let moved = 0
  for (const slot of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as const) {
    if (!cur.loadout[slot]) continue
    if (slot === 'backpack' && cur.loadout.bag.items.length > 0) {
      // 先把包里的东西倒回仓库
      const r = unequipToStash(cur, 'backpack')
      if (r.ok) {
        cur = r.profile
        moved++
      }
      continue
    }
    const r = unequipToStash(cur, slot)
    if (r.ok) {
      cur = r.profile
      moved++
    }
  }
  for (const g of ['bag', 'pockets'] as const) {
    for (const uid of [...cur.loadout[g].items.map((i) => i.uid)]) {
      const r = moveLoadoutGridItemToStash(cur, g, uid)
      if (r.ok) moved++
    }
  }
  void replaceCarryGrids
  void countInGrid
  return { profile: cur, movedCount: moved }
}

// ─── SaveSnapshot 序列化与严格校验 ─────────────────────────────────────────

export function profileToSnapshot(profile: ProfileData, seed: string, raidId?: string): SaveSnapshot {
  return {
    version: SAVE_VERSION,
    seed,
    ...(raidId ? { raidId } : {}),
    data: cloneProfile(profile),
  }
}

function sanitizeGrid(input: unknown, width: number, height: number): GridContainer {
  const grid = makeGrid(width, height)
  if (!input || typeof input !== 'object') return grid
  const rawItems = (input as { items?: unknown }).items
  if (!Array.isArray(rawItems)) return grid
  let n = 0
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Partial<GridItem>
    if (typeof r.itemId !== 'string' || !tryGetItemDef(r.itemId)) continue
    if (typeof r.x !== 'number' || typeof r.y !== 'number') continue
    const rotated = Boolean(r.rotated)
    if (!canPlaceAt(grid, r.itemId, r.x, r.y, rotated)) continue
    const def = getItemDef(r.itemId)
    const count = typeof r.count === 'number' && Number.isFinite(r.count) ? Math.max(1, Math.min(def.stackMax, Math.floor(r.count))) : 1
    const item: GridItem = {
      uid: typeof r.uid === 'string' && r.uid ? r.uid : `restored-${n++}`,
      itemId: r.itemId,
      x: r.x,
      y: r.y,
      rotated,
      count,
    }
    if (def.protection) item.durability = typeof r.durability === 'number' ? Math.max(0, Math.min(def.protection.maxDurability, r.durability)) : def.protection.maxDurability
    if (def.weapon) {
      item.ammoLoaded = typeof r.ammoLoaded === 'number' ? Math.max(0, Math.min(def.weapon.magazine, Math.floor(r.ammoLoaded))) : 0
      item.ammoItemId = typeof r.ammoItemId === 'string' && !!tryGetItemDef(r.ammoItemId) ? r.ammoItemId : undefined
      if (item.ammoItemId && getItemDef(item.ammoItemId).ammo?.calibre !== def.weapon.calibre) item.ammoItemId = undefined
    }
    grid.items.push(item)
  }
  return grid
}

function sanitizeEquipSlot(item: unknown, allowedCategories: string[]): GridItem | null {
  if (!item || typeof item !== 'object') return null
  const r = item as Partial<GridItem>
  if (typeof r.itemId !== 'string' || !tryGetItemDef(r.itemId)) return null
  const def = getItemDef(r.itemId)
  if (!allowedCategories.includes(def.category)) return null
  const clean = sanitizeGrid({ items: [{ ...r, x: 0, y: 0, rotated: false, count: 1 }] }, 12, 12)
  return clean.items[0] ?? null
}

export function snapshotToProfile(snap: unknown): ProfileData | null {
  if (!snap || typeof snap !== 'object') return null
  const s = snap as Partial<SaveSnapshot>
  if (typeof s.version !== 'number' || s.version > SAVE_VERSION || s.version < 1) return null
  if (!s.data || typeof s.data !== 'object') return null
  const d = s.data as Partial<ProfileData>
  if (typeof d.money !== 'number' || !Number.isFinite(d.money)) return null

  const base = createLoadout()
  const rawLo = (d.loadout ?? {}) as Partial<Loadout>
  base.primary = sanitizeEquipSlot(rawLo.primary, ['weapon'])
  base.secondary = sanitizeEquipSlot(rawLo.secondary, ['weapon'])
  base.armor = sanitizeEquipSlot(rawLo.armor, ['armor'])
  base.helmet = sanitizeEquipSlot(rawLo.helmet, ['helmet'])
  base.backpack = sanitizeEquipSlot(rawLo.backpack, ['backpack'])
  base.secure = sanitizeGrid(rawLo.secure, 2, 2)
  base.pockets = sanitizeGrid(rawLo.pockets, 4, 2)
  base.bag = resizeLoadoutBag({ ...base, bag: sanitizeGrid(rawLo.bag, 6, 5) }).bag
  // 如果背包较小，上面 resize 仅过滤宽高；对网格再做一次严格无重叠重建
  base.bag = sanitizeGrid({ items: base.bag.items }, base.bag.width, base.bag.height)

  const rawStash = (d.stash ?? {}) as Partial<GridContainer>
  const stash = sanitizeGrid(rawStash, STASH_WIDTH, STASH_HEIGHT)
  const stats = d.stats ?? { raids: 0, extractions: 0, kills: 0, totalLootValue: 0 }
  return {
    money: Math.max(0, Math.round(d.money)),
    stash,
    loadout: base,
    stats: {
      raids: typeof stats.raids === 'number' ? stats.raids : 0,
      extractions: typeof stats.extractions === 'number' ? stats.extractions : 0,
      kills: typeof stats.kills === 'number' ? stats.kills : 0,
      totalLootValue: typeof stats.totalLootValue === 'number' ? stats.totalLootValue : 0,
    },
  }
}
