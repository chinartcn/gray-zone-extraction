import type { Vec3 } from '@gray-zone/contracts'
import type { BotSpawnSpec, ContainerSpawnSpec, DoorSpec, ExtractionSpec, SwitchSpec } from '@gray-zone/raid'

export const MAP_HALF_SIZE = 95
export const CUSTOMS_MID_TOP_Y = 3.52

export type BoxMaterialKind = 'concrete' | 'floor' | 'metal' | 'trim' | 'dark' | 'redDoor' | 'greenAccent' | 'blueMetal'

export interface MapStaticBox {
  position: Vec3
  size: Vec3
  quaternion?: [number, number, number, number]
  material: BoxMaterialKind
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

export interface PlayerSpawnOption {
  name: string
  position: Vec3
  yaw: number
}

export interface MapDefinition {
  staticBoxes: MapStaticBox[]
  props: MapProp[]
  signs: MapSign[]
  lampPositions: Vec3[]
  extractions: ExtractionSpec[]
  doors: DoorSpec[]
  doorColliderSizes: Record<string, Vec3>
  switches: SwitchSpec[]
  containerSpawns: ContainerSpawnSpec[]
  botSpawns: BotSpawnSpec[]
  playerSpawns: PlayerSpawnOption[]
  landmarks: { name: string; x: number; z: number }[]
  roadRects: { cx: number; cz: number; w: number; d: number }[]
}

type Side = 'north' | 'south' | 'east' | 'west'
interface Opening {
  side: Side
  offset: number
  width: number
  height: number
  sill?: number
}

interface BuildingOpts {
  cx: number
  cz: number
  width: number // X 全宽
  depth: number // Z 全深
  height: number
  openings?: Opening[]
  roof?: boolean
  thickness?: number
  matKind?: BoxMaterialKind
  slab?: boolean
}

const out: MapStaticBox[] = []
const props: MapProp[] = []
const signs: MapSign[] = []
const lampPositions: Vec3[] = []
const containerSpawns: ContainerSpawnSpec[] = []

function addBox(position: Vec3, size: Vec3, material: BoxMaterialKind, quaternion?: [number, number, number, number]) {
  const b: MapStaticBox = { position, size, material }
  if (quaternion) b.quaternion = quaternion
  out.push(b)
}

/** 在墙段上按门窗开口切分，产出与视觉完全一致的实体碰撞盒 */
function addWallRun(axis: 'x' | 'z', fixedCoord: number, startAlong: number, endAlong: number, y0: number, y1: number, thickness: number, mat: BoxMaterialKind) {
  if (endAlong - startAlong < 0.02 || y1 - y0 < 0.02) return
  const midAlong = (startAlong + endAlong) / 2
  const len = endAlong - startAlong
  if (axis === 'x') addBox([midAlong, (y0 + y1) / 2, fixedCoord], [len, y1 - y0, thickness], mat)
  else addBox([fixedCoord, (y0 + y1) / 2, midAlong], [thickness, y1 - y0, len], mat)
}

function buildWallSide(cx: number, cz: number, w: number, d: number, h: number, t: number, side: Side, openings: Opening[], mat: BoxMaterialKind) {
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
    // 开口左侧实墙（用世界沿轴坐标）
    const leftStart = (isX ? cx : cz) + cursor
    const leftEnd = (isX ? cx : cz) + o.s
    addWallRun(axis, fixed, leftStart, leftEnd, 0, h, t, mat)
    if (o.sill > 0) addWallRun(axis, fixed, leftEnd, (isX ? cx : cz) + o.e, 0, o.sill, t, mat)
    if (o.top < h) addWallRun(axis, fixed, leftEnd, (isX ? cx : cz) + o.e, o.top, h, t, mat)
    cursor = o.e
  }
  addWallRun(axis, fixed, (isX ? cx : cz) + cursor, (isX ? cx : cz) + halfL, 0, h, t, mat)
}

function buildBuilding(opts: BuildingOpts) {
  const { cx, cz, width: w, depth: d, height: h, openings = [], thickness: t = 0.4, matKind = 'concrete', roof = true, slab = true } = opts
  if (slab) addBox([cx, -0.06, cz], [w + 0.6, 0.12, d + 0.6], 'floor')
  buildWallSide(cx, cz, w, d, h, t, 'north', openings, matKind)
  buildWallSide(cx, cz, w, d, h, t, 'south', openings, matKind)
  buildWallSide(cx, cz, w, d, h, t, 'east', openings, matKind)
  buildWallSide(cx, cz, w, d, h, t, 'west', openings, matKind)
  if (roof) addBox([cx, h + 0.15, cz], [w + 0.7, 0.3, d + 0.7], 'dark')
}

/** 斜坡：从 (x, y0, zStart) 升到 (x, y1, zEnd)，坡面宽度 width */
function addRamp(x: number, y0: number, zStart: number, y1: number, zEnd: number, width: number, thickness = 0.22) {
  const run = Math.abs(zEnd - zStart)
  const rise = y1 - y0
  const len = Math.hypot(run, rise)
  // 角度使 -Z 端抬高：要求 zEnd < zStart（向北升高），否则调整四元数符号
  const goingNorth = zEnd < zStart
  const theta = goingNorth ? Math.atan2(rise, run) : -Math.atan2(rise, run)
  const q: [number, number, number, number] = [Math.sin(theta / 2), 0, 0, Math.cos(theta / 2)]
  const nx = 0
  const ny = Math.cos(theta)
  const nz = Math.sin(theta)
  const midSurfY = (y0 + y1) / 2
  const midSurfZ = (zStart + zEnd) / 2
  const cy = midSurfY - (thickness / 2) * ny
  const cz = midSurfZ - (thickness / 2) * nz
  addBox([x, cy, cz], [width, thickness, len], 'concrete', q)
}

let containerSeq = 0
function placeContainer(x: number, z: number, rotY: number, stackLevel = 0, tintHex?: number, withPhysics = true) {
  // 集装箱模型原点在底面，高度约 2.6m；上下堆叠时叠在下一层之上
  const baseY = stackLevel * 2.6
  void withPhysics
  props.push({ modelKey: 'world/container', position: [x, baseY, z], rotY, ...(tintHex ? { tintHex } : {}) })
}

function addProp(modelKey: string, x: number, y: number, z: number, rotY = 0, tintHex?: number) {
  props.push({ modelKey, position: [x, y, z], rotY, ...(tintHex !== undefined ? { tintHex } : {}) })
}

let crateSeq = 1
function loot(archetypeId: string, x: number, y: number, z: number, rotY = 0, prefix = 'c') {
  const sourceId = `${prefix}-${String(crateSeq++).padStart(3, '0')}`
  containerSpawns.push({ sourceId, archetypeId, position: [x, y, z], rotY })
}

export function buildMapDefinition(): MapDefinition {
  out.length = 0
  props.length = 0
  signs.length = 0
  lampPositions.length = 0
  containerSpawns.length = 0
  crateSeq = 1
  containerSeq = 0
  void containerSeq

  // ── 地面与围墙 ──────────────────────────────────────────────────────────
  addBox([0, -0.5, 0], [240, 1, 240], 'floor') // 顶面 Y=0
  const wallH = 6
  addBox([0, wallH / 2, -96], [194, wallH, 1], 'concrete')
  addBox([0, wallH / 2, 96], [194, wallH, 1], 'concrete')
  addBox([-96, wallH / 2, 0], [1, wallH, 192], 'concrete')
  addBox([96, wallH / 2, 0], [1, wallH, 192], 'concrete')

  const roadRects = [
    { cx: 18, cz: 0, w: 10, d: 192 }, // 南北主干道
    { cx: 0, cz: 18, w: 192, d: 10 }, // 东西主干道
    { cx: 0, cz: -22, w: 150, d: 7 }, // 海关南侧连接路
  ]

  // ── 海关大楼（双层，一楼西北角红卡房，东侧室内坡道上二楼） ─────────────
  buildBuilding({
    cx: 0, cz: -38, width: 28, depth: 20, height: 6.8, roof: true, slab: true, matKind: 'concrete',
    openings: [
      { side: 'south', offset: -6, width: 2.6, height: 2.7 },
      { side: 'south', offset: 8, width: 2.6, height: 2.7 },
      { side: 'west', offset: 3, width: 2.4, height: 2.7 },
      { side: 'east', offset: -3, width: 2.4, height: 2.7 },
      { side: 'south', offset: 1, width: 2.6, height: 1.5, sill: 4.4 },
      { side: 'south', offset: -11, width: 2.6, height: 1.5, sill: 4.4 },
      { side: 'north', offset: 4, width: 3.0, height: 1.5, sill: 4.4 },
      { side: 'north', offset: -6, width: 3.0, height: 1.5, sill: 4.4 },
      { side: 'north', offset: 0, width: 2.2, height: 1.4, sill: 1.2 },
    ],
  })
  // 二层楼板（西侧主体 + 东北延伸，东侧留 x∈[8.8,13.8] 做坡道井）
  addBox([-2.5, 3.4, -38], [22.6, 0.24, 19.4], 'floor') // 顶面 y = 3.52
  // 室内坡道：从 (10.8, 0.02, -29.5) 升到 (10.8, 3.52, -43.8)
  addRamp(10.8, 0.02, -29.5, CUSTOMS_MID_TOP_Y, -43.8, 3.2)
  // 二层栏杆（围绕坡道井口防跌落的矮栏，留出上楼口）
  addBox([8.8, CUSTOMS_MID_TOP_Y + 0.55, -39], [0.15, 1.1, 9.4], 'trim')
  // 一楼西北角：红卡档案室（x ∈ [-13.8, -2.5], z ∈ [-47.8, -37.5]）
  const roomZ = -37.5
  const doorX = -6.0
  const doorW = 1.7
  const roomH = 3.3
  // 前墙两段 + 门楣
  addWallRun('x', roomZ, -13.8, doorX - doorW / 2, 0, roomH, 0.3, 'trim')
  addWallRun('x', roomZ, doorX + doorW / 2, -2.5, 0, roomH, 0.3, 'trim')
  addWallRun('x', roomZ, doorX - doorW / 2, doorX + doorW / 2, 2.3, roomH, 0.3, 'trim')
  // 东侧隔墙
  addWallRun('z', -2.5, -47.8, roomZ, 0, roomH, 0.3, 'trim')
  // 红门本身（与 doorColliderSizes 对应）
  const doorPos: Vec3 = [doorX, 1.15, roomZ]
  const doorSize: Vec3 = [doorW, 2.3, 0.14]
  addBox(doorPos, doorSize, 'redDoor')
  // 注意：上面 addBox 把红门放进了 staticBoxes；门禁要能移除，改由专门 door 碰撞体处理 -> 移除该 staticBox
  out.pop()

  signs.push({ text: '海关大楼', position: [0, 5.8, -27.7], rotY: 0, width: 8, bg: '#1c2733', fg: '#f0d494' })
  signs.push({ text: '档案室 · 刷卡门禁', position: [-6, 2.72, -37.3], rotY: 0, width: 3.2, bg: '#6e1717', fg: '#ffffff' })

  lampPositions.push([0, 3.05, -34], [7, 3.05, -34], [3, 3.05, -44], [-8, 3.05, -43], [0, 6.4, -38], [-8, 6.4, -38])

  // 红卡房内顶级战利品
  containerSpawns.push({ sourceId: 'red-safe-1', archetypeId: 'red_safe', position: [-11.2, 0, -45.2], rotY: Math.PI })
  containerSpawns.push({ sourceId: 'red-safe-2', archetypeId: 'red_safe', position: [-8.4, 0, -45.2], rotY: Math.PI })
  loot('safe', -11.5, 0, -40.5, 0, 'red')
  loot('crate_weapon', -4.6, 0, -45.4, 0, 'red')
  loot('crate_military', -3.6, 0, -40.2, 0, 'red')

  // 海关一楼散点物资
  loot('safe', 4.5, 0, -45, 0.2, 'cus')
  loot('duffel', -0.5, 0, -44, 0.5, 'cus')
  loot('medcase', 6.5, 0, -39.5, 0, 'cus')
  loot('crate_wood', -10.5, 0, -31, 0, 'cus')
  loot('crate_wood', 3.5, 0, -31, 0.3, 'cus')
  loot('crate_military', 11.5, 0, -45, 0, 'cus')

  // 海关二楼物资（y = CUSTOMS_MID_TOP_Y）
  loot('crate_military', -10, CUSTOMS_MID_TOP_Y, -44, 0.2, '2f')
  loot('crate_military', 4, CUSTOMS_MID_TOP_Y, -45, 0, '2f')
  loot('crate_weapon', -6, CUSTOMS_MID_TOP_Y, -40, 1.57, '2f')
  loot('crate_weapon', 6, CUSTOMS_MID_TOP_Y, -32, 0, '2f')
  loot('medcase', -11, CUSTOMS_MID_TOP_Y, -32, 0, '2f')
  addProp('world/sandbag_wall', -5, CUSTOMS_MID_TOP_Y, -29.3, 0)
  addProp('world/sandbag_wall', 4, CUSTOMS_MID_TOP_Y, -29.3, 0)

  // ── 仓库 A（西北）与仓库 B（东南偏东） ──────────────────────────────────
  buildBuilding({
    cx: -46, cz: -58, width: 22, depth: 15, height: 6.2, roof: true, matKind: 'concrete',
    openings: [
      { side: 'south', offset: -5.5, width: 5.2, height: 4.4 },
      { side: 'south', offset: 5.5, width: 5.2, height: 4.4 },
      { side: 'east', offset: 0, width: 4.5, height: 4.2 },
      { side: 'west', offset: 0, width: 2.2, height: 2.4 },
    ],
  })
  signs.push({ text: '仓库 A · 西区', position: [-46, 5.2, -50.2], rotY: 0, width: 7, bg: '#2b2f27', fg: '#e6e0c8' })
  lampPositions.push([-50, 5.4, -58], [-41, 5.4, -58])
  for (const [dx, dz, type] of [
    [-8, -4, 'crate_military'], [-5.5, -4, 'crate_wood'], [-2, -5, 'crate_weapon'], [3, -4.5, 'crate_wood'], [7, -3, 'crate_military'],
    [-7, 1, 'duffel'], [-3, 3, 'crate_wood'], [2, 2, 'medcase'], [6, 3.5, 'crate_weapon'], [8, -0.5, 'duffel'], [0, -1, 'safe'],
  ] as const) {
    loot(type, -46 + dx, 0, -58 + dz, 0.1 * dx, 'wa')
  }
  addProp('world/sandbag_wall', -38, 0, -48, 0.3)

  buildBuilding({
    cx: 48, cz: 38, width: 22, depth: 15, height: 6.2, roof: true, matKind: 'concrete',
    openings: [
      { side: 'west', offset: -3, width: 5.0, height: 4.4 },
      { side: 'north', offset: 0, width: 5.0, height: 4.4 },
      { side: 'south', offset: 4, width: 2.4, height: 2.6 },
    ],
  })
  signs.push({ text: '仓库 B · 东区', position: [37.2, 5.2, 38], rotY: -Math.PI / 2, width: 7, bg: '#2b2f27', fg: '#e6e0c8' })
  lampPositions.push([44, 5.4, 38], [52, 5.4, 38])
  for (const [dx, dz, type] of [
    [-6, -4, 'crate_weapon'], [-2, -4, 'crate_military'], [4, -3, 'crate_wood'], [7, 0, 'safe'], [-5, 2, 'crate_wood'],
    [-1, 4, 'duffel'], [4, 4, 'crate_military'], [8, -4, 'medcase'], [-7, -1, 'duffel'],
  ] as const) {
    loot(type, 48 + dx, 0, 38 + dz, 0.2, 'wb')
  }

  // ── 加油站（东） ────────────────────────────────────────────────────────
  buildBuilding({
    cx: 44, cz: -14, width: 14, depth: 10, height: 4.2, roof: true, matKind: 'concrete',
    openings: [
      { side: 'west', offset: 0, width: 2.2, height: 2.6 },
      { side: 'south', offset: -3, width: 2.2, height: 2.6 },
      { side: 'south', offset: 2, width: 2.6, height: 1.4, sill: 1.0 },
      { side: 'north', offset: 0, width: 2.4, height: 1.3, sill: 1.1 },
    ],
  })
  signs.push({ text: '加油站便利超市', position: [36.9, 3.5, -14], rotY: -Math.PI / 2, width: 5.6, bg: '#8a2318', fg: '#fff6d6' })
  lampPositions.push([44, 3.7, -14])
  loot('safe', 48.5, 0, -17, 0, 'gas')
  loot('medcase', 48, 0, -11, 0.3, 'gas')
  loot('duffel', 41, 0, -11, 0, 'gas')
  loot('crate_wood', 41, 0, -17.5, 0, 'gas')
  loot('duffel', 46, 0, -17.5, 0, 'gas')
  // 加油棚与油泵
  addBox([28, 4.8, -14], [13, 0.35, 12], 'trim')
  for (const px of [23.5, 32.5]) {
    for (const pz of [-19, -9]) addBox([px, 2.4, pz], [0.32, 4.8, 0.32], 'metal')
  }
  for (const pz of [-17, -11]) {
    addBox([27.5, 0.08, pz], [1.6, 0.16, 3.2], 'concrete')
    addBox([27.5, 0.85, pz], [0.6, 1.4, 0.55], 'redDoor')
    loot('duffel', 29.3, 0, pz + 1.4, 0.6, 'gas')
  }
  for (const [bx, bz] of [[21, -21], [21.8, -20.5], [34, -7], [34.7, -7.4]] as const) addProp('world/barrel', bx, 0, bz, 0.3)

  // ── 集装箱堆场（中西部） ────────────────────────────────────────────────
  const containerTints = [0x2f6b6e, 0x8c3b2e, 0x2b4f78, 0x4f5b36, 0x9a7b2c, 0x5c626b]
  const yardDefs: { x: number; z: number; rot: number; stack: number }[] = [
    { x: -48, z: 2, rot: Math.PI / 2, stack: 2 },
    { x: -41, z: 2, rot: Math.PI / 2, stack: 1 },
    { x: -34, z: 2, rot: Math.PI / 2, stack: 2 },
    { x: -48, z: 12, rot: Math.PI / 2, stack: 1 },
    { x: -41, z: 12, rot: Math.PI / 2, stack: 2 },
    { x: -34, z: 12, rot: Math.PI / 2, stack: 0 },
    { x: -48, z: 28, rot: 0, stack: 1 },
    { x: -37, z: 28, rot: 0, stack: 2 },
    { x: -26, z: 28, rot: 0, stack: 1 },
    { x: -58, z: 22, rot: Math.PI / 2, stack: 1 },
    { x: -62, z: -26, rot: 0, stack: 1 },
    { x: -55, z: -28, rot: 0, stack: 0 },
  ]
  for (const d of yardDefs) {
    for (let level = 0; level < d.stack; level++) {
      placeContainer(d.x, d.z, d.rot, level, containerTints[(containerSeq++) % containerTints.length]!)
    }
  }
  loot('duffel', -44.5, 0, 2, 0.2, 'cy')
  loot('duffel', -37.5, 0, 12, -0.4, 'cy')
  loot('crate_military', -44.5, 0, 7, 0, 'cy')
  loot('crate_wood', -44.5, 0, 22, 0, 'cy')
  loot('crate_military', -30, 0, 22, 0.4, 'cy')
  loot('crate_weapon', -54, 0, 16, 0.9, 'cy')
  loot('duffel', -53, 0, 27, 1.2, 'cy')
  loot('medcase', -36, 0, 5, 0, 'cy')
  loot('crate_wood', -28, 0, -4, 0.2, 'cy')
  loot('crate_military', -63, 0, -19, 0.5, 'cy')
  loot('duffel', -31, 0, 36, 0.1, 'cy')
  loot('crate_weapon', -43, 0, -8, 0.7, 'cy')

  // ── 配电房与电闸（西部） ────────────────────────────────────────────────
  buildBuilding({
    cx: -68, cz: -8, width: 8, depth: 7, height: 3.6, roof: true, matKind: 'blueMetal',
    openings: [{ side: 'east', offset: 0, width: 2.0, height: 2.5 }, { side: 'south', offset: 0, width: 2.2, height: 1.4, sill: 1.0 }],
  })
  signs.push({ text: '配电房 · 地下掩体电闸', position: [-63.7, 3.0, -8], rotY: Math.PI / 2, width: 5.5, bg: '#243824', fg: '#b8ff9e' })
  lampPositions.push([-68, 3.2, -8])
  // 电闸箱（小静态碰撞盒，交互位置）
  addBox([-68, 1.2, -10.8], [0.8, 1.1, 0.35], 'greenAccent')
  loot('crate_military', -69.5, 0, -6.2, 0.4, 'sub')
  loot('crate_wood', -65.5, 0, -5.8, 0, 'sub')
  addProp('world/jersey_barrier', -62, 0, -13, 0.2)
  addProp('world/jersey_barrier', -62, 0, -3, -0.2)

  // ── 地下掩体撤离点（东北） ──────────────────────────────────────────────
  const bunkerPos: Vec3 = [70, 0, -64]
  addBox([bunkerPos[0], 1.8, bunkerPos[2] - 4.6], [9, 3.6, 1.2], 'concrete')
  addBox([bunkerPos[0] - 4.5, 1.4, bunkerPos[2]], [1.2, 2.8, 8], 'concrete')
  addBox([bunkerPos[0] + 4.5, 1.4, bunkerPos[2]], [1.2, 2.8, 8], 'concrete')
  addBox([bunkerPos[0], 3.5, bunkerPos[2]], [10.5, 0.4, 10.5], 'dark')
  addBox([bunkerPos[0], 1.1, bunkerPos[2] - 3.95], [4.2, 2.2, 0.2], 'greenAccent')
  signs.push({ text: '地下掩体撤离点', position: [bunkerPos[0], 3.0, bunkerPos[2] + 5.35], rotY: 0, width: 5.5, bg: '#1d3527', fg: '#7dffb2' })
  loot('crate_military', bunkerPos[0] - 3.1, 0, bunkerPos[2] + 3.2, 0, 'bunk')
  addProp('world/sandbag_wall', bunkerPos[0] - 3.5, 0, bunkerPos[2] + 6.5, 0)
  addProp('world/sandbag_wall', bunkerPos[0] + 3.5, 0, bunkerPos[2] + 6.5, 0)

  // ── 道路检查站（南部常开撤离点） ────────────────────────────────────────
  const roadExPos: Vec3 = [18, 0, 80]
  signs.push({ text: '撤离点 · 公路关卡', position: [18, 4.3, 87], rotY: Math.PI, width: 7.5, bg: '#1b4a2a', fg: '#b9ffd0' })
  addBox([11, 2.2, 87], [0.25, 4.4, 0.25], 'metal')
  addBox([25, 2.2, 87], [0.25, 4.4, 0.25], 'metal')
  addBox([18, 4.4, 87], [14.5, 0.9, 0.3], 'trim')
  for (const bx of [8, 28]) {
    addProp('world/jersey_barrier', bx, 0, 76, Math.PI / 2)
    addProp('world/jersey_barrier', bx, 0, 82, Math.PI / 2)
    addProp('world/sandbag_wall', bx === 8 ? 6.5 : 29.5, 0, 79, Math.PI / 2)
  }
  loot('crate_military', 12.5, 0, 84.5, 0.3, 'road')
  loot('duffel', 23.5, 0, 84.5, 0, 'road')
  loot('medcase', 13, 0, 74.5, 0, 'road')

  // ── 北码头撤离点（常开快艇） ────────────────────────────────────────────
  const dockExPos: Vec3 = [-22, 0, -85]
  signs.push({ text: '北码头 · 快艇撤离点', position: [-22, 3.8, -93.5], rotY: 0, width: 8, bg: '#193b4d', fg: '#bfeaff' })
  // 简易木栈桥与快艇外观（非 loot 模型用静态盒 + 码头地面纹理）
  addBox([-22, 0.06, -88.5], [14, 0.12, 7], 'floor')
  addBox([-29.5, 0.5, -89], [2.6, 0.9, 6.8], 'blueMetal')
  addBox([-29.5, 1.2, -89], [2.4, 0.5, 0.8], 'metal')
  addProp('world/jersey_barrier', -15, 0, -80, 0.3)
  addProp('world/barrel', -17, 0, -89, 0)
  addProp('world/barrel', -16.1, 0, -88.3, 0.4)
  loot('crate_military', -17.5, 0, -84, 0, 'dock')
  loot('duffel', -26, 0, -83, 0.2, 'dock')

  // ── 全图道路掩体：报废汽车、混凝土墩、油桶 ──────────────────────────────
  const carPlacements: [number, number, number, number?][] = [
    [16, -18, 0.15], [21, -46, -0.1], [14, 36, 3.1], [22, 56, 0.05], [15.5, -68, -0.2],
    [-18, 15, 1.5], [5, 21, 1.62], [-36, 20, 1.5], [56, 16, 1.48], [-4, -20, 1.6],
    [32, -26, 0.4], [-70, 38, 1.2], [65, -32, 0.2], [-24, 62, 1.8],
  ]
  for (const [x, z, r, _] of carPlacements) {
    const tints = [0x3f5668, 0x6b3d32, 0x3c4238, 0x5c5f66, 0x7b6b45]
    addProp('world/car_wreck', x, 0, z, r, tints[Math.abs(Math.round(x + z)) % tints.length]!)
  }

  const barrierLines: [number, number, number][] = [
    [-8, -14, 0], [10, -14, 0], [-30, -30, 0.3], [34, -46, 0], [34, -52, 0], [-24, 46, 0], [30, 44, 0.4],
    [58, -38, 1.2], [-58, 58, 0.1], [60, 64, 0.2], [6, 60, 1.57], [30, 62, 1.57],
    [-80, 10, 0], [-80, -34, 0], [76, 8, 0.2], [74, 52, 1.5],
  ]
  for (const [x, z, r] of barrierLines) {
    addProp('world/jersey_barrier', x, 0, z, r)
    addProp('world/jersey_barrier', x + Math.sin(r) * 2.5, 0, z + Math.cos(r) * 2.5, r)
  }

  const extraSandbags: [number, number, number][] = [
    [-18, -34, 0], [22, -34, 0.1], [-32, 36, 0.8], [30, 8, 0], [-8, 44, 0.3], [54, 4, 1.2], [-54, -38, 0],
  ]
  for (const [x, z, r] of extraSandbags) addProp('world/sandbag_wall', x, 0, z, r)

  // 公路零散补给
  loot('duffel', -12, 0, 33, 0.4, 'r')
  loot('crate_wood', 28, 0, 3, 0.1, 'r')
  loot('medcase', -22, 0, 54, 0, 'r')
  loot('crate_wood', 66, 0, 12, 0.5, 'r')
  loot('duffel', -64, 0, 66, 0, 'r')
  loot('crate_military', 62, 0, -44, 0.2, 'r')
  loot('duffel', -12, 0, -62, 0, 'r')
  loot('crate_wood', 38, 0, -66, 0.3, 'r')

  const extractions: ExtractionSpec[] = [
    { id: 'ex_road', name: '公路关卡', position: roadExPos, radius: 5.5, requiredSec: 10, condition: { type: 'always' } },
    { id: 'ex_dock', name: '北码头快艇', position: dockExPos, radius: 5.0, requiredSec: 12, condition: { type: 'always' } },
    { id: 'ex_bunker', name: '地下掩体', position: bunkerPos, radius: 4.5, requiredSec: 12, condition: { type: 'switch', switchId: 'sw_power' } },
  ]

  const doors: DoorSpec[] = [
    { id: 'door_customs_red', name: '海关档案室门禁', position: doorPos, keyItemId: 'key_customs' },
  ]

  const switches: SwitchSpec[] = [
    { id: 'sw_power', name: '配电房地下掩体电闸', position: [-68, 1.2, -10.8] },
  ]

  const botSpawns: BotSpawnSpec[] = [
    { position: [-9, 0, -33], elite: false }, // 海关一楼游荡者（在门边巡逻）
    { position: [6, 0, -42], elite: false },
    { position: [-3, CUSTOMS_MID_TOP_Y, -35], elite: true }, // 二楼精锐
    { position: [-18, 0, -24], elite: false },
    { position: [14, 0, -32], elite: true },
    { position: [-44, 0, -58], elite: false }, // 仓库 A
    { position: [-52, 0, -50], elite: true },
    { position: [46, 0, 38], elite: true }, // 仓库 B
    { position: [54, 0, 31], elite: false },
    { position: [36, 0, -8], elite: false }, // 加油站
    { position: [26, 0, -16], elite: true },
    { position: [45, 0, -4], elite: false },
    { position: [-40, 0, 7], elite: false }, // 集装箱堆场
    { position: [-31, 0, 24], elite: true },
    { position: [-53, 0, 34], elite: false },
    { position: [54, 0, -48], elite: false }, // 掩体方向
    { position: [62, 0, -70], elite: true },
    { position: [-22, 0, 40], elite: false }, // 中路游荡者
    { position: [34, 0, 24], elite: false },
    { position: [-2, 0, 52], elite: true },
  ]

  const playerSpawns: PlayerSpawnOption[] = [
    { name: '西南围墙缺口', position: [-82, 0.05, 82], yaw: -Math.PI * 0.25 },
    { name: '东南公路入口', position: [82, 0.05, 82], yaw: Math.PI * 0.25 },
    { name: '西北荒僻车道', position: [-82, 0.05, -78], yaw: -Math.PI * 0.75 },
    { name: '东侧检查站外', position: [84, 0.05, 4], yaw: Math.PI * 0.5 },
    { name: '西侧铁路道口', position: [-84, 0.05, 42], yaw: -Math.PI * 0.5 },
    { name: '南侧货运大道', position: [42, 0.05, 84], yaw: 0 },
  ]

  const landmarks = [
    { name: '海关大楼', x: 0, z: -38 },
    { name: '仓库 A', x: -46, z: -58 },
    { name: '仓库 B', x: 48, z: 38 },
    { name: '加油站', x: 40, z: -14 },
    { name: '集装箱堆场', x: -40, z: 14 },
    { name: '配电房', x: -68, z: -8 },
    { name: '地下掩体', x: 70, z: -64 },
    { name: '北码头', x: -22, z: -85 },
    { name: '公路关卡', x: 18, z: 80 },
  ]

  return {
    staticBoxes: out.map((b) => ({ ...b })),
    props: props.map((p) => ({ ...p })),
    signs: [...signs],
    lampPositions: lampPositions.map((p) => [...p] as Vec3),
    extractions,
    doors,
    doorColliderSizes: { door_customs_red: doorSize },
    switches,
    containerSpawns,
    botSpawns,
    playerSpawns,
    landmarks,
    roadRects,
  }
}

