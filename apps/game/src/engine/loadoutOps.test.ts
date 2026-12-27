import { describe, expect, it } from 'vitest'
import { autoAdd, createLoadout, makeGrid } from '@gray-zone/inventory'
import { equipCarriedItem, moveBetweenCarryGrids, pickSmartMed, unequipSlot } from './loadoutOps'

describe('局内装备操作 loadoutOps', () => {
  it('从背包/口袋装备武器、头盔与护甲，旧装备回收到网格', async () => {
    let lo = createLoadout()
    lo.backpack = { uid: 'pk1', itemId: 'pack_assault', x: 0, y: 0, rotated: false, count: 1 }
    const { getItemDef } = await import('@gray-zone/items')
    const dim = getItemDef('pack_assault').backpack!
    lo.bag = { width: dim.gridWidth, height: dim.gridHeight, items: [] }
    lo.pockets = autoAdd(lo.pockets, { itemId: 'wpn_g17', ammoLoaded: 17 }, 't-gun').grid
    lo.bag = autoAdd(lo.bag, { itemId: 'helmet_ssh68' }, 't-h').grid
    const r1 = equipCarriedItem(lo, 'pockets', lo.pockets.items[0]!.uid)
    expect(r1.ok).toBe(true)
    expect(r1.loadout.primary?.itemId).toBe('wpn_g17')
    const r2 = equipCarriedItem(r1.loadout, 'bag', r1.loadout.bag.items[0]!.uid)
    expect(r2.ok).toBe(true)
    expect(r2.loadout.helmet?.itemId).toBe('helmet_ssh68')
    expect(r2.loadout.bag.items.length).toBe(0)
  })

  it('背包非空时禁止直接卸包；贵重物品可移入安全箱', () => {
    let lo = createLoadout()
    lo.backpack = { uid: 'p1', itemId: 'pack_sling', x: 0, y: 0, rotated: false, count: 1 }
    lo.bag = { width: 4, height: 4, items: [{ uid: 'v1', itemId: 'val_usb', x: 0, y: 0, rotated: false, count: 1 }] }
    const blocked = unequipSlot(lo, 'backpack')
    expect(blocked.ok).toBe(false)
    const mv = moveBetweenCarryGrids(lo, 'bag', 'secure', 'v1')
    expect(mv.ok).toBe(true)
    expect(mv.loadout.secure.items.some((i) => i.itemId === 'val_usb')).toBe(true)
  })

  it('智能单键治疗按状态合并选择药品', () => {
    let lo = { ...createLoadout(), bag: makeGrid(6, 6) }
    for (const id of ['med_bandage', 'med_ifak', 'med_cms', 'med_pain'] as const) {
      lo = { ...lo, bag: autoAdd(lo.bag, { itemId: id, count: 1 }, `m-${id}`).grid }
    }
    const medId = (ctx: Parameters<typeof pickSmartMed>[1]) => {
      const pick = pickSmartMed(lo, ctx)!
      return lo.bag.items.find((i) => i.uid === pick.uid)!.itemId
    }
    expect(medId({ bleeding: true, hpRatio: 0.9 })).toBe('med_bandage')
    expect(medId({ bleeding: true, hpRatio: 0.35 })).toBe('med_ifak')
    expect(medId({ bleeding: false, hpRatio: 0.5, blackLimb: true })).toBe('med_cms')
    expect(medId({ bleeding: false, hpRatio: 0.98, blackLimb: true })).toBe('med_cms')
    // 只剩止痛药时兜底也能返回
    const onlyPain = { ...lo, pockets: autoAdd(createLoadout().pockets, { itemId: 'med_pain', count: 1 }, 'only-p').grid }
    expect(pickSmartMed(onlyPain, { bleeding: true, hpRatio: 0.5 })).not.toBeNull()
    expect(pickSmartMed(createLoadout(), { bleeding: true, hpRatio: 0.5 })).toBeNull()
  })
})
