import { describe, expect, it } from 'vitest'
import {
  add3,
  createMulberry32,
  cross3,
  dot3,
  forwardFromYaw,
  norm3,
  pickWeighted,
  rayAabbDistance,
  raySphereDistance,
  zUpToYUp,
  yUpToZUp,
  type DamageEvent,
  type ExtractionResult,
  type LootRoll,
  type SaveSnapshot,
  type Shot,
  type WeaponStats,
} from './index.js'

describe('contracts 类型签名齐备且可实例化', () => {
  it('memo 最小签名集全部可用', () => {
    const w: WeaponStats = {
      id: 'wpn_m4a1',
      calibre: '5.56x45',
      fireMode: 'auto',
      rpm: 800,
      magazine: 30,
      damage: 45,
      spread: 0.012,
      recoil: 0.02,
      attachments: [],
    }
    const s: Shot = { id: 's1', shooter: 'p1', origin: [0, 1.6, 0], direction: [0, 0, -1], energy: w.damage, calibre: w.calibre, tick: 1 }
    const d: DamageEvent = { target: 'bot1', amount: 40, hitPart: 'thorax', source: s.id }
    const l: LootRoll = { seed: 'seed-1', sourceId: 'crate-1', entries: [{ itemId: w.id, quantity: 1 }] }
    const e: ExtractionResult = { raidId: 'r1', success: true, carriedOut: ['wpn_m4a1'], lost: [] }
    const snap: SaveSnapshot = { version: 1, seed: l.seed, raidId: e.raidId, data: { money: 1000 } }
    expect([w, s, d, l, e, snap]).toHaveLength(6)
  })
})

describe('纯向量与坐标转换', () => {
  it('Z-up -> Y-up 保持右手系且长度不变，往返可逆', () => {
    // Sculta 源: X右, Y前, Z上；导出 three: X右, Y上, -Z前
    const zAxisZUp: [number, number, number] = [0, 0, 1]
    const xAxisZUp: [number, number, number] = [1, 0, 0]
    const yAxisZUp: [number, number, number] = [0, 1, 0]
    expect(zUpToYUp(zAxisZUp)).toEqual([0, 1, 0])
    expect(zUpToYUp(yAxisZUp)).toEqual([0, 0, -1])
    // 右手系叉积保持: X x Y = Z 转换后 X x (-Z) = +Y
    expect(cross3(zUpToYUp(xAxisZUp), zUpToYUp(yAxisZUp))).toEqual(zUpToYUp(zAxisZUp))
    const v: [number, number, number] = [3.5, -2.25, 7.125]
    expect(yUpToZUp(zUpToYUp(v))).toEqual(v)
  })

  it('forwardFromYaw 与 dot3/向量运算一致', () => {
    expect(forwardFromYaw(0)).toEqual([-0, 0, -1])
    const f = norm3(forwardFromYaw(Math.PI / 2))
    expect(dot3(f, [-1, 0, 0])).toBeCloseTo(1)
    expect(add3([1, 2, 3], [1, 1, 1])).toEqual([2, 3, 4])
  })

  it('射线与 AABB / 球求交正确', () => {
    expect(rayAabbDistance([0, 0, 5], [0, 0, -1], [-1, -1, -1], [1, 1, 1])).toBeCloseTo(4)
    expect(rayAabbDistance([0, 5, 5], [0, 0, -1], [-1, -1, -1], [1, 1, 1])).toBeNull()
    expect(raySphereDistance([0, 0, 5], [0, 0, -1], [0, 0, 0], 1)).toBeCloseTo(4)
  })

  it('确定性 PRNG 同种子同序列', () => {
    const r1 = createMulberry32('seed-a')
    const r2 = createMulberry32('seed-a')
    const seq1 = Array.from({ length: 20 }, () => r1())
    const seq2 = Array.from({ length: 20 }, () => r2())
    expect(seq1).toEqual(seq2)
    expect(seq1.every((n) => n >= 0 && n < 1)).toBe(true)
    const picked = pickWeighted(createMulberry32('w'), ['a', 'b'], [0, 1])
    expect(picked).toBe('b')
  })
})
