import { clamp, type DamageEvent, type WeaponStats } from '@gray-zone/contracts'
import type { AmmoSpec, MedSpec } from '@gray-zone/items'

export const BODY_PARTS = ['head', 'thorax', 'stomach', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const
export type BodyPartId = (typeof BODY_PARTS)[number]

export const BODY_PART_NAMES: Record<BodyPartId, string> = {
  head: '头部',
  thorax: '胸腔',
  stomach: '腹部',
  leftArm: '左臂',
  rightArm: '右臂',
  leftLeg: '左腿',
  rightLeg: '右腿',
}

export const PART_BASE_HP: Record<BodyPartId, number> = {
  head: 35,
  thorax: 85,
  stomach: 70,
  leftArm: 60,
  rightArm: 60,
  leftLeg: 65,
  rightLeg: 65,
}

export interface PartHealth {
  hp: number
  maxHp: number
  bleeding: boolean
}

export interface HealthState {
  parts: Record<BodyPartId, PartHealth>
  alive: boolean
  deathCause?: string
  /** 止痛药生效截止秒（对局相对时间） */
  painUntilSec: number
}

export function createHealth(): HealthState {
  const parts = {} as Record<BodyPartId, PartHealth>
  for (const p of BODY_PARTS) parts[p] = { hp: PART_BASE_HP[p], maxHp: PART_BASE_HP[p], bleeding: false }
  return { parts, alive: true, painUntilSec: 0 }
}

export function cloneHealth(h: HealthState): HealthState {
  const parts = {} as Record<BodyPartId, PartHealth>
  for (const p of BODY_PARTS) parts[p] = { ...h.parts[p] }
  return { ...h, parts }
}

export function normalizeHitPart(part?: string): BodyPartId {
  if (part && (BODY_PARTS as readonly string[]).includes(part)) return part as BodyPartId
  return 'thorax'
}

export function totalHpRatio(h: HealthState): number {
  let cur = 0
  let max = 0
  for (const p of BODY_PARTS) {
    cur += Math.max(0, h.parts[p].hp)
    max += h.parts[p].maxHp
  }
  return cur / max
}

export function hasBleeding(h: HealthState): boolean {
  return BODY_PARTS.some((p) => h.parts[p].bleeding)
}

function checkDeath(h: HealthState): void {
  if (!h.alive) return
  if (h.parts.head.hp <= 0) {
    h.alive = false
    h.deathCause = 'head'
  } else if (h.parts.thorax.hp <= 0) {
    h.alive = false
    h.deathCause = 'thorax'
  }
}

function distributeOverflow(h: HealthState, overflow: number): void {
  const others = BODY_PARTS.filter((p) => h.parts[p].hp > 0)
  if (others.length === 0 || overflow <= 0) return
  const share = (overflow * 0.55) / others.length
  for (const p of others) h.parts[p].hp = Math.max(0, h.parts[p].hp - share)
  checkDeath(h)
}

/** 对单个部位施加肉伤（处理部位打黑后的外溢伤害） */
export function applyRawPartDamage(health: HealthState, part: BodyPartId, amount: number): { health: HealthState; damageToPart: number; overflow: number } {
  const h = cloneHealth(health)
  if (!h.alive || amount <= 0) return { health: h, damageToPart: 0, overflow: 0 }
  const st = h.parts[part]
  if (st.hp <= 0) {
    // 打黑部位再次受击：全部外溢给其他部位
    distributeOverflow(h, amount)
    return { health: h, damageToPart: 0, overflow: amount }
  }
  const absorbed = Math.min(st.hp, amount)
  st.hp = Math.max(0, st.hp - amount)
  const overflow = Math.max(0, amount - absorbed)
  if (overflow > 0 && part !== 'head' && part !== 'thorax') distributeOverflow(h, overflow)
  checkDeath(h)
  return { health: h, damageToPart: absorbed, overflow }
}

export interface ArmorInstanceState {
  armorClass: number
  durability: number
  maxDurability: number
}

export interface BulletHitInput {
  weaponDamage: number
  ammo: AmmoSpec
  hitPart: BodyPartId
  /** 覆盖命中部位的护甲（若有），以及该命中同时穿的另一件（一般护甲与头盔覆盖部位不重叠，此处取单件） */
  protection: ArmorInstanceState | null
  /** 距离 m */
  distance: number
  /** 0..1 穿透判定随机数（由调用方用确定性 RNG 给出） */
  roll: number
}

export interface BulletHitResult {
  healthDelta: number // 仅供日志/UI 参考（本函数不接收完整 HealthState 时返回该部位理论伤害）
  partDamage: number
  armorDurabilityLoss: number
  remainingDurability: number
  penetrated: boolean
  bluntDamage: number
}

/** 纯弹道穿甲计算：返回对命中部位的肉伤与护甲损耗，不修改任何外部状态 */
export function computeBulletHit(input: BulletHitInput): BulletHitResult {
  const { ammo, hitPart, protection, distance, roll } = input
  const partMult: Record<BodyPartId, number> = {
    head: 1.15,
    thorax: 1.0,
    stomach: 0.92,
    leftArm: 0.8,
    rightArm: 0.8,
    leftLeg: 0.82,
    rightLeg: 0.82,
  }
  const distMult = distance <= 80 ? 1 : clamp(1 - (distance - 80) / 450, 0.72, 1)
  const raw = input.weaponDamage * ammo.damageMult * partMult[hitPart] * distMult

  if (!protection) {
    return {
      healthDelta: raw,
      partDamage: raw,
      armorDurabilityLoss: 0,
      remainingDurability: 0,
      penetrated: true,
      bluntDamage: 0,
    }
  }

  const durRatio = protection.maxDurability > 0 ? clamp(protection.durability / protection.maxDurability, 0.1, 1) : 1
  const effectivePen = ammo.penetration * (0.6 + 0.4 * durRatio)
  const threshold = protection.armorClass * 10
  const penProb = clamp((effectivePen - (threshold - 14)) / 28, 0.04, 0.99)
  const penRoll = clamp(roll, 0, 1)
  const penetrated = penRoll < penProb
  const durLoss = clamp(raw * ammo.armorDamage * (penetrated ? 0.32 : 0.65), 0.8, 35)
  const remainingDurability = Math.max(0, protection.durability - durLoss)

  if (penetrated) {
    return { healthDelta: raw, partDamage: raw, armorDurabilityLoss: durLoss, remainingDurability, penetrated: true, bluntDamage: 0 }
  }
  const blunt = raw * clamp(0.14 - protection.armorClass * 0.016, 0.04, 0.12)
  return { healthDelta: blunt, partDamage: blunt, armorDurabilityLoss: durLoss, remainingDurability, penetrated: false, bluntDamage: blunt }
}

export interface ApplyBulletArgs {
  event: DamageEvent
  ammo: AmmoSpec
  protection: ArmorInstanceState | null
  distance: number
  roll: number
}

/** 将一发子弹结算到完整 HealthState（含流血判定与穿甲后出血概率） */
export function applyBulletToHealth(health: HealthState, args: ApplyBulletArgs): { health: HealthState; result: BulletHitResult; causedBleeding: boolean } {
  const hitPart = normalizeHitPart(args.event.hitPart)
  const result = computeBulletHit({
    weaponDamage: args.event.amount,
    ammo: args.ammo,
    hitPart,
    protection: args.protection,
    distance: args.distance,
    roll: args.roll,
  })
  const applied = applyRawPartDamage(health, hitPart, result.partDamage)
  const h = applied.health
  let causedBleeding = false
  if (h.alive && result.penetrated && result.partDamage >= 14) {
    const bleedRoll = (args.roll * 7.31 + 0.17) % 1
    if (bleedRoll < 0.32 && !h.parts[hitPart].bleeding) {
      h.parts[hitPart].bleeding = true
      causedBleeding = true
    }
  }
  return { health: h, result, causedBleeding }
}

/** 流血与止痛药时间推进（dtSec 秒，nowSec 对局时间） */
export function tickHealth(health: HealthState, dtSec: number, nowSec: number): HealthState {
  const h = cloneHealth(health)
  if (!h.alive) return h
  const bleedingParts = BODY_PARTS.filter((p) => h.parts[p].bleeding)
  if (bleedingParts.length === 0) return h
  for (const p of bleedingParts) {
    const st = h.parts[p]
    const drain = 0.9 * dtSec
    if (st.hp > 0) {
      st.hp = Math.max(0, st.hp - drain)
    } else {
      // 该部位已打黑仍在流血 -> 血液从胸腔代偿流失（可导致失血死亡）
      h.parts.thorax.hp = Math.max(0, h.parts.thorax.hp - drain * 0.7)
      h.parts.stomach.hp = Math.max(0, h.parts.stomach.hp - drain * 0.3)
    }
  }
  checkDeath(h)
  if (!h.alive) h.deathCause = h.deathCause ?? 'bleedout'
  void nowSec
  return h
}

export interface MedUseResult {
  health: HealthState
  success: boolean
  message: string
}

export function applyMed(health: HealthState, med: MedSpec, nowSec: number): MedUseResult {
  if (!health.alive) return { health, success: false, message: '已阵亡' }
  const h = cloneHealth(health)
  const didSomething =
    (med.stopsBleeding && hasBleeding(h)) ||
    med.healAmount > 0 ||
    (med.repairsBlackLimb && BODY_PARTS.some((p) => h.parts[p].hp <= 0)) ||
    med.painReliefSec > 0

  if (!didSomething) return { health, success: false, message: '当前无需使用该药品' }

  if (med.repairsBlackLimb) {
    for (const p of BODY_PARTS) {
      if (h.parts[p].hp <= 0 && p !== 'head' && p !== 'thorax') {
        h.parts[p].hp = Math.round(h.parts[p].maxHp * 0.22)
      }
    }
  }

  if (med.healAmount > 0) {
    let budget = med.healAmount
    // 先补胸腔和头部，再补受损最重的部位
    const order: BodyPartId[] = ['thorax', 'head', 'stomach', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']
    for (const p of order) {
      if (budget <= 0) break
      const st = h.parts[p]
      const need = Math.max(0, st.maxHp - st.hp)
      const add = Math.min(need, budget)
      st.hp += add
      budget -= add
    }
  }

  if (med.stopsBleeding) {
    for (const p of BODY_PARTS) h.parts[p].bleeding = false
  }
  if (med.painReliefSec > 0) h.painUntilSec = Math.max(h.painUntilSec, nowSec) + med.painReliefSec
  return { health: h, success: true, message: '治疗完成' }
}

export function isPainRelieved(h: HealthState, nowSec: number): boolean {
  return h.painUntilSec > nowSec
}

/** 腿部/护甲/负重/耐力对移动速度的影响系数 */
export function movementSpeedFactor(h: HealthState, nowSec: number, armorSpeedPenalty: number, weightKg: number, staminaRatio: number): number {
  const pain = isPainRelieved(h, nowSec)
  let factor = 1 - armorSpeedPenalty
  const legPenalty = pain ? 0.08 : 0.28
  if (h.parts.leftLeg.hp <= 0) factor -= legPenalty
  if (h.parts.rightLeg.hp <= 0) factor -= legPenalty
  if (h.parts.stomach.hp <= 0 && !pain) factor -= 0.06
  if (weightKg > 30) factor -= clamp((weightKg - 30) * 0.01, 0, 0.25)
  if (staminaRatio < 0.1) factor -= 0.15
  return clamp(factor, 0.35, 1.1)
}

export function staminaDrainPerSec(weightKg: number, sprinting: boolean): number {
  if (!sprinting) return 0
  return 9.5 + Math.max(0, weightKg - 12) * 0.18
}

// ─── 射击节奏、散布与后坐 ─────────────────────────────────────────────────

export function shotIntervalSec(weapon: WeaponStats): number {
  return 60 / Math.max(30, weapon.rpm)
}

export interface SpreadContext {
  ads: boolean
  speedMps: number
  crouch: boolean
  /** 0..1 连续射击热量 */
  heat: number
  /** 手臂黑掉后未吃止痛药的程度 0..1 */
  armPenalty: number
}

export function effectiveSpreadRad(weapon: WeaponStats, ctx: SpreadContext): number {
  let s = weapon.spread
  if (ctx.ads) s *= 0.3
  else s *= 1.35
  if (ctx.crouch) s *= 0.78
  s += Math.min(0.028, ctx.speedMps * 0.0032)
  s += ctx.heat * 0.022
  s += ctx.armPenalty * 0.02
  return s
}

/** 确定性第 N 发的后坐偏移（仰角上跳 pitchKick 为正，水平偏移 yawKick 左右摆动） */
export function recoilKickForShot(weapon: WeaponStats, shotIndex: number, heat: number, ads: boolean, armPenalty: number): { pitchKick: number; yawKick: number } {
  const mult = (ads ? 0.68 : 1) * (1 + armPenalty * 0.6)
  const base = weapon.recoil
  const ramp = 0.75 + Math.min(1, heat * 1.4) * 0.6
  const pitchKick = base * ramp * mult * (0.85 + 0.3 * Math.abs(Math.sin(shotIndex * 1.7)))
  const horizontal = Math.sin(shotIndex * 2.39996 + 0.7) * base * 0.62 * mult
  return { pitchKick, yawKick: horizontal }
}

/** 将子弹方向按半锥角散布扰动（传入两个 0..1 随机数保证纯函数） */
export function applySpreadDirection(dir: [number, number, number], spreadRad: number, r1: number, r2: number): [number, number, number] {
  // 构造正交基
  const up: [number, number, number] = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]
  // right = normalize(cross(dir, up))
  const rx = dir[1] * up[2] - dir[2] * up[1]
  const ry = dir[2] * up[0] - dir[0] * up[2]
  const rz = dir[0] * up[1] - dir[1] * up[0]
  const rl = Math.hypot(rx, ry, rz) || 1
  const right: [number, number, number] = [rx / rl, ry / rl, rz / rl]
  // u = cross(right, dir)
  const ux = right[1] * dir[2] - right[2] * dir[1]
  const uy = right[2] * dir[0] - right[0] * dir[2]
  const uz = right[0] * dir[1] - right[1] * dir[0]

  const angle = r1 * Math.PI * 2
  const radius = Math.sqrt(r2) * spreadRad
  const ox = Math.cos(angle) * radius
  const oy = Math.sin(angle) * radius
  const x = dir[0] + right[0] * ox + ux * oy
  const y = dir[1] + right[1] * ox + uy * oy
  const z = dir[2] + right[2] * ox + uz * oy
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
