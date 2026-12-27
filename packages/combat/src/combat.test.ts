import { describe, expect, it } from 'vitest'
import { getItemDef } from '@gray-zone/items'
import {
  applyBulletToHealth,
  applyMed,
  applyRawPartDamage,
  applySpreadDirection,
  computeBulletHit,
  createHealth,
  effectiveSpreadRad,
  hasBleeding,
  movementSpeedFactor,
  PART_BASE_HP,
  recoilKickForShot,
  shotIntervalSec,
  tickHealth,
  totalHpRatio,
} from './index.js'

describe('弹道穿透与护甲', () => {
  it('高穿深弹对低护甲高概率穿透，低穿深弹打重甲多为钝伤', () => {
    const ap = getItemDef('ammo_762_snb').ammo!
    const fmj = getItemDef('ammo_9_fmj').ammo!
    const armor = { armorClass: 5, durability: 85, maxDurability: 85 }
    const apPen = computeBulletHit({ weaponDamage: 80, ammo: ap, hitPart: 'thorax', protection: armor, distance: 50, roll: 0.3 })
    expect(apPen.penetrated).toBe(true)
    expect(apPen.partDamage).toBeGreaterThan(70)

    const lowPen = computeBulletHit({ weaponDamage: 35, ammo: fmj, hitPart: 'thorax', protection: armor, distance: 20, roll: 0.5 })
    expect(lowPen.penetrated).toBe(false)
    expect(lowPen.partDamage).toBeLessThan(5)
    expect(lowPen.remainingDurability).toBeLessThan(85)
  })

  it('无甲命中头部可一击致命，四肢受击可外溢但不直接秒杀', () => {
    const ammo = getItemDef('ammo_762_lps').ammo!
    let h = createHealth()
    const head = applyBulletToHealth(h, { event: { target: 'x', amount: 80, hitPart: 'head', source: 's' }, ammo, protection: null, distance: 10, roll: 0.9 })
    expect(head.health.alive).toBe(false)
    expect(head.health.deathCause).toBe('head')

    h = createHealth()
    const leg = applyRawPartDamage(h, 'leftLeg', 100)
    expect(leg.health.alive).toBe(true)
    expect(leg.health.parts.leftLeg.hp).toBe(0)
    expect(leg.overflow).toBeGreaterThan(0)
  })

  it('概率遍历校验：9mm FMJ 打四级甲的穿透率明显低于穿甲弹', () => {
    const fmj = getItemDef('ammo_9_fmj').ammo!
    const a1 = getItemDef('ammo_556_a1').ammo!
    const armor = { armorClass: 4, durability: 65, maxDurability: 65 }
    let fmjPen = 0
    let a1Pen = 0
    for (let i = 0; i < 100; i++) {
      const r = (i + 0.5) / 100
      if (computeBulletHit({ weaponDamage: 32, ammo: fmj, hitPart: 'thorax', protection: armor, distance: 15, roll: r }).penetrated) fmjPen++
      if (computeBulletHit({ weaponDamage: 44, ammo: a1, hitPart: 'thorax', protection: armor, distance: 15, roll: r }).penetrated) a1Pen++
    }
    expect(a1Pen).toBeGreaterThan(fmjPen + 40)
  })
})

describe('流血、治疗与机动惩罚', () => {
  it('流血持续扣血可被绷带止住', () => {
    let h = createHealth()
    h.parts.leftArm.bleeding = true
    h = tickHealth(h, 5, 5)
    expect(hasBleeding(h)).toBe(true)
    expect(h.parts.leftArm.hp).toBeLessThan(PART_BASE_HP.leftArm)
    const healed = applyMed(h, getItemDef('med_bandage').med!, 6)
    expect(healed.success).toBe(true)
    expect(hasBleeding(healed.health)).toBe(false)
  })

  it('手术包修复黑腿恢复移动速度，止痛药临时屏蔽减速', () => {
    let h = createHealth()
    h = applyRawPartDamage(h, 'leftLeg', 80).health
    h = applyRawPartDamage(h, 'rightLeg', 80).health
    expect(movementSpeedFactor(h, 0, 0, 10, 1)).toBeLessThan(0.6)
    const surg = applyMed(h, getItemDef('med_cms').med!, 10)
    expect(surg.health.parts.leftLeg.hp).toBeGreaterThan(0)
    expect(movementSpeedFactor(surg.health, 10, 0, 10, 1)).toBeGreaterThan(0.85)

    const h2 = applyRawPartDamage(createHealth(), 'rightLeg', 80).health
    const pill = applyMed(h2, getItemDef('med_pain').med!, 20)
    expect(pill.success).toBe(true)
    expect(movementSpeedFactor(pill.health, 30, 0, 10, 1)).toBeGreaterThan(movementSpeedFactor(h2, 30, 0, 10, 1))
  })

  it('IFAK 回奶不超过部位上限并提升总血量比例', () => {
    let h = createHealth()
    h = applyRawPartDamage(h, 'thorax', 40).health
    h = applyRawPartDamage(h, 'rightArm', 50).health
    const before = totalHpRatio(h)
    const after = applyMed(h, getItemDef('med_ifak').med!, 5).health
    expect(totalHpRatio(after)).toBeGreaterThan(before)
    expect(after.parts.rightArm.hp).toBeLessThanOrEqual(after.parts.rightArm.maxHp)
  })
})

describe('射击节奏、散布与后坐', () => {
  it('射速换算、ADS 降低散布、后坐确定性', () => {
    const w = getItemDef('wpn_m4a1').weapon!
    expect(shotIntervalSec(w)).toBeCloseTo(60 / 800, 6)
    const hip = effectiveSpreadRad(w, { ads: false, speedMps: 4, crouch: false, heat: 0.5, armPenalty: 0 })
    const ads = effectiveSpreadRad(w, { ads: true, speedMps: 0, crouch: true, heat: 0, armPenalty: 0 })
    expect(ads).toBeLessThan(hip * 0.35)
    const k1 = recoilKickForShot(w, 3, 0.5, true, 0)
    const k2 = recoilKickForShot(w, 3, 0.5, true, 0)
    expect(k1).toEqual(k2)
    expect(k1.pitchKick).toBeGreaterThan(0)

    const d = applySpreadDirection([0, 0, -1], 0.05, 0.25, 0.64)
    expect(Math.hypot(d[0], d[1], d[2])).toBeCloseTo(1, 6)
    expect(d[2]).toBeLessThan(0)
  })
})
