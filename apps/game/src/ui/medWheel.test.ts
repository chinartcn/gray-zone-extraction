import { describe, expect, it } from 'vitest'
import { autoAdd, createLoadout } from '@gray-zone/inventory'
import { collectMedGroups, recommendedGroupIndex, resolveWheelIndex, wheelItemPosition, wheelSlotAngle } from './medWheel'

function makeLoWithMeds(ids: string[]) {
  const lo = createLoadout()
  let grid = { width: 10, height: 10, items: [] as typeof lo.bag.items }
  ids.forEach((id, i) => {
    grid = autoAdd(grid, { itemId: id, count: id === 'med_bandage' ? 2 : 1 }, `m-${i}-${id}`).grid
  })
  return { ...lo, bag: grid }
}

describe('药品轮盘纯逻辑', () => {
  it('聚合同名药品数量并去重展示', () => {
    const lo = makeLoWithMeds(['med_bandage', 'med_bandage', 'med_ifak'])
    const groups = collectMedGroups(lo)
    const bandage = groups.find((g) => g.itemId === 'med_bandage')!
    expect(bandage).toBeTruthy()
    expect(bandage.count).toBe(4) // 两堆 ×2 自动叠放或跨格合计为 4

    // 口袋单独再放一个 IFAK（不同容器不会叠堆），验证跨容器多 UID 合并计数
    const pocketRes = autoAdd(lo.pockets, { itemId: 'med_ifak', count: 1 }, 'extra-ifak')
    const g2 = collectMedGroups({ ...lo, pockets: pocketRes.grid })
    const ifak = g2.find((g) => g.itemId === 'med_ifak')!
    expect(ifak.count).toBe(2)
    expect(ifak.uids.length).toBe(2)
    expect(g2.filter((g) => g.itemId === 'med_ifak').length).toBe(1)
  })

  it('空背包不生成任何轮盘项', () => {
    expect(collectMedGroups(createLoadout())).toEqual([])
  })

  it('扇区角度从正上方顺时针均分，位置随角度分布', () => {
    expect(wheelSlotAngle(0, 4)).toBeCloseTo(-Math.PI / 2)
    expect(wheelSlotAngle(1, 4)).toBeCloseTo(0)
    const p0 = wheelItemPosition(0, 4, 100)
    expect(p0.x).toBeCloseTo(0)
    expect(p0.y).toBeCloseTo(-100)
  })

  it('方向解析：死区返回 -1，右/下/上分别命中对应扇区', () => {
    expect(resolveWheelIndex(0, 0, 4, 30)).toBe(-1)
    expect(resolveWheelIndex(100, 0, 4, 30)).toBe(1) // 右侧
    expect(resolveWheelIndex(0, 100, 4, 30)).toBe(2) // 下方
    expect(resolveWheelIndex(0, -100, 4, 30)).toBe(0) // 上方
    expect(resolveWheelIndex(100, 0, 0)).toBe(-1)
  })

  it('推荐药品在聚合列表中能找到正确索引', () => {
    const lo = makeLoWithMeds(['med_bandage', 'med_ifak', 'med_pain'])
    const groups = collectMedGroups(lo)
    const idx = recommendedGroupIndex(groups, lo, { bleeding: true, hpRatio: 0.4 })
    expect(idx).toBeGreaterThanOrEqual(0)
    expect(groups[idx]!.kind).not.toBe('painkiller')
  })
})
