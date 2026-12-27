import { describe, expect, it } from 'vitest'
import {
  autoAdd,
  canPlaceAt,
  carryGrids,
  consumeItems,
  createLoadout,
  equipFromGrid,
  findItem,
  gridWeight,
  loadoutWeight,
  makeGrid,
  placeAt,
  removeFromGrid,
  resizeLoadoutBag,
  slotAccepts,
  transferAll,
  transferItem,
  unequipToGrid,
} from './index.js'

describe('网格背包基础摆放与旋转', () => {
  it('边界与重叠检测、旋转后尺寸交换', () => {
    const g = makeGrid(5, 3)
    const g1 = placeAt(g, { itemId: 'wpn_ak74' }, 0, 0, false, 'ak1')! // 5x2
    expect(g1).not.toBeNull()
    expect(canPlaceAt(g1, 'wpn_ak74', 0, 1, false)).toBe(false)
    // 旋转成 2x5 放不下高 3 的网格
    expect(placeAt(g1, { itemId: 'wpn_ak74' }, 0, 0, true, 'ak2')).toBeNull()
    // 剩下一行 5x1，弹药 1x2 旋转后 2x1 可放
    const g2 = placeAt(g1, { itemId: 'ammo_556_fmj', count: 30 }, 0, 2, true, 'am1')
    expect(g2).not.toBeNull()
  })

  it('autoAdd 优先并堆且能报告溢出数量', () => {
    let g = makeGrid(4, 2)
    const a = autoAdd(g, { itemId: 'med_bandage', count: 8 }, 'b1') // stackMax 5 -> 5+3 两堆
    expect(a.added).toBe(8)
    expect(a.grid.items.length).toBe(2)
    // 再放 2 卷应先并入未满的堆
    const b = autoAdd(a.grid, { itemId: 'med_bandage', count: 2 }, 'b2')
    expect(b.added).toBe(2)
    const gFull = makeGrid(2, 1)
    const full = autoAdd(gFull, { itemId: 'wpn_ak74' }, 'big')
    expect(full.added).toBe(0) // 5x2 放不下 2x1
    expect(full.grid.items.length).toBe(0)
  })
})

describe('物品转移原子性（绝不丢物品）', () => {
  it('transferItem 指定位置失败回滚，auto 模式放不下则不移动', () => {
    const src = placeAt(makeGrid(5, 2), { itemId: 'wpn_ak74' }, 0, 0, false, 'ak')!
    const dst = placeAt(makeGrid(4, 4), { itemId: 'med_salewa' }, 0, 0, false, 'm1')! // 占住 (0..1,0..1)
    const r = transferItem(src, dst, 'ak', { x: 0, y: 0 }) // 指定重叠 -> 尝试 auto 到剩余 4x3 区域？4x4 去掉左上2x2剩 L 形放不下 5x2
    expect(r.ok).toBe(false)
    expect(r.src.items).toHaveLength(1)
    expect(r.dst.items).toHaveLength(1)

    const ok = transferItem(src, makeGrid(6, 4), 'ak', 'auto')
    expect(ok.ok).toBe(true)
    expect(ok.src.items).toHaveLength(0)
    expect(ok.dst.items[0]?.uid).not.toBe('ak') // 使用新 uid 防冲突
  })

  it('并堆转移 + transferAll 全部拿取', () => {
    let src = autoAdd(makeGrid(4, 4), { itemId: 'ammo_9_fmj', count: 50 }, 'a1').grid
    const dst = autoAdd(makeGrid(4, 4), { itemId: 'ammo_9_fmj', count: 40 }, 'b1').grid // 40+20 两格
    const firstUid = src.items[0]!.uid
    const merged = transferItem(src, dst, firstUid, 'auto')
    expect(merged.ok).toBe(true)
    expect(merged.dst.items.length).toBe(2) // 60 + 30

    src = autoAdd(makeGrid(5, 5), { itemId: 'val_gold_watch', count: 3 }, 'w').grid
    const wideDst = makeGrid(5, 5)
    const all = transferAll(src, wideDst)
    expect(all.movedCount).toBe(3)
    expect(all.src.items).toHaveLength(0)
    expect(all.dst.items).toHaveLength(3)
  })
})

describe('装备槽与背包容量联动', () => {
  it('装备背包扩展 bag 网格、非同类不能穿甲到枪位', () => {
    let lo = createLoadout()
    let bagGrid = autoAdd(makeGrid(6, 6), { itemId: 'pack_assault' }, 'pk').grid
    expect(slotAccepts('armor', 'pack_assault')).toBe(false)
    expect(slotAccepts('primary', 'wpn_m4a1')).toBe(true)
    const eq = equipFromGrid(lo, bagGrid, bagGrid.items[0]!.uid, 'backpack')
    expect(eq.ok).toBe(true)
    lo = eq.loadout
    expect(lo.bag.width).toBe(5)
    expect(lo.bag.height).toBe(4)
    bagGrid = eq.grid

    // 包内有物品时不允许直接卸背包
    lo.bag = autoAdd(lo.bag, { itemId: 'med_ifak' }, 'if').grid
    expect(unequipToGrid(lo, 'backpack', makeGrid(6, 6)).ok).toBe(false)

    // 枪与甲互不影响，负重随装备累加
    const w = loadoutWeight(lo)
    expect(w).toBeCloseTo(1.6 + 0.4, 5)
    expect(carryGrids(lo)).toHaveLength(3)
  })

  it('consumeItems 跨口袋+背包+安全箱扣除弹药且原子', () => {
    let lo = createLoadout()
    lo.pockets = autoAdd(lo.pockets, { itemId: 'ammo_556_fmj', count: 20 }, 'p').grid
    lo.bag = { ...lo.bag, width: 4, height: 4 }
    lo.bag = autoAdd(lo.bag, { itemId: 'ammo_556_fmj', count: 40 }, 'b').grid
    const grids = carryGrids(lo)
    expect(consumeItems(grids, 'ammo_556_fmj', 61)).toBeNull()
    const consumed = consumeItems(grids, 'ammo_556_fmj', 55)!
    const totalLeft = consumed.reduce((s, g) => s + g.items.reduce((a, i) => a + i.count, 0), 0)
    expect(totalLeft).toBe(5)
    void gridWeight
    void removeFromGrid
    void findItem
    void resizeLoadoutBag
  })
})
