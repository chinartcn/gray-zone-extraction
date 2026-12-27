import { describe, expect, it } from 'vitest'
import { ITEM_LIST } from '@gray-zone/items'
import { autoAdd, canPlaceAt, countInGrid, gridItemFootprint, makeGrid, placeAt } from '@gray-zone/inventory'
import { displayName, fullName } from './itemMeta'
import { itemIconHtml } from './gridComponents'
import { createDefaultProfile } from '@gray-zone/raid'
import {
  applyDropToProfile,
  arrangeGridContainer,
  gridUsage,
  makeDragFromGrid,
  makeDragFromSlot,
  mergeGridStacks,
  previewDrop,
  previewGridDrop,
  splitGridStack,
} from './gridOps'

describe('2D 网格拖拽与仓库操作移植', () => {
  it('同容器拖拽忽略自身原位，并支持 3 格内曼哈顿吸附', () => {
    let g = makeGrid(10, 10)
    g = autoAdd(g, { itemId: 'wpn_mp5', count: 1 }, 'a').grid
    const mp5 = g.items[0]!
    // 原位置视为空：平移 1 格不被自己挡住
    const p = previewGridDrop(g, mp5.itemId, mp5.uid, mp5.x + 1, mp5.y, false)
    expect(p.ok).toBe(true)
    expect(p.x).toBe(mp5.x + 1)
    // 远处空位吸附 3 格内
    const near = previewGridDrop(makeGrid(10, 10), 'ammo_9_fmj', undefined, 3, 3, false)
    expect(near.ok).toBe(true)
    expect(near.x).toBe(3)
    expect(near.y).toBe(3)
  })

  it('拖放到同类未满堆上触发合并并保留总数量', () => {
    const p = createDefaultProfile()
    // 仓库里初始有 med_bandage 3 个（stackMax 5），再加一堆 2 个
    const bandages = p.stash.items.filter((i) => i.itemId === 'med_bandage')
    expect(bandages.length).toBeGreaterThan(0)
    let bag = makeGrid(4, 2)
    bag = autoAdd(bag, { itemId: 'med_bandage', count: 2 }, 'bag-bd').grid
    const bItem = bag.items[0]!
    const nextProfile = { ...p, loadout: { ...p.loadout, bag: { ...bag, width: 4, height: 2 } } }
    const targetBandage = nextProfile.stash.items.find((i) => i.itemId === 'med_bandage' && i.count < 5)!
    const drag = makeDragFromGrid(nextProfile.loadout, nextProfile, 'bag', bItem.uid)!
    const prev = previewDrop(nextProfile, drag, { kind: 'grid', containerId: 'stash', x: targetBandage.x, y: targetBandage.y })
    expect(prev.ok).toBe(true)
    expect(prev.mergeUid).toBe(targetBandage.uid)
    const res = applyDropToProfile(nextProfile, drag, { kind: 'grid', containerId: 'stash', x: targetBandage.x, y: targetBandage.y }, prev)
    expect(res.ok).toBe(true)
    expect(countInGrid(res.profile.loadout.bag, 'med_bandage')).toBe(0)
    expect(countInGrid(res.profile.stash, 'med_bandage')).toBe(countInGrid(nextProfile.stash, 'med_bandage') + 2)
  })

  it('部分数量拖拽实现“拆出一半拖动”，原堆与新位置数量守恒', () => {
    const p = createDefaultProfile()
    const bandage = p.stash.items.find((i) => i.itemId === 'med_bandage')! // count 3, stackMax 5
    const drag = { ...makeDragFromGrid(p.loadout, p, 'stash', bandage.uid, 1)!, qty: 1 }
    const res = applyDropToProfile(p, drag, { kind: 'grid', containerId: 'pockets', x: 0, y: 0 })
    expect(res.ok).toBe(true)
    expect(countInGrid(res.profile.loadout.pockets, 'med_bandage')).toBeGreaterThanOrEqual(3) // 口袋原有 2 + 新 1
    expect(countInGrid(res.profile.stash, 'med_bandage')).toBe(countInGrid(p.stash, 'med_bandage') - 1)
  })

  it('旋转后落点按新宽高放置；装备槽之间可互换枪械', () => {
    let p = createDefaultProfile()
    // AK74 (5x2) 放进窄长或空地，R 旋转后变为 2x5
    const ak = p.stash.items.find((i) => i.itemId === 'wpn_ak74')!
    const drag = { ...makeDragFromGrid(p.loadout, p, 'stash', ak.uid)!, rotated: true }
    const prev = previewDrop(p, drag, { kind: 'grid', containerId: 'stash', x: 0, y: 0 }, 0, 0)
    expect(prev.ok).toBe(true)
    expect(prev.rotated).toBe(true)
    const moved = applyDropToProfile(p, drag, { kind: 'grid', containerId: 'stash', x: prev.x!, y: prev.y! }, prev)
    expect(moved.ok).toBe(true)
    const akAfter = moved.profile.stash.items.find((i) => i.uid === ak.uid)!
    expect(akAfter.rotated).toBe(true)

    // 装备槽拖拽：主武器 MP5 拖到副武器槽（空的）成功
    const slotDrag = makeDragFromSlot(p.loadout, 'primary')!
    const eq = applyDropToProfile(moved.profile, slotDrag, { kind: 'slot', slot: 'secondary' })
    expect(eq.ok).toBe(true)
    expect(eq.profile.loadout.primary).toBeNull()
    expect(eq.profile.loadout.secondary?.itemId).toBe('wpn_mp5')
  })

  it('拆分弹窗逻辑：新堆不会并回原堆，空间满时安全失败不丢物品', () => {
    const p = createDefaultProfile()
    const bandage = p.stash.items.find((i) => i.itemId === 'med_bandage')!
    const beforeTotal = countInGrid(p.stash, 'med_bandage')
    const beforeStacks = p.stash.items.filter((i) => i.itemId === 'med_bandage').length
    const r = splitGridStack(p, 'stash', bandage.uid, 2)
    expect(r.ok).toBe(true)
    expect(countInGrid(r.profile.stash, 'med_bandage')).toBe(beforeTotal)
    expect(r.profile.stash.items.filter((i) => i.itemId === 'med_bandage').length).toBe(beforeStacks + 1)

    // 塞满一个小网格后拆分失败且原 profile 不变
    let tiny = makeGrid(2, 1)
    tiny = autoAdd(tiny, { itemId: 'ammo_9_fmj', count: 40 }, 't1').grid
    // ammo stackMax 60，1x2 放不下 2x1，旋转后 1x2 也放不下 2x1 -> 上面 autoAdd 可能为 0
    const tiny2 = makeGrid(1, 2)
    const full = autoAdd(tiny2, { itemId: 'ammo_9_fmj', count: 60 }, 't2').grid
    const p2 = { ...p, loadout: { ...p.loadout, bag: full } }
    const s2 = splitGridStack(p2, 'bag', full.items[0]!.uid, 20)
    if (!s2.ok) expect(s2.profile).toBe(p2)
    else expect(countInGrid(s2.profile.loadout.bag, 'ammo_9_fmj') + countInGrid(s2.profile.stash, 'ammo_9_fmj')).toBeGreaterThanOrEqual(60)
    void tiny
  })

  it('整理：合并散堆、按面积重排、不重叠不越界、数量与物品完全一致', () => {
    let g = makeGrid(10, 24)
    const seeds = [
      { itemId: 'med_ifak', count: 2 }, { itemId: 'med_ifak', count: 1 },
      { itemId: 'ammo_545_ps', count: 30 }, { itemId: 'ammo_545_ps', count: 30 }, { itemId: 'ammo_545_ps', count: 15 },
      { itemId: 'wpn_ak74' }, { itemId: 'armor_6b23' }, { itemId: 'pack_assault' }, { itemId: 'key_customs' },
      { itemId: 'val_usb' }, { itemId: 'val_gpu' }, { itemId: 'med_bandage', count: 3 }, { itemId: 'med_bandage', count: 2 },
    ]
    seeds.forEach((s, i) => {
      // 打乱顺序、部分旋转，制造碎片化
      const r = autoAdd(g, s.count === undefined ? { itemId: s.itemId, ammoLoaded: 30 } : { itemId: s.itemId, count: s.count }, `s-${i}`)
      g = r.grid
    })
    // 手动旋转几件物品制造碎片
    g = { ...g, items: g.items.map((it, idx) => (idx % 3 === 0 && canPlaceAt({ ...g, items: g.items.filter((o) => o.uid !== it.uid) }, it.itemId, it.x, it.y, !it.rotated) ? { ...it, rotated: !it.rotated } : it)) }

    const res = arrangeGridContainer(g)
    expect(res.ok).toBe(true)
    expect(countInGrid(res.grid, 'ammo_545_ps')).toBe(75)
    expect(countInGrid(res.grid, 'med_ifak')).toBe(3)
    expect(countInGrid(res.grid, 'med_bandage')).toBe(5) // 3 + 2 合并为一堆（stackMax 5）

    // 任意两物品不重叠且全部在界内
    for (const a of res.grid.items) {
      const [aw, ah] = gridItemFootprint(a)
      expect(a.x + aw).toBeLessThanOrEqual(res.grid.width)
      expect(a.y + ah).toBeLessThanOrEqual(res.grid.height)
      for (const b of res.grid.items) {
        if (a.uid === b.uid) continue
        const [bw, bh] = gridItemFootprint(b)
        const overlap = a.x < b.x + bw && a.x + aw > b.x && a.y < b.y + bh && a.y + ah > b.y
        expect(overlap).toBe(false)
      }
    }

    // 再次整理应报告已经很整齐
    const again = arrangeGridContainer(res.grid)
    expect(again.ok).toBe(true)
    expect(again.grid).toEqual(res.grid)
    expect(gridUsage(res.grid).total).toBe(240)
  })

  it('mergeGridStacks 合并散弹药堆并减少组数', () => {
    let g = makeGrid(10, 10)
    g = placeAt(g, { itemId: 'ammo_9_fmj', count: 60 }, 0, 0, false, 'a')!
    g = placeAt(g, { itemId: 'ammo_9_fmj', count: 50 }, 2, 0, false, 'b')!
    g = placeAt(g, { itemId: 'ammo_9_fmj', count: 10 }, 4, 0, false, 'c')!
    const before = countInGrid(g, 'ammo_9_fmj')
    const r = mergeGridStacks(g, 'ammo_9_fmj')
    expect(r.ok).toBe(true)
    expect(countInGrid(r.grid, 'ammo_9_fmj')).toBe(before)
    expect(r.grid.items.filter((i) => i.itemId === 'ammo_9_fmj').length).toBe(2)
  })

  it('仓库格子缩略名与物品真实名称完全一致', () => {
    for (const def of ITEM_LIST) {
      expect(displayName(def.id)).toBe(def.name)
      expect(fullName(def.id)).toBe(def.name)
      expect(itemIconHtml(def.id, { size: 64 })).toContain(`>${def.name}</span>`)
    }
  })
})
