/**
 * 可复用场景模块（地图无关的建筑/堆场/掩体拼装件）。
 * 后续 5 张地图可直接复用这些模块拼装，只需提供分区坐标与容器原型。
 * 坐标约定：Y-up、米制；平面 Y=0 为地面。
 */
import type { Vec3 } from '@gray-zone/contracts'
import type { ContainerSpawnSpec } from '@gray-zone/raid'

export type BoxMaterialKind =
  | 'concrete'
  | 'floor'
  | 'metal'
  | 'trim'
  | 'dark'
  | 'redDoor'
  | 'greenAccent'
  | 'blueMetal'
  | 'yellowCrane'
  | 'rustSteel'
  | 'shipHull'
  | 'shipWhite'
  | 'hullRed'
  | 'wood'
  | 'screen'
  | 'invisible'

export interface MapStaticBox {
  position: Vec3
  size: Vec3
  quaternion?: [number, number, number, number]
  material: BoxMaterialKind
  /** 可选标签：'furniture' 表示室内家具，便于测试防重叠与检查 */
  tag?: string
}

export interface MapProp {
  modelKey: string
  position: Vec3
  rotY: number
  tintHex?: number
}

export interface MapSign {
  text: string
  position: Vec3
  rotY: number
  width: number
  bg: string
  fg: string
}

export type Side = 'north' | 'south' | 'east' | 'west'

export interface Opening {
  side: Side
  offset: number
  width: number
  height: number
  sill?: number
}

export interface BuildingOpts {
  cx: number
  cz: number
  width: number
  depth: number
  height: number
  openings?: Opening[]
  roof?: boolean
  thickness?: number
  matKind?: BoxMaterialKind
  slab?: boolean
}

export function addBoxInto(
  out: MapStaticBox[],
  position: Vec3,
  size: Vec3,
  material: BoxMaterialKind,
  quaternion?: [number, number, number, number],
  tag?: string,
): void {
  const b: MapStaticBox = { position, size, material }
  if (quaternion) b.quaternion = quaternion
  if (tag) b.tag = tag
  out.push(b)
}

/** 在墙段上按门窗开口切分，产出与视觉完全一致的实体碰撞盒 */
export function addWallRunInto(
  out: MapStaticBox[],
  axis: 'x' | 'z',
  fixedCoord: number,
  startAlong: number,
  endAlong: number,
  y0: number,
  y1: number,
  thickness: number,
  mat: BoxMaterialKind,
): void {
  if (endAlong - startAlong < 0.02 || y1 - y0 < 0.02) return
  const midAlong = (startAlong + endAlong) / 2
  const len = endAlong - startAlong
  if (axis === 'x') addBoxInto(out, [midAlong, (y0 + y1) / 2, fixedCoord], [len, y1 - y0, thickness], mat)
  else addBoxInto(out, [fixedCoord, (y0 + y1) / 2, midAlong], [thickness, y1 - y0, len], mat)
}

export function buildWallSideInto(
  out: MapStaticBox[],
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  t: number,
  side: Side,
  openings: Opening[],
  mat: BoxMaterialKind,
): void {
  const isX = side === 'north' || side === 'south'
  const halfL = (isX ? w : d) / 2
  const fixed = side === 'north' ? cz - d / 2 : side === 'south' ? cz + d / 2 : side === 'west' ? cx - w / 2 : cx + w / 2
  const axis = isX ? 'x' : 'z'
  const sideOpens = openings
    .filter((o) => o.side === side)
    .map((o) => ({ s: Math.max(-halfL, o.offset - o.width / 2), e: Math.min(halfL, o.offset + o.width / 2), sill: o.sill ?? 0, top: (o.sill ?? 0) + o.height }))
    .sort((a, b) => a.s - b.s)

  let cursor = -halfL
  for (const o of sideOpens) {
    const leftStart = (isX ? cx : cz) + cursor
    const leftEnd = (isX ? cx : cz) + o.s
    addWallRunInto(out, axis, fixed, leftStart, leftEnd, 0, h, t, mat)
    if (o.sill > 0) addWallRunInto(out, axis, fixed, leftEnd, (isX ? cx : cz) + o.e, 0, o.sill, t, mat)
    if (o.top < h) addWallRunInto(out, axis, fixed, leftEnd, (isX ? cx : cz) + o.e, o.top, h, t, mat)
    cursor = o.e
  }
  addWallRunInto(out, axis, fixed, (isX ? cx : cz) + cursor, (isX ? cx : cz) + halfL, 0, h, t, mat)
}

/** 可复用建筑模块：带门窗开口切分、地板、屋顶的实心碰撞体集合 */
export function buildBuildingInto(out: MapStaticBox[], opts: BuildingOpts): void {
  const { cx, cz, width: w, depth: d, height: h, openings = [], thickness: t = 0.4, matKind = 'concrete', roof = true, slab = true } = opts
  // 底板顶面抬到 y=0.02，避免与地面（顶面 y=0）共面闪烁；0.02m 高差不影响 KCC 通行
  if (slab) addBoxInto(out, [cx, -0.04, cz], [w + 0.6, 0.12, d + 0.6], 'floor')
  buildWallSideInto(out, cx, cz, w, d, h, t, 'north', openings, matKind)
  buildWallSideInto(out, cx, cz, w, d, h, t, 'south', openings, matKind)
  buildWallSideInto(out, cx, cz, w, d, h, t, 'east', openings, matKind)
  buildWallSideInto(out, cx, cz, w, d, h, t, 'west', openings, matKind)
  if (roof) addBoxInto(out, [cx, h + 0.15, cz], [w + 0.7, 0.3, d + 0.7], 'dark')
}

/** 斜坡：从 (x, y0, zStart) 升到 (x, y1, zEnd)，坡面宽度 width */
export function addRampInto(
  out: MapStaticBox[],
  x: number,
  y0: number,
  zStart: number,
  y1: number,
  zEnd: number,
  width: number,
  thickness = 0.22,
): void {
  const run = Math.abs(zEnd - zStart)
  const rise = y1 - y0
  const len = Math.hypot(run, rise)
  const goingNorth = zEnd < zStart
  const theta = goingNorth ? Math.atan2(rise, run) : -Math.atan2(rise, run)
  const q: [number, number, number, number] = [Math.sin(theta / 2), 0, 0, Math.cos(theta / 2)]
  const ny = Math.cos(theta)
  const nz = Math.sin(theta)
  const cy = (y0 + y1) / 2 - (thickness / 2) * ny
  const cz = (zStart + zEnd) / 2 - (thickness / 2) * nz
  addBoxInto(out, [x, cy, cz], [width, thickness, len], 'concrete', q)
}

/** 集装箱堆场模块：支持多层堆垛与配色轮转 */
export function buildContainerYard(
  props: MapProp[],
  defs: readonly { x: number; z: number; rot: number; stack: number }[],
  tints: readonly number[],
  levelHeight = 2.6,
): number {
  let seq = 0
  for (const d of defs) {
    for (let level = 0; level < d.stack; level++) {
      props.push({ modelKey: 'world/container', position: [d.x, level * levelHeight, d.z], rotY: d.rot, tintHex: tints[seq++ % tints.length] })
    }
  }
  return seq
}

/** 混凝土隔离墩掩体线（成对摆放） */
export function placeBarrierLine(props: MapProp[], x: number, z: number, r: number): void {
  props.push({ modelKey: 'world/jersey_barrier', position: [x, 0, z], rotY: r })
  props.push({ modelKey: 'world/jersey_barrier', position: [x + Math.sin(r) * 2.5, 0, z + Math.cos(r) * 2.5], rotY: r })
}

/** 报废汽车掩体群（按坐标和弦染色） */
export function placeCarWrecks(
  props: MapProp[],
  placements: readonly [number, number, number][],
  tints: readonly number[] = [0x3f5668, 0x6b3d32, 0x3c4238, 0x5c5f66, 0x7b6b45],
): void {
  for (const [x, z, r] of placements) {
    props.push({ modelKey: 'world/car_wreck', position: [x, 0, z], rotY: r, tintHex: tints[Math.abs(Math.round(x + z)) % tints.length] })
  }
}

/** 沙袋掩体线 */
export function placeSandbagLine(props: MapProp[], placements: readonly [number, number, number][]): void {
  for (const [x, z, r] of placements) props.push({ modelKey: 'world/sandbag_wall', position: [x, 0, z], rotY: r })
}

/** 战利品容器放置器：统一生成 sourceId 与位置，便于地图复用 */
export function createContainerSpawner(prefix = 'c'): {
  place: (archetypeId: string, x: number, y: number, z: number, rotY?: number, tag?: string) => ContainerSpawnSpec
  reset: () => void
} {
  let seq = 1
  return {
    place(archetypeId, x, y, z, rotY = 0, tag = prefix) {
      return { sourceId: `${tag}-${String(seq++).padStart(3, '0')}`, archetypeId, position: [x, y, z], rotY }
    },
    reset() {
      seq = 1
    },
  }
}
