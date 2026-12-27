import { getItemDef, tryGetItemDef, type MedSpec } from '@gray-zone/items'
import { autoAdd, removeFromGrid, resizeLoadoutBag, slotAccepts, transferItem, type EquipSlot, type GridContainer, type GridItem, type Loadout } from '@gray-zone/inventory'

export type CarryGridKey = 'bag' | 'pockets' | 'secure'

export interface OpResult {
  loadout: Loadout
  ok: boolean
  message: string
}

function putIntoAnyGrid(lo: Loadout, item: GridItem, preferred: CarryGridKey[] = ['bag', 'pockets', 'secure']): { loadout: Loadout; ok: boolean } {
  for (const key of preferred) {
    const g = lo[key]
    if (key === 'bag' && (g.width === 0 || g.height === 0)) continue
    const res = autoAdd(g, { itemId: item.itemId, count: item.count, ...(item.durability !== undefined ? { durability: item.durability } : {}), ...(item.ammoLoaded !== undefined ? { ammoLoaded: item.ammoLoaded } : {}), ...(item.ammoItemId ? { ammoItemId: item.ammoItemId } : {}) }, `mv-${item.uid}`)
    if (res.added >= item.count) {
      return { loadout: { ...lo, [key]: res.grid }, ok: true }
    }
  }
  return { loadout: lo, ok: false }
}

export function bestEquipSlot(itemId: string, lo: Loadout): EquipSlot | null {
  const cat = tryGetItemDef(itemId)?.category
  if (cat === 'weapon') {
    if (!lo.primary) return 'primary'
    if (!lo.secondary) return 'secondary'
    return 'primary'
  }
  if (cat === 'armor') return 'armor'
  if (cat === 'helmet') return 'helmet'
  if (cat === 'backpack') return 'backpack'
  return null
}

/** 局内从携带网格装备武器/甲/头/包，旧装备优先放回背包 -> 口袋 -> 安全箱 */
export function equipCarriedItem(lo: Loadout, gridKey: CarryGridKey, uid: string): OpResult {
  const srcGrid = lo[gridKey]
  const item = srcGrid.items.find((i) => i.uid === uid)
  if (!item) return { loadout: lo, ok: false, message: '未找到该物品' }
  const slot = bestEquipSlot(item.itemId, lo)
  if (!slot || !slotAccepts(slot, item.itemId)) return { loadout: lo, ok: false, message: '该物品不可装备' }

  const removed = removeFromGrid(srcGrid, uid)
  let working: Loadout = { ...lo, [gridKey]: removed.grid }
  if (slot === 'backpack' && lo.bag.items.length > 0) {
    // 换包：若旧包内物品无法全部放入新包尺寸则拒绝
    const nextPackDef = getItemDef(item.itemId).backpack!
    for (const bi of lo.bag.items) {
      const def = getItemDef(bi.itemId)
      const bw = bi.rotated ? def.height : def.width
      const bh = bi.rotated ? def.width : def.height
      if (bi.x + bw > nextPackDef.gridWidth || bi.y + bh > nextPackDef.gridHeight) {
        return { loadout: lo, ok: false, message: '新背包容量装不下当前背包内全部物品' }
      }
    }
  }
  const prev = working[slot]
  if (prev) {
    const placed = putIntoAnyGrid(working, prev, ['bag', 'pockets', 'secure'])
    if (!placed.ok) return { loadout: lo, ok: false, message: '背包与口袋空间不足，放不下换下的旧装备' }
    working = placed.loadout
  }
  working = { ...working, [slot]: { ...item, x: 0, y: 0, rotated: false } }
  if (slot === 'backpack') working = resizeLoadoutBag(working)
  return { loadout: working, ok: true, message: `已装备 ${getItemDef(item.itemId).name}` }
}

/** 卸下装备栏到携带网格 */
export function unequipSlot(lo: Loadout, slot: EquipSlot): OpResult {
  const cur = lo[slot]
  if (!cur) return { loadout: lo, ok: false, message: '该栏位为空' }
  if (slot === 'backpack' && lo.bag.items.length > 0) {
    return { loadout: lo, ok: false, message: '请先清空背包内的物品再卸下背包' }
  }
  const after: Loadout = { ...lo, [slot]: null }
  const placed = putIntoAnyGrid(after, cur, ['bag', 'pockets', 'secure'])
  if (!placed.ok) return { loadout: lo, ok: false, message: '携带空间不足，无法卸下' }
  return { loadout: resizeLoadoutBag(placed.loadout), ok: true, message: `已卸下 ${getItemDef(cur.itemId).name}` }
}

/** 在 bag / pockets / secure 之间转移物品（把贵重品放安全箱等） */
export function moveBetweenCarryGrids(lo: Loadout, from: CarryGridKey, to: CarryGridKey, uid: string): OpResult {
  if (from === to) return { loadout: lo, ok: false, message: '已在同一容器中' }
  const res = transferItem(lo[from], lo[to], uid, 'auto', 'mv')
  if (!res.ok) return { loadout: lo, ok: false, message: '目标容器空间不足' }
  return { loadout: { ...lo, [from]: res.src, [to]: res.dst }, ok: true, message: '已移动' }
}

export function findCarriedGridOf(lo: Loadout, uid: string): { key: CarryGridKey; grid: GridContainer } | null {
  for (const key of ['bag', 'pockets', 'secure'] as const) {
    if (lo[key].items.some((i) => i.uid === uid)) return { key, grid: lo[key] }
  }
  return null
}

export function removeCarriedItem(lo: Loadout, gridKey: CarryGridKey, uid: string): Loadout {
  const r = removeFromGrid(lo[gridKey], uid)
  return { ...lo, [gridKey]: r.grid }
}

export interface SmartMedContext {
  bleeding: boolean
  hpRatio: number
  blackLimb?: boolean
}

/**
 * 移动端单键治疗：根据当前状态合并绷带/急救包/手术包/止痛药的优先级，避免摆 4 个药品键。
 * 优先级：重伤且流血 -> 可止血的急救包；流血 -> 绷带优先；断肢 -> 手术包（无则止痛）；低血 -> 大回血；兜底任意药/止痛。
 */
export function pickSmartMed(lo: Loadout, ctx: SmartMedContext): { uid: string; name: string } | null {
  const items = [...lo.pockets.items, ...lo.bag.items, ...lo.secure.items]
  const meds = items
    .map((it) => ({ it, spec: getItemDef(it.itemId).med }))
    .filter((x): x is { it: GridItem; spec: MedSpec } => Boolean(x.spec))

  const byHealDesc = (a: (typeof meds)[number], b: (typeof meds)[number]) => b.spec.healAmount - a.spec.healAmount
  const findFirst = (pred: (m: (typeof meds)[number]) => boolean) => meds.find(pred)?.it

  let chosen: GridItem | undefined
  if (ctx.bleeding && ctx.hpRatio < 0.55) {
    chosen = findFirst((m) => m.spec.stopsBleeding && m.spec.healAmount >= 250) ?? meds.filter((m) => m.spec.stopsBleeding).sort(byHealDesc)[0]?.it
  }
  if (!chosen && ctx.bleeding) {
    chosen = findFirst((m) => m.spec.kind === 'bandage') ?? meds.filter((m) => m.spec.stopsBleeding).sort(byHealDesc)[0]?.it
  }
  if (!chosen && ctx.blackLimb) {
    chosen = findFirst((m) => m.spec.repairsBlackLimb) ?? findFirst((m) => m.spec.painReliefSec > 0)
  }
  if (!chosen && ctx.hpRatio < 0.85) {
    chosen = meds.filter((m) => m.spec.healAmount >= 200).sort(byHealDesc)[0]?.it ?? findFirst((m) => m.spec.stopsBleeding)
  }
  chosen ??= findFirst((m) => m.spec.healAmount > 0) ?? meds[0]?.it
  if (!chosen) return null
  return { uid: chosen.uid, name: getItemDef(chosen.itemId).name }
}
