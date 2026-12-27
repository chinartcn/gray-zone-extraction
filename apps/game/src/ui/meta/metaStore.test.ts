import { beforeEach, describe, expect, it } from 'vitest'
import { createDefaultProfile } from '@gray-zone/raid'
import {
  applyQuickKit, CARD_DEFS, defaultMeta, loadMeta, MEDAL_DEFS,
  OPERATORS, QUICK_KITS, RANK_TIERS, rankOf, resetMeta, syncMetaWithProfile,
} from './metaStore'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k) },
    setItem: (k: string, v: string) => { m.set(k, v) },
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true })
})

describe('metaStore', () => {
  it('默认至少有一个 CAT 干员、名片与勋章，并持久化', () => {
    const m = defaultMeta()
    expect(OPERATORS.length).toBeGreaterThanOrEqual(1)
    expect(OPERATORS[0]!.unlock(m, createDefaultProfile())).toBe(true)
    expect(CARD_DEFS.length).toBeGreaterThan(0)
    expect(MEDAL_DEFS.length).toBeGreaterThanOrEqual(6)
    expect(RANK_TIERS.length).toBeGreaterThanOrEqual(5)
    expect(rankOf(m).index).toBe(0)
    expect(loadMeta().operatorId).toBe('op_lan')
    expect(resetMeta().medals).toEqual([])
  })

  it('按真实战绩解锁勋章、段位积分与名片', () => {
    // 结算后的 profile（stats 已由 applyRaidToProfile 递增）
    const p = { ...createDefaultProfile(), stats: { raids: 1, extractions: 1, kills: 2, totalLootValue: 95000 } }
    const synced = syncMetaWithProfile(defaultMeta(), p, {
      success: true, lootValue: 95000, damageDealt: 0, kills: 2, redCard: true,
    })
    expect(synced.state.rankScore).toBeGreaterThan(0)
    expect(synced.state.bestLootValue).toBe(95000)
    expect(synced.state.redRoomExtractions).toBe(1)
    expect(synced.state.flawlessExtractions).toBe(1)
    expect(synced.newMedals).toContain('首次撤离')
    expect(synced.newMedals).toContain('档案破译')
    expect(synced.newMedals).toContain('毫发无伤')
    expect(synced.state.medals).toContain('scavenger')
    expect(loadMeta().rankScore).toBe(synced.state.rankScore)
  })

  it('失败后连撤清零且不降段位到负数', () => {
    const m = { ...defaultMeta(), rankScore: 10, streak: 2, bestStreak: 2 }
    const p = createDefaultProfile()
    const r = syncMetaWithProfile(m, p, { success: false, lootValue: 0, damageDealt: 100, kills: 0, redCard: false })
    expect(r.state.streak).toBe(0)
    expect(r.state.bestStreak).toBe(2)
    expect(r.state.rankScore).toBe(0)
  })

  it('快捷配装能装备主副武器与护甲，且不破坏原存档结构', () => {
    const p = createDefaultProfile()
    const kit = QUICK_KITS[0]!
    const next = applyQuickKit(p, kit)
    expect(next.loadout.primary?.itemId).toBe(kit.primary)
    expect(next.loadout.secondary?.itemId).toBe(kit.secondary)
    expect(next.loadout.armor?.itemId).toBe(kit.armor)
    expect(next.loadout.helmet?.itemId).toBe(kit.helmet)
    expect(next.loadout.backpack?.itemId).toBe(kit.backpack)
    expect(p.loadout.primary?.itemId).not.toBe(kit.primary)
  })
})
