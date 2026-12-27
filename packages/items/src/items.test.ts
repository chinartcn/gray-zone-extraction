import { describe, expect, it } from 'vitest'
import { ammoForCalibre, getItemDef, ITEM_CATALOG, ITEM_LIST, TRADER_STOCK } from './index.js'

describe('物品目录', () => {
  it('ID 唯一、WeaponStats.id 与 ItemDef.id 一致', () => {
    expect(new Set(ITEM_LIST.map((i) => i.id)).size).toBe(ITEM_LIST.length)
    for (const item of ITEM_LIST) {
      if (item.weapon) {
        expect(item.weapon.id).toBe(item.id)
        expect(ammoForCalibre(item.weapon.calibre).length).toBeGreaterThan(0)
      }
      expect(item.width).toBeGreaterThan(0)
      expect(item.height).toBeGreaterThan(0)
      expect(item.modelKey.length).toBeGreaterThan(0)
    }
  })

  it('商人货单里的物品全部存在', () => {
    for (const id of TRADER_STOCK) expect(ITEM_CATALOG[id]).toBeDefined()
  })

  it('getItemDef 对未知物品抛错', () => {
    expect(() => getItemDef('nope')).toThrow('未知物品')
  })
})
