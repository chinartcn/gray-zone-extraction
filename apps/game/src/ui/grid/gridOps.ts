/**
 * 2D 版 dragStore / inventoryUtils 的网格操作语义移植到 3D 版 GridContainer / ProfileData。
 * 全部函数不可变：返回新对象；任何一步放不下都会整体回滚，绝不丢物品。
 */
import {
  autoAdd,
  canPlaceAt,
  cloneItem,
  countInGrid,
  equipFromGrid,
  gridItemFootprint,
  itemFootprint,
  makeGridItem,
  removeFromGrid,
  resizeLoadoutBag,
  slotAccepts,
  type EquipSlot,
  type GridContainer,
  type GridItem,
  type Loadout,
} from '@gray-zone/inventory'
import { getItemDef } from '@gray-zone/items'
import type { ProfileData } from '@gray-zone/raid'
import { cloneLoadout, cloneProfile } from '@gray-zone/raid'
import { nearestPlacement } from './placement'

export type StashGridKey = 'stash' | 'bag' | 'pockets' | 'secure'
export type CarryKey = 'bag' | 'pockets' | 'secure'

export type ItemSource =
  | { kind: 'grid'; containerId: StashGridKey; uid: string }
  | { kind: 'slot'; slot: EquipSlot }

export type DropTarget =
  | { kind: 'grid'; containerId: StashGridKey; x: number; y: number }
  | { kind: 'slot'; slot: EquipSlot }

export interface ActiveDrag {
  source: ItemSource
  itemId: string
  count: number
  qty: number
  rotated: boolean
}

export interface DropPreview {
  ok: boolean
  containerId?: StashGridKey
  x?: number
  y?: number
  rotated: boolean
  /** 合并到的已有堆 uid */
  mergeUid?: string
  reason?: string
}

let uidSeq = 0
function nextUid(base: string): string {
  uidSeq = (uidSeq + 1) % 1e9
  return `${base}-${Date.now().toString(36)}-${uidSeq.toString(36)}`
}

export function getGridOf(lo: Loadout, profile: ProfileData, key: StashGridKey): GridContainer {
  return key === 'stash' ? profile.stash : lo[key]
}

function withGrid(profile: ProfileData, key: StashGridKey, grid: GridContainer): ProfileData {
  if (key === 'stash') return { ...profile, stash: grid }
  return { ...profile, loadout: { ...profile.loadout, [key]: grid } }
}

function itemSpecOf(it: GridItem, count = it.count) {
  return {
    itemId: it.itemId,
    count,
    ...(it.durability !== undefined ? { durability: it.durability } : {}),
    ...(it.ammoLoaded !== undefined ? { ammoLoaded: it.ammoLoaded } : {}),
    ...(it.ammoItemId !== undefined ? { ammoItemId: it.ammoItemId } : {}),
  }
}

export function makeDragFromGrid(lo: Loadout, profile: ProfileData, key: StashGridKey, uid: string, splitQty?: number): ActiveDrag | null {
  const g = getGridOf(lo, profile, key)
  const it = g.items.find((x) => x.uid === uid)
  if (!it) return null
  const qty = splitQty !== undefined ? Math.max(1, Math.min(it.count - 1, splitQty)) : it.count
  return { source: { kind: 'grid', containerId: key, uid }, itemId: it.itemId, count: it.count, qty, rotated: it.rotated }
}

export function makeDragFromSlot(lo: Loadout, slot: EquipSlot): ActiveDrag | null {
  const it = lo[slot]
  if (!it) return null
  return { source: { kind: 'slot', slot }, itemId: it.itemId, count: 1, qty: 1, rotated: false }
}

/** 不合并到其它堆，只在纯空位里找一个离 (nearX, nearY) 最近的位置 */
function findStandaloneSpot(
  grid: GridContainer,
  itemId: string,
  nearX: number,
  nearY: number,
  preferRotated = false,
): { x: number; y: number; rotated: boolean } | null {
  const cands: { x: number; y: number; rotated: boolean; d: number }[] = []
  for (const rot of preferRotated ? [true, false] : [false, true]) {
    const [w, h] = itemFootprint(itemId, rot)
    if (w > grid.width || h > grid.height) continue
    for (let y = 0; y <= grid.height - h; y++) {
      for (let x = 0; x <= grid.width - w; x++) {
        if (canPlaceAt(grid, itemId, x, y, rot)) {
          cands.push({ x, y, rotated: rot, d: Math.abs(x - nearX) + Math.abs(y - nearY) })
        }
      }
    }
  }
  cands.sort((a, b) => a.d - b.d || Number(a.rotated) - Number(b.rotated) || a.y - b.y || a.x - b.x)
  const best = cands[0]
  return best ? { x: best.x, y: best.y, rotated: best.rotated } : null
}

function stackMergeTargetAt(grid: GridContainer, itemId: string, x: number, y: number, excludeUid?: string): GridItem | undefined {
  const stackMax = getItemDef(itemId).stackMax
  if (stackMax <= 1) return undefined
  return grid.items.find((it) => {
    if (it.uid === excludeUid || it.itemId !== itemId || it.count >= stackMax) return false
    const [w, h] = gridItemFootprint(it)
    return x >= it.x && x < it.x + w && y >= it.y && y < it.y + h
  })
}

/** 找第一个能放下的独立位置（严格按 x/y 左上优先，rot=false 优先） */
function firstExactSpot(grid: GridContainer, itemId: string, rotated: boolean): { x: number; y: number; rotated: boolean } | null {
  const rots = getItemDef(itemId).width === getItemDef(itemId).height ? [rotated] : [rotated, !rotated]
  for (const rot of rots) {
    const [w, h] = itemFootprint(itemId, rot)
    for (let y = 0; y <= grid.height - h; y++) {
      for (let x = 0; x <= grid.width - w; x++) {
        if (canPlaceAt(grid, itemId, x, y, rot)) return { x, y, rotated: rot }
      }
    }
  }
  return null
}

/**
 * 2D 版 findDropTarget 的核心：忽略自己原位，找距离 (rawX, rawY) 曼哈顿距离 <=3 的最近可放点；
 * 落在同类未满堆上则合并；附近放不下时退化为容器内第一个可放位置（对应 2D smartPlace 兜底）。
 */
export function previewGridDrop(
  grid: GridContainer,
  itemId: string,
  fromUid: string | undefined,
  rawX: number,
  rawY: number,
  rotated: boolean,
): DropPreview {
  const mergeAt = stackMergeTargetAt(grid, itemId, rawX, rawY, fromUid)
  if (mergeAt) {
    return { ok: true, containerId: undefined, x: mergeAt.x, y: mergeAt.y, rotated: mergeAt.rotated, mergeUid: mergeAt.uid }
  }

  const [w, h] = itemFootprint(itemId, rotated)
  const cands: { x: number; y: number }[] = []
  for (let y = 0; y <= grid.height - h; y++) {
    for (let x = 0; x <= grid.width - w; x++) {
      if (canPlaceAt(grid, itemId, x, y, rotated, fromUid)) cands.push({ x, y })
    }
  }
  const near = nearestPlacement(cands, rawX, rawY, 3)
  if (near) return { ok: true, x: near.x, y: near.y, rotated }

  // 附近没位置 → 自动找本容器任意空位（优先保持当前旋转，再试另一种方向）
  const auto = firstExactSpot(grid, itemId, rotated)
  if (auto) return { ok: true, x: auto.x, y: auto.y, rotated: auto.rotated }

  // 容器没有整堆空位 → 找任意同类未满堆合并
  const stackMax = getItemDef(itemId).stackMax
  const partial = stackMax > 1 ? grid.items.find((it) => it.uid !== fromUid && it.itemId === itemId && it.count < stackMax) : undefined
  if (partial) return { ok: true, x: partial.x, y: partial.y, rotated: partial.rotated, mergeUid: partial.uid }

  return { ok: false, x: Math.max(0, rawX), y: Math.max(0, rawY), rotated, reason: '容器已满，找不到空位' }
}

/** 在 grid（源物品已移除或已扣减）中放置 count 件物品；优先合并 mergeUid，再精确坐标，最后自动找位 */
function placeStackInto(
  grid: GridContainer,
  it: GridItem,
  count: number,
  x: number,
  y: number,
  rotated: boolean,
  mergeUid?: string,
  keepUid?: string,
): { grid: GridContainer; placed: number } {
  let cur = grid
  let remaining = count
  const stackMax = getItemDef(it.itemId).stackMax

  if (mergeUid && stackMax > 1) {
    const target = cur.items.find((i) => i.uid === mergeUid)
    if (target && target.count < stackMax) {
      const take = Math.min(remaining, stackMax - target.count)
      cur = { ...cur, items: cur.items.map((i) => (i.uid === mergeUid ? { ...i, count: i.count + take } : cloneItem(i))) }
      remaining -= take
    }
  }

  if (remaining <= 0) return { grid: cur, placed: count }

  // 先尝试精确坐标（不可合并到其他堆，避免把独立拆出来的物品又并回去）
  if (canPlaceAt(cur, it.itemId, x, y, rotated)) {
    const next = { ...itemSpecOf(it, remaining), uid: keepUid ?? nextUid(`mv-${it.uid}`), x, y, rotated } as GridItem
    cur = { ...cur, items: [...cur.items.map(cloneItem), next] }
    return { grid: cur, placed: count }
  }

  // 自动并堆 + 找空位（注意：只在没有指定 mergeUid 时才允许并到其他同类堆；若 mergeUid 已被并满，剩余部分仅独立放置）
  if (!mergeUid) {
    const spec = itemSpecOf(it, remaining)
    const res = autoAdd(cur, spec, `mv-${it.uid}`)
    return { grid: res.grid, placed: res.added }
  }

  // mergeUid 合并后还有剩余：找独立空位
  const spot = findStandaloneSpot(cur, it.itemId, x, y, rotated)
  if (spot && canPlaceAt(cur, it.itemId, spot.x, spot.y, spot.rotated)) {
    const next = { ...itemSpecOf(it, remaining), uid: nextUid(`mv-${it.uid}`), x: spot.x, y: spot.y, rotated: spot.rotated } as GridItem
    cur = { ...cur, items: [...cur.items.map(cloneItem), next] }
    return { grid: cur, placed: remaining }
  }
  return { grid, placed: 0 }
}

function putItemIntoGrids(lo: Loadout, stash: GridContainer, item: GridItem, preferred: GridContainer[]): { lo: Loadout; stash: GridContainer; ok: boolean } {
  for (const g of preferred) {
    if (g.width === 0 || g.height === 0) continue
    const res = autoAdd(g, itemSpecOf(item, 1), `eq-${item.uid}`)
    if (res.added === 1) {
      // 判断是 stash 还是 loadout 的哪个网格
      if (g === stash) return { lo, stash: res.grid, ok: true }
      for (const k of ['bag', 'pockets', 'secure'] as const) {
        if (lo[k] === g) return { lo: { ...lo, [k]: res.grid }, stash, ok: true }
      }
    }
  }
  return { lo, stash, ok: false }
}

function equipExactSlot(lo: Loadout, fromSlot: EquipSlot | null, slot: EquipSlot): { lo: Loadout; ok: boolean; message: string } {
  if (fromSlot) {
    if (fromSlot === slot) return { lo, ok: true, message: '已在该栏位' }
    const item = lo[fromSlot]
    if (!item || !slotAccepts(slot, item.itemId)) return { lo, ok: false, message: '该物品不能装备到此栏位' }
    const target = lo[slot]
    if (target && !slotAccepts(fromSlot, target.itemId)) return { lo, ok: false, message: '两个栏位装备类型不兼容' }
    let next: Loadout = { ...lo, [fromSlot]: target ? { ...target, x: 0, y: 0, rotated: false } : null, [slot]: { ...item, x: 0, y: 0, rotated: false } }
    if (fromSlot === 'backpack' || slot === 'backpack') {
      const bagUids = new Set(lo.bag.items.map((i) => i.uid))
      next = resizeLoadoutBag(next)
      if (next.bag.items.length !== bagUids.size) return { lo, ok: false, message: '换背包后原背包物品放不下' }
    }
    return { lo: next, ok: true, message: `已装备 ${getItemDef(item.itemId).name}` }
  }

  return { lo, ok: false, message: '不支持的装备来源' }
}

function equipFromAnyGrid(lo: Loadout, stash: GridContainer, fromKey: StashGridKey, uid: string, slot: EquipSlot): { lo: Loadout; stash: GridContainer; ok: boolean; message: string } {
  if (fromKey === 'stash') {
    const r = equipFromGrid(lo, stash, uid, slot)
    if (!r.ok) return { lo, stash, ok: false, message: '无法装备：栏位不符或换下的装备放不下' }
    return { lo: r.loadout, stash: r.grid, ok: true, message: `已装备 ${getItemDef(r.loadout[slot]?.itemId ?? '').name}` }
  }
  const grid = lo[fromKey]
  const item = grid.items.find((i) => i.uid === uid)
  if (!item || !slotAccepts(slot, item.itemId)) return { lo, stash, ok: false, message: '该物品不能装备到此栏位' }
  if (slot === 'backpack' && lo.bag.items.length > 0) {
    const nextPack = getItemDef(item.itemId).backpack!
    for (const bi of lo.bag.items) {
      const def = getItemDef(bi.itemId)
      const bw = bi.rotated ? def.height : def.width
      const bh = bi.rotated ? def.width : def.height
      if (bi.x + bw > nextPack.gridWidth || bi.y + bh > nextPack.gridHeight) {
        return { lo, stash, ok: false, message: '新背包容量装不下当前背包内全部物品' }
      }
    }
  }
  const without = removeFromGrid(grid, uid).grid
  let nextLo: Loadout = { ...lo, [fromKey]: without }
  let nextStash = stash
  const prev = nextLo[slot]
  if (prev) {
    // 旧装备优先放回物品原来所在的网格，其次仓库，再其次其它携带格
    const tryTargets: { grid: GridContainer; apply: (g: GridContainer) => void }[] = [
      { grid: without, apply: (g) => { nextLo = { ...nextLo, [fromKey]: g } } },
      { grid: nextStash, apply: (g) => { nextStash = g } },
      ...(['bag', 'pockets', 'secure'] as const).filter((k) => k !== fromKey).map((k) => ({
        grid: nextLo[k],
        apply: (g: GridContainer) => { nextLo = { ...nextLo, [k]: g } },
      })),
    ]
    let placedOk = false
    for (const t of tryTargets) {
      if (t.grid.width === 0 || t.grid.height === 0) continue
      const r = autoAdd(t.grid, itemSpecOf(prev, 1), `swap-${prev.uid}`)
      if (r.added === 1) {
        t.apply(r.grid)
        placedOk = true
        break
      }
    }
    if (!placedOk) return { lo, stash, ok: false, message: '换下的旧装备无处安放' }
  }
  nextLo = { ...nextLo, [slot]: { ...item, x: 0, y: 0, rotated: false } }
  if (slot === 'backpack') nextLo = resizeLoadoutBag(nextLo)
  return { lo: nextLo, stash: nextStash, ok: true, message: `已装备 ${getItemDef(item.itemId).name}` }
}

export function applyDropToProfile(
  profile: ProfileData,
  drag: ActiveDrag,
  target: DropTarget,
  resolved?: DropPreview,
): { profile: ProfileData; ok: boolean; message: string } {
  const lo = profile.loadout

  if (target.kind === 'slot') {
    if (drag.source.kind === 'slot') {
      const r = equipExactSlot(lo, drag.source.slot, target.slot)
      if (!r.ok) return { profile, ok: false, message: r.message }
      return { profile: { ...cloneProfile(profile), loadout: r.lo }, ok: true, message: r.message }
    }
    const r = equipFromAnyGrid(lo, profile.stash, drag.source.containerId, drag.source.uid, target.slot)
    if (!r.ok) return { profile, ok: false, message: r.message }
    const next = cloneProfile(profile)
    next.loadout = r.lo
    next.stash = r.stash
    return { profile: next, ok: true, message: r.message }
  }

  // 目标是网格
  const dstGrid = getGridOf(lo, profile, target.containerId)
  if (dstGrid.width === 0 || dstGrid.height === 0) return { profile, ok: false, message: '未装备该容器或容器不可用' }

  if (drag.source.kind === 'slot') {
    const slot = drag.source.slot
    const it = lo[slot]
    if (!it) return { profile, ok: false, message: '栏位为空' }
    if (slot === 'backpack' && lo.bag.items.length > 0) {
      return { profile, ok: false, message: '请先清空背包内的物品再卸下背包' }
    }
    const rawX = resolved?.x ?? target.x
    const rawY = resolved?.y ?? target.y
    const prev = previewGridDrop(dstGrid, it.itemId, undefined, rawX, rawY, resolved?.rotated ?? false)
    if (!prev.ok || prev.x === undefined || prev.y === undefined) {
      return { profile, ok: false, message: prev.reason ?? '目标容器空间不足' }
    }
    const placed = placeStackInto(dstGrid, it, 1, prev.x, prev.y, prev.rotated ?? false, prev.mergeUid)
    if (placed.placed < 1) return { profile, ok: false, message: '目标容器空间不足' }
    let next = cloneProfile(profile)
    next.loadout = { ...next.loadout, [slot]: null }
    if (slot === 'backpack') next.loadout = resizeLoadoutBag(next.loadout)
    next = withGrid(next, target.containerId, placed.grid)
    return { profile: next, ok: true, message: `已卸下并放入` }
  }

  const fromKey = drag.source.containerId
  const uid = drag.source.uid
  const srcGrid = getGridOf(lo, profile, fromKey)
  const found = srcGrid.items.find((i) => i.uid === uid)
  if (!found) return { profile, ok: false, message: '未找到该物品' }
  const take = Math.min(drag.qty, found.count)

  const preview = resolved ?? previewDrop(profile, drag, target, target.x, target.y)
  if (!preview.ok || preview.x === undefined || preview.y === undefined) {
    return { profile, ok: false, message: preview.reason ?? '目标容器空间不足' }
  }

  if (fromKey === target.containerId) {
    // 同容器：先在 base 上扣掉被拖数量（剩余部分保留原坐标），再放入目标位置；绝不丢件
    const base: GridContainer = {
      ...srcGrid,
      items: srcGrid.items
        .map((i) => (i.uid === uid ? { ...cloneItem(i), count: i.count - take } : cloneItem(i)))
        .filter((i) => i.count > 0),
    }
    const placed = placeStackInto(base, found, take, preview.x, preview.y, preview.rotated ?? drag.rotated, preview.mergeUid, take === found.count ? uid : undefined)
    if (placed.placed < take || countInGrid(placed.grid, found.itemId) !== countInGrid(srcGrid, found.itemId)) {
      return { profile, ok: false, message: '移动失败，已还原' }
    }
    return { profile: withGrid(profile, fromKey, placed.grid), ok: true, message: take < found.count ? `已移出 ${take} 个` : '已移动' }
  }

  // 跨容器：源扣减 take，目标放入 take
  const srcAfter: GridContainer = {
    ...srcGrid,
    items: srcGrid.items
      .map((i) => (i.uid === uid ? { ...cloneItem(i), count: i.count - take } : cloneItem(i)))
      .filter((i) => i.count > 0),
  }
  const placed = placeStackInto(dstGrid, found, take, preview.x, preview.y, preview.rotated ?? drag.rotated, preview.mergeUid)
  if (placed.placed < take || countInGrid(placed.grid, found.itemId) - countInGrid(dstGrid, found.itemId) !== take) {
    return { profile, ok: false, message: '目标容器空间不足，已还原' }
  }

  let next = withGrid(profile, fromKey, srcAfter)
  next = withGrid(next, target.containerId, placed.grid)
  return { profile: next, ok: true, message: `已移动 ${take} 个` }
}

/** 预览拖放到任意目标（网格或装备槽） */
export function previewDrop(profile: ProfileData, drag: ActiveDrag, target: DropTarget, rawX?: number, rawY?: number): DropPreview {
  const rot = drag.rotated
  if (target.kind === 'slot') {
    if (!slotAccepts(target.slot, drag.itemId)) return { ok: false, rotated: rot, reason: '该物品不能装备到此栏位' }
    const r = applyDropToProfile(profile, drag, target)
    return { ok: r.ok, rotated: rot, reason: r.ok ? undefined : r.message }
  }
  const grid = getGridOf(profile.loadout, profile, target.containerId)
  if (grid.width === 0 || grid.height === 0) return { ok: false, rotated: rot, reason: '未装备该容器' }
  const fromUid = drag.source.kind === 'grid' && drag.source.containerId === target.containerId && drag.qty === drag.count ? drag.source.uid : undefined
  const rx = rawX ?? target.x
  const ry = rawY ?? target.y
  const p = previewGridDrop(grid, drag.itemId, fromUid, rx, ry, rot)
  return { ...p, containerId: target.containerId }
}

/**
 * 2D ItemSplitDialog 的拆分逻辑：在原堆保留 count-qty，新拆出的 qty 放到同容器附近空位；
 * 同容器实在放不下则尝试其它容器（仓库->背包/口袋/安全箱），绝不与原堆合并回去，失败整体回滚。
 */
export function splitGridStack(profile: ProfileData, key: StashGridKey, uid: string, qty: number): { profile: ProfileData; ok: boolean; message: string } {
  const grid = getGridOf(profile.loadout, profile, key)
  const found = grid.items.find((i) => i.uid === uid)
  if (!found) return { profile, ok: false, message: '未找到该物品' }
  const splitQty = Math.floor(qty)
  if (splitQty < 1 || splitQty >= found.count) return { profile, ok: false, message: '拆分数量不合法' }

  const base = removeFromGrid(grid, uid).grid
  // 原位置保留剩余堆（减少数量，不改变 x/y/rotated）
  base.items.push({ ...cloneItem(found), count: found.count - splitQty })

  const tryKeys: StashGridKey[] = key === 'stash'
    ? ['stash', 'bag', 'pockets', 'secure']
    : [key, key === 'bag' ? 'stash' : 'bag', 'pockets', 'secure', 'stash']

  for (const tk of tryKeys) {
    const g = tk === key ? base : getGridOf(profile.loadout, profile, tk)
    if (g.width === 0 || g.height === 0) continue
    const spot = findStandaloneSpot(g, found.itemId, found.x, found.y)
    if (!spot) continue
    const item: GridItem = {
      ...itemSpecOf(found, splitQty),
      uid: nextUid(`split-${found.uid}`),
      x: spot.x,
      y: spot.y,
      rotated: spot.rotated,
    }
    const nextG: GridContainer = { ...g, items: [...g.items.map(cloneItem), item] }
    let next = withGrid(profile, key, key === tk ? nextG : base)
    if (key !== tk) next = withGrid(next, tk, nextG)
    return { profile: next, ok: true, message: `已拆出 ${splitQty} 个${tk !== key ? '（放入其它容器）' : ''}` }
  }
  return { profile, ok: false, message: '空间不足，无法拆分' }
}

/** 合并指定物品在容器内的所有散堆（移植 2D mergeStacks） */
export function mergeGridStacks(grid: GridContainer, itemId: string): { grid: GridContainer; ok: boolean; reduced: number; message: string } {
  const stacks = grid.items.filter((i) => i.itemId === itemId)
  if (stacks.length <= 1) return { grid, ok: true, reduced: 0, message: '无需合并' }
  const stackMax = getItemDef(itemId).stackMax
  if (stackMax <= 1) return { grid, ok: false, reduced: 0, message: '该物品不可堆叠' }

  // 备份其它物品不动，移走该物品所有堆再依次放回（优先放回原左上角位置附近）
  const others = grid.items.filter((i) => i.itemId !== itemId).map(cloneItem)
  let total = 0
  for (const s of stacks) total += s.count
  let work: GridContainer = { ...grid, items: others }
  const sortedStacks = [...stacks].sort((a, b) => a.y - b.y || a.x - b.x)
  const nearX = sortedStacks[0]!.x
  const nearY = sortedStacks[0]!.y

  let remain = total
  while (remain > 0) {
    const chunk = Math.min(remain, stackMax)
    const spot = findStandaloneSpot(work, itemId, nearX, nearY)
    if (!spot) {
      const auto = autoAdd(work, { itemId, count: chunk }, `mg-${itemId}`)
      if (auto.added !== chunk) return { grid, ok: false, reduced: 0, message: '空间不足，合并取消' }
      work = auto.grid
    } else {
      work = { ...work, items: [...work.items, makeGridItem({ itemId, count: chunk }, spot.x, spot.y, spot.rotated, nextUid(`mg-${itemId}`))] }
    }
    remain -= chunk
  }
  const afterStacks = work.items.filter((i) => i.itemId === itemId).length
  if (countInGrid(work, itemId) !== total) return { grid, ok: false, reduced: 0, message: '合并校验失败' }
  return { grid: work, ok: true, reduced: stacks.length - afterStacks, message: `已合并同类堆（${stacks.length} → ${afterStacks} 组）` }
}

/**
 * 直接移植 2D inventoryUtils.arrangeContainer 的核心算法：
 *   1. 同类可堆叠物品合并并按 stackMax 重新分堆（非堆叠装备保留各自耐久/弹量实例）
 *   2. 按「面积降序 → 堆叠上限降序 → itemId 升序」排序（大件先放，小件填缝）
 *   3. 每个包按左上优先放置（先正放，找不到再旋转 90°）
 *   4. 绝不丢弃：若整理后数量有变则整体回滚原布局。
 */
export function arrangeGridContainer(grid: GridContainer): { grid: GridContainer; ok: boolean; message: string } {
  if (grid.items.length === 0) return { grid, ok: true, message: '空容器' }

  type Pack = { itemId: string; count: number; area: number; stackMax: number; proto: GridItem; originUid: string }
  const packs: Pack[] = []

  const stackableGroups = new Map<string, GridItem[]>()
  for (const it of grid.items) {
    const def = getItemDef(it.itemId)
    if (def.stackMax > 1) {
      const arr = stackableGroups.get(it.itemId) ?? []
      arr.push(it)
      stackableGroups.set(it.itemId, arr)
    } else {
      packs.push({
        itemId: it.itemId,
        count: it.count,
        area: def.width * def.height,
        stackMax: def.stackMax,
        proto: cloneItem(it),
        originUid: it.uid,
      })
    }
  }

  for (const [itemId, list] of stackableGroups) {
    const def = getItemDef(itemId)
    const total = list.reduce((s, i) => s + i.count, 0)
    let remain = total
    let first = true
    while (remain > 0) {
      const take = Math.min(remain, def.stackMax)
      packs.push({
        itemId,
        count: take,
        area: def.width * def.height,
        stackMax: def.stackMax,
        proto: list[0]!,
        originUid: first ? list[0]!.uid : `arr-${itemId}-${remain}`,
      })
      first = false
      remain -= take
    }
  }

  packs.sort((a, b) => {
    if (b.area !== a.area) return b.area - a.area
    if (b.stackMax !== a.stackMax) return b.stackMax - a.stackMax
    return a.itemId.localeCompare(b.itemId)
  })

  let cur: GridContainer = { width: grid.width, height: grid.height, items: [] }
  const placedUid = new Set<string>()
  for (const p of packs) {
    const spot = firstExactSpot(cur, p.itemId, false)
    if (!spot) return { grid, ok: false, message: '当前空间不足以重新排布，保持原样' }
    let uid = p.originUid
    if (placedUid.has(uid)) uid = nextUid(uid)
    placedUid.add(uid)
    const nextItem: GridItem = { ...cloneItem(p.proto), uid, count: p.count, x: spot.x, y: spot.y, rotated: spot.rotated }
    cur = { ...cur, items: [...cur.items, nextItem] }
  }

  // 安全校验：每个 itemId 的总数量必须与整理前完全一致
  const ids = new Set(grid.items.map((i) => i.itemId))
  for (const id of ids) {
    if (countInGrid(cur, id) !== countInGrid(grid, id)) return { grid, ok: false, message: '数量校验异常，已保持原样' }
  }
  if (cur.items.length === grid.items.length && cur.items.every((it) => {
    const old = grid.items.find((o) => o.uid === it.uid)
    return old && old.x === it.x && old.y === it.y && old.rotated === it.rotated && old.count === it.count
  })) {
    return { grid, ok: true, message: '已经很整齐了' }
  }
  return { grid: cur, ok: true, message: `整理完成 · ${cur.items.length} 组物品已紧凑排列` }
}

/** 供测试和上层使用的纯工具：统计网格占用率 */
export function gridUsage(grid: GridContainer): { used: number; total: number; ratio: number } {
  let used = 0
  for (const it of grid.items) {
    const [w, h] = gridItemFootprint(it)
    used += w * h
  }
  const total = grid.width * grid.height
  return { used, total, ratio: total > 0 ? used / total : 0 }
}

