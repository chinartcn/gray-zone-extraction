import type { ItemId } from '@gray-zone/contracts'
import { getItemDef } from '@gray-zone/items'

/** 背包网格内的一个物品堆实例（纯数据，可 JSON 序列化） */
export interface GridItem {
  uid: string
  itemId: ItemId
  x: number
  y: number
  rotated: boolean
  /** 当前数量（非堆叠物品恒为 1；弹药为颗数） */
  count: number
  /** 护甲/头盔当前耐久（未装备在栏位上的甲也用此字段记录） */
  durability?: number
  /** 武器内膛当前装弹数（仅武器有效） */
  ammoLoaded?: number
  /** 膛内弹药类型 */
  ammoItemId?: ItemId
}

export interface GridContainer {
  width: number
  height: number
  items: GridItem[]
}

export type EquipSlot = 'primary' | 'secondary' | 'armor' | 'helmet' | 'backpack'

export interface Loadout {
  primary: GridItem | null
  secondary: GridItem | null
  armor: GridItem | null
  helmet: GridItem | null
  backpack: GridItem | null
  /** 安全箱：死亡/超时也会带回（carriedOut） */
  secure: GridContainer
  /** 口袋：无需背包即可携带，死亡会丢失 */
  pockets: GridContainer
  /** 背包内格：容量取决于装备的背包 */
  bag: GridContainer
}

export interface NewItemSpec {
  itemId: ItemId
  count?: number
  durability?: number
  ammoLoaded?: number
  ammoItemId?: ItemId
}

export function makeGrid(width: number, height: number): GridContainer {
  return { width, height, items: [] }
}

export function cloneItem(it: GridItem): GridItem {
  return { ...it }
}

export function itemFootprint(itemId: ItemId, rotated: boolean): [number, number] {
  const def = getItemDef(itemId)
  return rotated ? [def.height, def.width] : [def.width, def.height]
}

export function gridItemFootprint(it: GridItem): [number, number] {
  return itemFootprint(it.itemId, it.rotated)
}

export function overlaps(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
}

export function isInsideGrid(grid: GridContainer, x: number, y: number, w: number, h: number): boolean {
  return x >= 0 && y >= 0 && x + w <= grid.width && y + h <= grid.height
}

export function canPlaceAt(grid: GridContainer, itemId: ItemId, x: number, y: number, rotated: boolean, ignoreUid?: string): boolean {
  const [w, h] = itemFootprint(itemId, rotated)
  if (!isInsideGrid(grid, x, y, w, h)) return false
  for (const other of grid.items) {
    if (other.uid === ignoreUid) continue
    const [ow, oh] = gridItemFootprint(other)
    if (overlaps(x, y, w, h, other.x, other.y, ow, oh)) return false
  }
  return true
}

export function findItem(grid: GridContainer, uid: string): GridItem | undefined {
  return grid.items.find((i) => i.uid === uid)
}

export function makeGridItem(spec: NewItemSpec, x: number, y: number, rotated: boolean, uid: string): GridItem {
  const def = getItemDef(spec.itemId)
  const count = Math.max(1, Math.min(spec.count ?? 1, def.stackMax))
  const it: GridItem = { uid, itemId: spec.itemId, x, y, rotated, count }
  if (def.protection) it.durability = spec.durability ?? def.protection.maxDurability
  if (def.weapon) {
    it.ammoLoaded = spec.ammoLoaded ?? 0
    it.ammoItemId = spec.ammoItemId ?? def.weapon.calibre
  }
  if (spec.ammoLoaded !== undefined && !def.weapon) it.ammoLoaded = spec.ammoLoaded
  if (spec.ammoItemId !== undefined) it.ammoItemId = spec.ammoItemId
  return it
}

/** 不可变放置：失败返回 null */
export function placeAt(grid: GridContainer, spec: NewItemSpec, x: number, y: number, rotated: boolean, uid: string): GridContainer | null {
  if (!canPlaceAt(grid, spec.itemId, x, y, rotated)) return null
  return { ...grid, items: [...grid.items.map(cloneItem), makeGridItem(spec, x, y, rotated, uid)] }
}

export function removeFromGrid(grid: GridContainer, uid: string): { grid: GridContainer; removed: GridItem | null } {
  const found = grid.items.find((i) => i.uid === uid)
  if (!found) return { grid, removed: null }
  return { grid: { ...grid, items: grid.items.filter((i) => i.uid !== uid).map(cloneItem) }, removed: cloneItem(found) }
}

/**
 * 尝试把物品自动放入背包：先并堆（同 itemId 且未满的堆），再左上角优先找空位（先试正放再试旋转）。
 * 返回新背包与成功放入的总数（放不下的部分留在调用方，绝不丢物品）。
 */
export function autoAdd(grid: GridContainer, spec: NewItemSpec, uidBase: string): { grid: GridContainer; added: number } {
  const def = getItemDef(spec.itemId)
  let remaining = Math.max(1, Math.min(spec.count ?? 1, 10000))
  if (spec.count === 0) remaining = 0
  let items = grid.items.map(cloneItem)

  // 1. 并堆
  if (def.stackMax > 1) {
    for (const it of items) {
      if (remaining <= 0) break
      if (it.itemId === spec.itemId && it.count < def.stackMax) {
        const take = Math.min(remaining, def.stackMax - it.count)
        it.count += take
        remaining -= take
      }
    }
  }

  // 2. 找空格
  let seq = 0
  while (remaining > 0) {
    const chunk = Math.min(remaining, def.stackMax)
    let found: { x: number; y: number; rotated: boolean } | null = null
    outer: for (const rot of [false, true]) {
      const [w, h] = itemFootprint(spec.itemId, rot)
      if (w > grid.width || h > grid.height) continue
      for (let y = 0; y <= grid.height - h; y++) {
        for (let x = 0; x <= grid.width - w; x++) {
          const probe: GridContainer = { width: grid.width, height: grid.height, items }
          if (canPlaceAt(probe, spec.itemId, x, y, rot)) {
            found = { x, y, rotated: rot }
            break outer
          }
        }
      }
    }
    if (!found) break
    const it = makeGridItem({ ...spec, count: chunk }, found.x, found.y, found.rotated, `${uidBase}-${seq++}`)
    items.push(it)
    remaining -= chunk
  }

  const totalRequested = Math.max(0, spec.count ?? 1)
  return { grid: { ...grid, items }, added: totalRequested - remaining }
}

export function countInGrid(grid: GridContainer, itemId: ItemId): number {
  return grid.items.filter((i) => i.itemId === itemId).reduce((s, i) => s + i.count, 0)
}

export function countInLoadout(lo: Loadout, itemId: ItemId): number {
  let n = countInGrid(lo.pockets, itemId) + countInGrid(lo.bag, itemId) + countInGrid(lo.secure, itemId)
  for (const slot of ['primary', 'secondary'] as const) {
    const w = lo[slot]
    if (w) n += 0
  }
  return n
}

/** 从背包网格（口袋+背包+安全箱）中扣除指定数量物品；数量不足时不做任何修改并返回 null */
export function consumeItems(grids: GridContainer[], itemId: ItemId, amount: number): GridContainer[] | null {
  const total = grids.reduce((s, g) => s + countInGrid(g, itemId), 0)
  if (total < amount) return null
  let left = amount
  return grids.map((grid) => {
    const items: GridItem[] = []
    for (const it of grid.items) {
      if (left > 0 && it.itemId === itemId) {
        const take = Math.min(left, it.count)
        left -= take
        if (it.count - take > 0) items.push({ ...it, count: it.count - take })
      } else {
        items.push({ ...it })
      }
    }
    return { ...grid, items }
  })
}

/** 将背包中的特定物品挪到目标背包（目标坐标 auto 或指定 x/y/rotated） */
export function transferItem(
  src: GridContainer,
  dst: GridContainer,
  uid: string,
  target?: { x: number; y: number; rotated?: boolean } | 'auto',
  uidPrefix = 'mv',
): { src: GridContainer; dst: GridContainer; ok: boolean } {
  const found = src.items.find((i) => i.uid === uid)
  if (!found) return { src, dst, ok: false }
  const spec = removedSpec(found)
  const { grid: afterRemove } = removeFromGrid(src, uid)

  if (target && target !== 'auto') {
    const rot = target.rotated ?? found.rotated
    // 若目标格落在同物品且未满的堆叠上，优先合并
    const stackTarget = dst.items.find((existing) => {
      const def = getItemDef(existing.itemId)
      if (existing.itemId !== found.itemId || def.stackMax <= 1 || existing.count >= def.stackMax) return false
      const [w, h] = gridItemFootprint(existing)
      return target.x >= existing.x && target.x < existing.x + w && target.y >= existing.y && target.y < existing.y + h
    })
    if (stackTarget) {
      const room = getItemDef(stackTarget.itemId).stackMax - stackTarget.count
      const take = Math.min(room, found.count)
      const merged: GridContainer = {
        ...dst,
        items: dst.items.map((i) => (i.uid === stackTarget.uid ? { ...i, count: i.count + take } : { ...i })),
      }
      const leftover = found.count - take
      if (leftover === 0) return { src: afterRemove, dst: merged, ok: true }
      const rest = autoAdd(merged, { ...spec, count: leftover }, `${uidPrefix}-${found.uid}`)
      return rest.added === leftover
        ? { src: afterRemove, dst: rest.grid, ok: true }
        : { src, dst, ok: false }
    }
    if (canPlaceAt(dst, found.itemId, target.x, target.y, rot)) {
      return {
        src: afterRemove,
        dst: { ...dst, items: [...dst.items.map(cloneItem), { ...found, x: target.x, y: target.y, rotated: rot }] },
        ok: true,
      }
    }
    // 指定位置放不下则退化为自动放置
  }

  const added = autoAdd(dst, spec, `${uidPrefix}-${found.uid}`)
  if (added.added < found.count) return { src, dst, ok: false }
  return { src: afterRemove, dst: added.grid, ok: true }
}

function removedSpec(it: GridItem): NewItemSpec {
  const out: NewItemSpec = { itemId: it.itemId, count: it.count }
  if (it.durability !== undefined) out.durability = it.durability
  if (it.ammoLoaded !== undefined) out.ammoLoaded = it.ammoLoaded
  if (it.ammoItemId !== undefined) out.ammoItemId = it.ammoItemId
  return out
}

export function transferAll(src: GridContainer, dst: GridContainer, uidPrefix = 'all'): { src: GridContainer; dst: GridContainer; movedCount: number } {
  let curSrc = src
  let curDst = dst
  let moved = 0
  for (const entry of src.items) {
    const res = transferItem(curSrc, curDst, entry.uid, 'auto', `${uidPrefix}-${moved}`)
    if (res.ok) {
      curSrc = res.src
      curDst = res.dst
      moved++
    }
  }
  return { src: curSrc, dst: curDst, movedCount: moved }
}

export function createLoadout(): Loadout {
  return {
    primary: null,
    secondary: null,
    armor: null,
    helmet: null,
    backpack: null,
    secure: makeGrid(2, 2),
    pockets: makeGrid(4, 2),
    bag: makeGrid(0, 0),
  }
}

export function backpackDimensions(lo: Loadout): { width: number; height: number } {
  if (!lo.backpack) return { width: 0, height: 0 }
  const spec = getItemDef(lo.backpack.itemId).backpack
  return spec ? { width: spec.gridWidth, height: spec.gridHeight } : { width: 0, height: 0 }
}

export function resizeLoadoutBag(lo: Loadout): Loadout {
  const dim = backpackDimensions(lo)
  // 背包缩小时，放不下的物品由调用方处理；此处仅把已不合法的物品移出到口袋（放不下则忽略并保留原 bag）
  if (dim.width < lo.bag.width || dim.height < lo.bag.height) {
    return { ...lo, bag: { ...lo.bag, width: dim.width, height: dim.height, items: lo.bag.items.filter((it) => {
      const [w, h] = gridItemFootprint(it)
      return it.x + w <= dim.width && it.y + h <= dim.height
    }) } }
  }
  return { ...lo, bag: { ...lo.bag, width: dim.width, height: dim.height } }
}

export function slotAccepts(slot: EquipSlot, itemId: ItemId): boolean {
  const cat = getItemDef(itemId).category
  if (slot === 'primary' || slot === 'secondary') return cat === 'weapon'
  if (slot === 'armor') return cat === 'armor'
  if (slot === 'helmet') return cat === 'helmet'
  if (slot === 'backpack') return cat === 'backpack'
  return false
}

/** 从背包网格装备物品到指定装备槽；旧装备若背包放不下则整个操作回滚 */
export function equipFromGrid(lo: Loadout, grid: GridContainer, uid: string, slot: EquipSlot): { loadout: Loadout; grid: GridContainer; ok: boolean } {
  const { grid: srcAfter, removed } = removeFromGrid(grid, uid)
  if (!removed || !slotAccepts(slot, removed.itemId)) return { loadout: lo, grid, ok: false }
  const prev = lo[slot]
  let curGrid = srcAfter
  if (prev) {
    const back = autoAdd(curGrid, removedSpec(prev), 'eq-old')
    if (back.added < prev.count) return { loadout: lo, grid, ok: false }
    curGrid = back.grid
  }
  let next: Loadout = { ...lo, [slot]: removed }
  if (slot === 'backpack') {
    next = resizeLoadoutBag(next)
    // 若新包容量装不下旧 bag 物品，resize 会剔除越界物品——先检查并拒绝
    const prevBagUids = new Set(lo.bag.items.map((i) => i.uid))
    const kept = new Set(next.bag.items.map((i) => i.uid))
    for (const id of prevBagUids) {
      if (!kept.has(id)) return { loadout: lo, grid, ok: false }
    }
  }
  return { loadout: next, grid: curGrid, ok: true }
}

export function unequipToGrid(lo: Loadout, slot: EquipSlot, grid: GridContainer, uidPrefix = 'uneq'): { loadout: Loadout; grid: GridContainer; ok: boolean } {
  const item = lo[slot]
  if (!item) return { loadout: lo, grid, ok: false }
  if (slot === 'backpack' && lo.bag.items.length > 0) return { loadout: lo, grid, ok: false }
  const res = autoAdd(grid, removedSpec(item), `${uidPrefix}-${item.uid}`)
  if (res.added < item.count) return { loadout: lo, grid, ok: false }
  const next = { ...lo, [slot]: null }
  return { loadout: slot === 'backpack' ? resizeLoadoutBag(next) : next, grid: res.grid, ok: true }
}

/** 所有可携带网格（口袋、背包、安全箱） */
export function carryGrids(lo: Loadout): GridContainer[] {
  return [lo.pockets, lo.bag, lo.secure]
}

export function replaceCarryGrids(lo: Loadout, [pockets, bag, secure]: GridContainer[]): Loadout {
  return {
    ...lo,
    pockets: pockets ?? lo.pockets,
    bag: bag ?? lo.bag,
    secure: secure ?? lo.secure,
  }
}

export function gridWeight(grid: GridContainer): number {
  return grid.items.reduce((s, it) => s + getItemDef(it.itemId).weight * it.count, 0)
}

export function gridValue(grid: GridContainer): number {
  return grid.items.reduce((s, it) => s + getItemDef(it.itemId).baseValue * it.count, 0)
}

export function loadoutWeight(lo: Loadout): number {
  let w = gridWeight(lo.pockets) + gridWeight(lo.bag) + gridWeight(lo.secure)
  for (const s of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as EquipSlot[]) {
    const it = lo[s]
    if (it) w += getItemDef(it.itemId).weight * it.count
  }
  return w
}

/** 展开物品列表为 ItemId 数组（按 count 展开，非堆叠即每件一个） */
export function expandItemIds(entries: readonly { itemId: ItemId; count: number }[]): ItemId[] {
  const out: ItemId[] = []
  for (const e of entries) for (let i = 0; i < e.count; i++) out.push(e.itemId)
  return out
}

/** 提取所有非装备格（口袋+背包+安全箱）中的物品 ItemId 展开列表 */
export function carryItemIds(lo: Loadout, includeSecure: boolean): ItemId[] {
  const grids = includeSecure ? [lo.pockets, lo.bag, lo.secure] : [lo.pockets, lo.bag]
  return expandItemIds(grids.flatMap((g) => g.items.map((it) => ({ itemId: it.itemId, count: it.count }))))
}

/** 全部物品（含装备槽位）的 ItemId 展开列表（装备槽每件算 1） */
export function allLoadoutItemIds(lo: Loadout): ItemId[] {
  const equipped: ItemId[] = []
  for (const s of ['primary', 'secondary', 'armor', 'helmet', 'backpack'] as EquipSlot[]) {
    if (lo[s]) equipped.push(lo[s]!.itemId)
  }
  return [...equipped, ...carryItemIds(lo, true)]
}
