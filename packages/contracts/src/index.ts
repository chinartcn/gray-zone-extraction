/**
 * @gray-zone/contracts — 零依赖纯类型 + 纯函数契约。
 * 边界：不 import three，不 import 任何二进制资产。
 *
 * 坐标系约定：
 * - 所有逻辑包内部一律使用 three.js 世界系（Y-up，米，右手系），-Z 为正前方。
 * - Sculta 源文件（Z-up）在资产构建导出 GLB 时已完成 Z-up -> Y-up 转换；
 *   纯逻辑包不接触建模坐标，唯一需要的纯转换函数由本文件显式提供并做单测。
 */

export type ItemId = string
export type ModelKey = string // 逻辑包只认字符串，不碰二进制
export type RaidId = string
export type Seed = string

export interface WeaponStats {
  id: ItemId
  calibre: string
  fireMode: 'semi' | 'auto' | 'bolt' | 'burst'
  rpm: number
  magazine: number
  damage: number
  spread: number
  recoil: number
  attachments: ItemId[]
}

export interface Shot {
  id: string
  shooter: string
  origin: [number, number, number]
  direction: [number, number, number]
  energy: number
  calibre: string
  tick: number
}

export interface DamageEvent {
  target: string
  amount: number
  hitPart?: string
  source: string
}

export interface LootRoll {
  seed: Seed
  sourceId: string
  entries: { itemId: ItemId; quantity: number }[]
}

/**
 * 撤离结算：
 * - success=true：carriedOut 为成功带出的全部物品（含安全箱），lost 为 []。
 * - success=false（阵亡/超时）：carriedOut 为安全箱中幸存带回的物品，lost 为其余丢失的物品。
 */
export interface ExtractionResult {
  raidId: RaidId
  success: boolean
  carriedOut: ItemId[]
  lost: ItemId[]
}

export interface SaveSnapshot {
  version: number
  seed: Seed
  raidId?: RaidId
  data: unknown // 具体形状由实现方定
}

export type Vec3 = [number, number, number]

export const TICK_RATE = 20
export const TICK_MS = 1000 / TICK_RATE

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

export function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s]
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  const x = a[1] * b[2] - a[2] * b[1]
  const y = a[2] * b[0] - a[0] * b[2]
  const z = a[0] * b[1] - a[1] * b[0]
  return [x === 0 ? 0 : x, y === 0 ? 0 : y, z === 0 ? 0 : z]
}

export function len3(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2])
}

export function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export function norm3(a: Vec3): Vec3 {
  const l = len3(a)
  if (l < 1e-9) return [0, 0, 0]
  return [a[0] / l, a[1] / l, a[2] / l]
}

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/** 水平朝向（yaw，弧度，绕 +Y）下的正前方单位向量。yaw=0 时为 -Z。 */
export function forwardFromYaw(yaw: number): Vec3 {
  return [-Math.sin(yaw), 0, -Math.cos(yaw)]
}

function noNegZero(n: number): number {
  return Object.is(n, -0) ? 0 : n
}

/** Sculta Z-up 右手系 -> three.js Y-up 右手系： (x, y, z) -> (x, z, -y) */
export function zUpToYUp(v: Vec3): Vec3 {
  return [noNegZero(v[0]), noNegZero(v[2]), noNegZero(-v[1])]
}

/** three.js Y-up -> Sculta Z-up： (x, y, z) -> (x, -z, y) */
export function yUpToZUp(v: Vec3): Vec3 {
  return [noNegZero(v[0]), noNegZero(-v[2]), noNegZero(v[1])]
}

/** FNV-1a 32-bit 字符串散列（纯函数、跨平台稳定） */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export type RngFn = () => number

/** 纯 mulberry32 PRNG，返回 [0, 1) */
export function createMulberry32(seed: string): RngFn {
  let a = hashSeed(seed)
  return function next(): number {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function rngInt(rng: RngFn, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min
}

/** 状态外置的 mulberry32：直接在普通可序列化对象上推进 rngState 字段（适合放进 RaidState） */
export function nextSeeded(holder: { rngState: number }): number {
  let a = holder.rngState | 0
  holder.rngState = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function pickWeighted<T>(rng: RngFn, items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((s, w) => s + w, 0)
  if (items.length === 0 || total <= 0) throw new Error('pickWeighted: empty or zero-weight input')
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] ?? 0
    if (r <= 0) return items[i]!
  }
  return items[items.length - 1]!
}

/** 射线与球求最近正向交点距离，未命中返回 null */
export function raySphereDistance(origin: Vec3, dir: Vec3, center: Vec3, radius: number): number | null {
  const oc = sub3(origin, center)
  const b = dot3(oc, dir)
  const c = dot3(oc, oc) - radius * radius
  const disc = b * b - c
  if (disc < 0) return null
  const t = -b - Math.sqrt(disc)
  return t >= 0 ? t : null
}

/** 射线与轴对齐包围盒求最近正向交点距离（slab 法），未命中返回 null */
export function rayAabbDistance(origin: Vec3, dir: Vec3, min: Vec3, max: Vec3): number | null {
  let tmin = 0
  let tmax = Infinity
  for (let i = 0; i < 3; i++) {
    const d = dir[i]!
    const o = origin[i]!
    if (Math.abs(d) < 1e-9) {
      if (o < min[i]! || o > max[i]!) return null
    } else {
      let t1 = (min[i]! - o) / d
      let t2 = (max[i]! - o) / d
      if (t1 > t2) [t1, t2] = [t2, t1]
      tmin = Math.max(tmin, t1)
      tmax = Math.min(tmax, t2)
      if (tmin > tmax) return null
    }
  }
  return tmin
}
