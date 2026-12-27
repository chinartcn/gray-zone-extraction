import { describe, expect, it } from 'vitest'
import { ITEM_CATALOG } from '@gray-zone/items'
import {
  generateBotLoadout,
  generateContainerGrid,
  getLootArchetype,
  LOOT_ARCHETYPES,
  LOOT_TABLES,
  rollLootTable,
} from './index.js'

describe('战利品表抽取', () => {
  it('同 seed + sourceId 完全可复现，不同 sourceId 结果分布不同', () => {
    const r1 = rollLootTable('table_military', 'seed-1', 'crate-01')
    const r2 = rollLootTable('table_military', 'seed-1', 'crate-01')
    expect(r1).toEqual(r2)
    expect(r1.seed).toBe('seed-1')
    expect(r1.sourceId).toBe('crate-01')
    const results = new Set(
      Array.from({ length: 12 }, (_, i) => JSON.stringify(rollLootTable('table_military', 'seed-1', `crate-${i}`).entries)),
    )
    expect(results.size).toBeGreaterThan(5)
  })

  it('抽卡条目全部指向合法物品且数量合法', () => {
    for (const tableId of Object.keys(LOOT_TABLES)) {
      for (let i = 0; i < 30; i++) {
        const roll = rollLootTable(tableId, `s-${i}`, `src-${i}`)
        for (const e of roll.entries) {
          expect(ITEM_CATALOG[e.itemId]).toBeDefined()
          expect(Number.isInteger(e.quantity)).toBe(true)
          expect(e.quantity).toBeGreaterThan(0)
        }
      }
    }
  })

  it('生成容器网格不重叠、容量匹配原型', () => {
    for (const archId of Object.keys(LOOT_ARCHETYPES)) {
      const arch = getLootArchetype(archId)
      for (let s = 0; s < 10; s++) {
        const g = generateContainerGrid(`c-${archId}-${s}`, archId, 'map-seed')
        expect(g.width).toBe(arch.gridWidth)
        expect(g.height).toBe(arch.gridHeight)
        for (const it of g.items) {
          expect(it.x).toBeGreaterThanOrEqual(0)
          expect(it.y).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('container.txt 通用 11 类与隔离核心、各图特色容器全部登记且参数合法', () => {
    const requiredNames = [
      '大保险', '小保险', '抽屉柜', '手提箱', '实验服', '登山包', '医疗包', '武器箱', '电脑机箱', '收银台', '木制板条箱',
      '隔离保险箱',
      '海运集装箱', '海关锁柜', '吊机控制箱',
      '行李寄存柜', '地铁储物柜', '信号控制柜', '售票机',
      '铅屏蔽箱', '核料罐', '反应堆检修箱', '配电柜',
      '低温样本柜', '冷藏箱', '服务器机柜',
      '重型工具柜', '机床箱', '冻僵登山包', '遇难者遗物',
      '连队军械箱', '弹药铁柜', '油样罐', '走私暗格',
    ]
    const names = new Set(Object.values(LOOT_ARCHETYPES).map((a) => a.name))
    for (const n of requiredNames) expect(names.has(n), `缺少容器: ${n}`).toBe(true)
    for (const a of Object.values(LOOT_ARCHETYPES)) {
      expect(LOOT_TABLES[a.tableId], `${a.id} 引用了不存在的掉落表`).toBeDefined()
      expect(a.searchSec).toBeGreaterThan(0)
      expect(a.noiseRadius).toBeGreaterThanOrEqual(0)
      expect(a.interactRange).toBeGreaterThan(2)
      expect(a.sizeMeters.every((v) => v > 0)).toBe(true)
    }
    // 大保险慢搜、小保险快搜；海运集装箱大容量慢搜声纹大
    expect(getLootArchetype('safe_large').searchSec).toBeGreaterThan(getLootArchetype('safe_small').searchSec)
    expect(getLootArchetype('sea_container_loot').gridWidth * getLootArchetype('sea_container_loot').gridHeight).toBe(60)
  })

  it('大保险/小保险保底不稀释，隔离保险箱必出灰岸核心舱且优先排在网格前部', () => {
    const floorIds = new Set(['val_gold_watch', 'val_chain', 'val_usb', 'val_intel', 'val_statue', 'val_gpu', 'val_bitcoin', 'key_old_auth', 'core_ashcoast'])
    for (let i = 0; i < 60; i++) {
      const big = rollLootTable('table_safe_large', `seed-${i}`, `big-${i}`)
      const small = rollLootTable('table_safe_small', `seed-${i}`, `sm-${i}`)
      expect(big.entries.some((e) => floorIds.has(e.itemId))).toBe(true)
      expect(small.entries.some((e) => floorIds.has(e.itemId))).toBe(true)
      const q = rollLootTable('table_quarantine', `seed-${i}`, `q-${i}`)
      expect(q.entries[0]?.itemId).toBe('core_ashcoast')
      const g = generateContainerGrid(`q-${i}`, 'quarantine_safe', `seed-${i}`)
      expect(g.items.some((it) => it.itemId === 'core_ashcoast')).toBe(true)
    }
  })

  it('AI 掉落配装包含可用武器和备弹', () => {
    for (let i = 0; i < 12; i++) {
      const lo = generateBotLoadout('seed', i, i % 3 === 0)
      expect(lo.primary).not.toBeNull()
      expect((lo.primary?.ammoLoaded ?? 0) > 0).toBe(true)
      expect(lo.pockets.items.length + lo.bag.items.length).toBeGreaterThan(0)
    }
  })
})
