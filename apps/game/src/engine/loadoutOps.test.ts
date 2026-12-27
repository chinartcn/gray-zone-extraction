import { describe, expect, it } from 'vitest'
import { autoAdd, createLoadout } from '@gray-zone/inventory'
import { equipCarriedItem, moveBetweenCarryGrids, unequipSlot } from './loadoutOps'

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
})
