import type { Vec3 } from '@gray-zone/contracts'
import type { BotSpawnSpec, ContainerSpawnSpec, DoorSpec, ExtractionSpec, SwitchSpec } from '@gray-zone/raid'
import { getLootArchetype } from '@gray-zone/loot'
import {
  addBoxInto,
  addRampInto,
  addWallRunInto,
  buildBuildingInto,
  type BoxMaterialKind,
  type MapProp,
  type MapSign,
  type MapStaticBox,
} from './modules'
import {
  LocalBuilder,
  buildCargoShip,
  buildQuayShipCrane,
  buildYardGantryCrane,
  compoundContainerBlock,
  compoundOfficeCourtyard,
  compoundStorageYard,
  mergeLocalBuilder,
  placeBookshelf,
  placeConferenceTable,
  placeMetalShelf,
  placeOfficeDesk,
  roomGuardhouse,
  roomShopBuilding,
  roomSmallHouse,
  roomWarehouseHall,
  roomWorkshopShed,
  type BuildTarget,
  type FootprintRect,
} from './portModules'

export type { BoxMaterialKind, MapProp, MapSign, MapStaticBox } from './modules'

/** 港区周界内围墙参考半宽（西/东墙 x=±146，南墙 z=146；北侧为海岸线 z=-116，不设高墙） */
export const MAP_HALF_SIZE = 146
export const CUSTOMS_MID_TOP_Y = 3.52
export const QUAY_EDGE_Z = -116
/** 外围空气墙包围盒：公路延伸出围墙后在此收口，杜绝坠海或跑出世界 */
export const AIR_WALL_BOX = { minX: -193, maxX: 193, minZ: -115.65, maxZ: 211 } as const

export interface PlayerSpawnOption {
  name: string
  position: Vec3
  yaw: number
}

export interface RoadRect {
  cx: number
  cz: number
  w: number
  d: number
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
  /** 已做矩形差集裁切、两两互不重叠的道路矩形（直接渲染不会 z-fighting） */
  roadRects: RoadRect[]
  /** 道路中心虚线（跳过交叉口，且高于路面 1.6cm 不共面） */
  roadMarkings: RoadRect[]
  /** 建筑屋顶外轮廓（供小地图/全图画出清晰建筑块，而非碎墙段） */
  footprints: FootprintRect[]
  /** 码头前沿岸线 Z：z < quayEdgeZ 为海域 */
  quayEdgeZ: number
  /** 全屏地图视野范围 */
  mapViewBounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}

const CONTAINER_TINTS = [0x2f6b6e, 0x8c3b2e, 0x2b4f78, 0x4f5b36, 0x9a7b2c, 0x5c626b] as const

/** 矩形差集裁切：将相交的 roadRects 拆分为两两面积重叠为 0 的子矩形，保持并集完全一致 */
export function decomposeRoadRects(rects: readonly RoadRect[]): RoadRect[] {
  type R = { x0: number; z0: number; x1: number; z1: number }
  const done: R[] = []
  const result: RoadRect[] = []
  const eps = 1e-6
  for (const r of rects) {
    let pieces: R[] = [{ x0: r.cx - r.w / 2, z0: r.cz - r.d / 2, x1: r.cx + r.w / 2, z1: r.cz + r.d / 2 }]
    for (const d of done) {
      const next: R[] = []
      for (const p of pieces) {
        const ix0 = Math.max(p.x0, d.x0)
        const ix1 = Math.min(p.x1, d.x1)
        const iz0 = Math.max(p.z0, d.z0)
        const iz1 = Math.min(p.z1, d.z1)
        if (ix1 - ix0 <= eps || iz1 - iz0 <= eps) {
          next.push(p)
          continue
        }
        if (p.z0 < iz0 - eps) next.push({ x0: p.x0, z0: p.z0, x1: p.x1, z1: iz0 })
        if (p.z1 > iz1 + eps) next.push({ x0: p.x0, z0: iz1, x1: p.x1, z1: p.z1 })
        if (p.x0 < ix0 - eps) next.push({ x0: p.x0, z0: iz0, x1: ix0, z1: iz1 })
        if (p.x1 > ix1 + eps) next.push({ x0: ix1, z0: iz0, x1: p.x1, z1: iz1 })
      }
      pieces = next
    }
    for (const p of pieces) {
      if (p.x1 - p.x0 <= eps || p.z1 - p.z0 <= eps) continue
      done.push(p)
      result.push({ cx: (p.x0 + p.x1) / 2, cz: (p.z0 + p.z1) / 2, w: p.x1 - p.x0, d: p.z1 - p.z0 })
    }
  }
  return result
}

/** 计算道路中心虚线：跳过所有交叉口区域，避免路口标线互相叠盖 */
export function computeRoadMarkings(rawRoads: readonly RoadRect[]): RoadRect[] {
  const marks: RoadRect[] = []
  rawRoads.forEach((r, idx) => {
    const horizontal = r.w >= r.d
    const half = (horizontal ? r.w : r.d) / 2 - 4.5
    for (let s = -half; s <= half; s += 9) {
      const cx = horizontal ? r.cx + s : r.cx
      const cz = horizontal ? r.cz : r.cz + s
      // 整段虚线（半长 1.8m）不得进入任何其它道路的矩形范围（外扩 0.8m）
      const overlapsOther = rawRoads.some(
        (o, j) =>
          j !== idx &&
          Math.abs(cx - o.cx) < o.w / 2 + 2.6 &&
          Math.abs(cz - o.cz) < o.d / 2 + 2.6 &&
          (horizontal
            ? Math.abs(cz - o.cz) < o.d / 2 + 0.5 && cx + 2 > o.cx - o.w / 2 && cx - 2 < o.cx + o.w / 2
            : Math.abs(cx - o.cx) < o.w / 2 + 0.5 && cz + 2 > o.cz - o.d / 2 && cz - 2 < o.cz + o.d / 2),
      )
      if (overlapsOther) continue
      marks.push(horizontal ? { cx, cz, w: 3.6, d: 0.18 } : { cx, cz, w: 0.18, d: 3.6 })
    }
  })
  return marks
}

/** 玩家 yaw：yaw=0 朝北(-Z)，rotation.y=yaw 时前向 (-sin(yaw), -cos(yaw)) */
function yawTowards(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ))
}

export function buildMapDefinition(): MapDefinition {
  const staticBoxes: MapStaticBox[] = []
  const props: MapProp[] = []
  const signs: MapSign[] = []
  const lampPositions: Vec3[] = []
  const footprints: FootprintRect[] = []
  const containerSpawns: ContainerSpawnSpec[] = []
  let lootSeq = 1

  const target: BuildTarget = {
    staticBoxes,
    props,
    signs,
    lampPositions,
    footprints,
    placeLoot: (archetypeId, x, y, z, rotY, tag) => {
      containerSpawns.push({
        sourceId: `${tag}-${String(lootSeq++).padStart(4, '0')}`,
        archetypeId,
        position: [x, y, z],
        rotY,
      })
    },
  }
  const loot = (archetypeId: string, x: number, y: number, z: number, rotY = 0, tag = 'c'): void => {
    target.placeLoot(archetypeId, x, y, z, rotY, tag)
  }
  const place = (fn: (b: LocalBuilder) => void, cx: number, cz: number, rot = 0): void => {
    const sub = new LocalBuilder()
    fn(sub)
    mergeLocalBuilder(sub, target, cx, cz, rot)
  }

  // ════════════════════════════════════════════════════════════════════════
  // 1. 地面与北侧海岸线（z < -116 为大海，码头垂直岸壁入海）
  // ════════════════════════════════════════════════════════════════════════
  addBoxInto(staticBoxes, [0, -0.5, 15], [420, 1, 262], 'floor') // 主港区混凝土面层，顶 y=0，z∈[-116,146]
  addBoxInto(staticBoxes, [0, -0.5, 373], [1400, 1, 454], 'concrete') // 南侧外围陆地，z∈[146,600]
  addBoxInto(staticBoxes, [-455, -0.5, 15], [490, 1, 262], 'concrete') // 西侧外围陆地
  addBoxInto(staticBoxes, [455, -0.5, 15], [490, 1, 262], 'concrete') // 东侧外围陆地
  addBoxInto(staticBoxes, [0, -2.6, -116.6], [420, 5.2, 1.2], 'concrete') // 码头岸壁立面
  for (let x = -144; x <= 144; x += 5) {
    addBoxInto(staticBoxes, [x, 0.04, -115.55], [2.5, 0.08, 0.35], 'yellowCrane')
  }
  for (let x = -140; x <= 140; x += 14) {
    addBoxInto(staticBoxes, [x, 0.32, -114.6], [0.46, 0.64, 0.46], 'dark')
    addBoxInto(staticBoxes, [x, 0.66, -114.6], [0.62, 0.1, 0.62], 'dark')
  }

  // ════════════════════════════════════════════════════════════════════════
  // 2. 周界围墙（高 3.5m，留公路大门与行人缺口；北面开敞直面大海）
  // ════════════════════════════════════════════════════════════════════════
  const wallH = 3.5
  const buildWallWithGaps = (axis: 'x' | 'z', fixed: number, start: number, end: number, gaps: [number, number][]): void => {
    const sorted = [...gaps].sort((a, b) => a[0] - b[0])
    let cur = start
    for (const [g0, g1] of sorted) {
      addWallRunInto(staticBoxes, axis, fixed, cur, g0, 0, wallH, 0.8, 'concrete')
      cur = g1
    }
    addWallRunInto(staticBoxes, axis, fixed, cur, end, 0, wallH, 0.8, 'concrete')
  }
  buildWallWithGaps('z', -146, -116, 146, [[-11, 3], [70, 75]])
  buildWallWithGaps('z', 146, -116, 146, [[-11, 3], [70, 75]])
  buildWallWithGaps('x', 146, -146, 146, [[-35, -21], [32.5, 43.5], [-96, -91], [98, 103]])

  const buildGatePortal = (cx: number, cz: number, span: number, alongX: boolean, text: string): void => {
    if (alongX) {
      for (const sx of [-1, 1]) addBoxInto(staticBoxes, [cx + sx * (span / 2 + 0.5), 3.5, cz], [1.2, 7, 1.2], 'trim')
      addBoxInto(staticBoxes, [cx, 6.5, cz], [span + 2.4, 1.2, 1.4], 'concrete')
      signs.push({ text, position: [cx, 6.5, cz - 0.74], rotY: Math.PI, width: 10, bg: '#1c2b26', fg: '#e9d698' })
      signs.push({ text, position: [cx, 6.5, cz + 0.74], rotY: 0, width: 10, bg: '#1c2b26', fg: '#e9d698' })
    } else {
      for (const sz of [-1, 1]) addBoxInto(staticBoxes, [cx, 3.5, cz + sz * (span / 2 + 0.5)], [1.2, 7, 1.2], 'trim')
      addBoxInto(staticBoxes, [cx, 6.5, cz], [1.4, 1.2, span + 2.4], 'concrete')
      signs.push({ text, position: [cx - 0.74, 6.5, cz], rotY: -Math.PI / 2, width: 10, bg: '#1c2b26', fg: '#e9d698' })
      signs.push({ text, position: [cx + 0.74, 6.5, cz], rotY: Math.PI / 2, width: 10, bg: '#1c2b26', fg: '#e9d698' })
    }
  }
  buildGatePortal(-28, 146, 14, true, '雾港旧港 · 南公路出口')
  buildGatePortal(38, 146, 11, true, '港务南门')
  buildGatePortal(-146, -4, 14, false, '港区西门 · 疏港公路')
  buildGatePortal(146, -4, 14, false, '港区东门 · 疏港公路')

  // ════════════════════════════════════════════════════════════════════════
  // 3. 路网（动线直；东西、南北主干道延伸出围墙外，尽头由空气墙收口）
  // ════════════════════════════════════════════════════════════════════════
  const rawRoads: RoadRect[] = [
    { cx: -28, cz: 47, w: 11, d: 326 }, // 南北主脊：北码头 z=-116 直抵南门外 z=210
    { cx: 0, cz: -4, w: 384, d: 11 }, // 东西主脊：西门外延至 x=-192、东门外延至 x=192
    { cx: 0, cz: -96, w: 288, d: 9 }, // 滨海大道
    { cx: 38, cz: 57.5, w: 9, d: 305 }, // 中央纵贯大道：滨海大道→总部区→南门外 z=210
    { cx: 104, cz: -52, w: 9, d: 86 }, // 仓库区东纵路
    { cx: 58, cz: -56, w: 172, d: 8 }, // 仓库区横向连接路（海关北广场）
    { cx: -88, cz: 48, w: 114, d: 8 }, // 集装箱区横巷 1
    { cx: -88, cz: 96, w: 114, d: 8 }, // 集装箱区横巷 2
    { cx: -76, cz: 0, w: 8, d: 184 }, // 集装箱区纵巷 1
    { cx: -120, cz: 0, w: 8, d: 184 }, // 集装箱区纵巷 2
    { cx: 64, cz: 62, w: 158, d: 8 }, // 总部区横街
  ]
  const roadRects = decomposeRoadRects(rawRoads)
  const roadMarkings = computeRoadMarkings(rawRoads)

  // ════════════════════════════════════════════════════════════════════════
  // 4. 西侧「集装箱区」：集装箱街区模块复制拼装 + 龙门吊 + 配电房院
  // ════════════════════════════════════════════════════════════════════════
  const containerBlocks: { x: number; z: number; v: 0 | 1 | 2; label: string }[] = [
    { x: -98, z: -69, v: 0, label: '集装箱 A 区' },
    { x: -52, z: -69, v: 2, label: '集装箱 B 区' },
    { x: -98, z: -29, v: 1, label: '集装箱 C 区' },
    { x: -52, z: -29, v: 0, label: '集装箱 D 区' },
    { x: -98, z: 23, v: 2, label: '集装箱 E 区' },
    { x: -52, z: 23, v: 1, label: '集装箱 F 区' },
    { x: -98, z: 72, v: 1, label: '集装箱 G 区' },
    { x: -52, z: 72, v: 2, label: '集装箱 H 区' },
    { x: -98, z: 123, v: 0, label: '集装箱 J 区' },
    { x: -52, z: 123, v: 1, label: '集装箱 K 区' },
  ]
  for (const cb of containerBlocks) {
    place((b) => compoundContainerBlock(b, cb.v, cb.label), cb.x, cb.z, 0)
  }

  place((b) => buildYardGantryCrane(b, { span: 34, height: 22, length: 26 }), -98, -69, 0)
  place((b) => buildYardGantryCrane(b, { span: 34, height: 23, length: 26 }), -52, -29, 0)
  place((b) => buildYardGantryCrane(b, { span: 34, height: 22, length: 24 }), -98, 72, 0)

  // 特色容器：海运集装箱（rotY=0 长边沿 X，南侧 z+1.6 均留出 ≥1.8m 净空）与吊机控制箱
  const seaContainers: [number, number][] = [
    [-104.5, -48.8], [-85.5, -49.2], [-58.5, -48.8], [-38.5, -49.2],
    [-104.5, 12.5], [-85.5, 12.2], [-58.5, 12.5], [-38.5, 12.2],
    [-104.5, 62.5], [-38.5, 62.5], [-135.5, 4.2], [-135.5, -47.8],
  ]
  for (const [sx, sz] of seaContainers) loot('sea_container_loot', sx, 0.02, sz, 0, 'sea')
  loot('crane_control_box', -81.8, 0.02, -49, Math.PI / 2, 'cy')
  loot('crane_control_box', -35.6, 0.02, 33, -Math.PI / 2, 'cy')

  // 西墙内侧集装箱堆列（沿 Z 摆放，填补狭长带）
  for (const z of [-84, -74, -64, -54]) pushContainerStackWorld(props, -135.5, z, Math.PI / 2, 2)
  for (const z of [12, 22, 32]) pushContainerStackWorld(props, -135.5, z, Math.PI / 2, 1)
  for (const z of [116, 130]) pushContainerStackWorld(props, -135.5, z, Math.PI / 2, 2)

  // 西侧配电房小院（sw_power 位于北墙内侧，南面 1.6m 无遮挡）
  place((b) => {
    b.perimeterWall(0, 0, 15, 21, 2.6, 0.3, [{ side: 'east', offset: 0, width: 4.2, height: 2.6 }], 'trim')
    b.sign('配电房 · 掩体电闸', [7.72, 2.2, 0], Math.PI / 2, 5.5, '#243824', '#b8ff9e')
  }, -135.2, -32, 0)
  buildBuildingInto(staticBoxes, {
    cx: -135.2, cz: -35, width: 8, depth: 6.5, height: 3.6, matKind: 'blueMetal', roof: true, slab: true,
    openings: [
      { side: 'south', offset: 0, width: 1.9, height: 2.5 },
      { side: 'east', offset: 0, width: 2.0, height: 1.2, sill: 1.1 },
      { side: 'west', offset: 0, width: 2.0, height: 1.2, sill: 1.1 },
    ],
  })
  footprints.push({ cx: -135.2, cz: -35, w: 8.6, d: 7.1 })
  const switchPos: Vec3 = [-135.2, 1.2, -37.82]
  addBoxInto(staticBoxes, switchPos, [0.85, 1.15, 0.35], 'greenAccent')
  loot('crate_military', -140, 0.02, -28.5, 0.3, 'sub')
  loot('plank_crate', -138.5, 0.02, -26.5, -0.2, 'sub')
  props.push({ modelKey: 'world/jersey_barrier', position: [-125.5, 0, -36], rotY: Math.PI / 2 })
  props.push({ modelKey: 'world/jersey_barrier', position: [-125.5, 0, -28], rotY: Math.PI / 2 })
  place((b) => roomWorkshopShed(b), -135.5, 72, Math.PI / 2)

  // ════════════════════════════════════════════════════════════════════════
  // 5. 北部码头滨海带：岸桥、靠泊集装箱船、系泊快艇撤离点、码头物资
  // ════════════════════════════════════════════════════════════════════════
  place((b) => buildQuayShipCrane(b), -64, -110, 0)
  place((b) => buildQuayShipCrane(b), 64, -110, 0)
  place((b) => buildCargoShip(b, { length: 106, beam: 22 }), -62, -132, 0)
  place((b) => buildCargoShip(b, { length: 96, beam: 22 }), 78, -134, 0)

  for (const [x, z, stack] of [
    [-118, -108, 2], [-106, -108, 1], [-90, -109, 2], [8, -109, 1], [22, -109, 2], [96, -109, 2], [112, -108, 1],
  ] as const) {
    pushContainerStackWorld(props, x, z, 0, stack)
  }
  loot('customs_lockbox', -112, 0.02, -104.2, 0, 'q')
  loot('customs_lockbox', 14, 0.02, -104.2, 0, 'q')
  loot('crane_control_box', -69.5, 0.02, -104.5, 0, 'q')
  loot('crane_control_box', 58.5, 0.02, -104.5, 0, 'q')
  loot('suitcase', -33.5, 0.02, -105.2, 0.4, 'q')
  loot('plank_crate', -102, 0.02, -103.6, 0.2, 'q')
  loot('plank_crate', 20, 0.02, -103.6, -0.2, 'q')
  loot('duffel', 86, 0.02, -105, 0.7, 'q')

  const dockExPos: Vec3 = [-38, 0, -108]
  addBoxInto(staticBoxes, [-38, 0.04, -108.5], [11, 0.08, 6], 'concrete')
  // 系泊快艇外观（海面 y=-2.4 上，位于北侧空气墙外，可观不可越界）
  addBoxInto(staticBoxes, [-38, -1.6, -121.5], [3.2, 1.8, 8.6], 'shipWhite')
  addBoxInto(staticBoxes, [-38, -2.1, -121.5], [3.0, 0.8, 8.4], 'shipHull')
  addBoxInto(staticBoxes, [-38, -0.3, -123.6], [2.4, 0.9, 2.2], 'shipWhite')
  addBoxInto(staticBoxes, [-38, 0.3, -122.6], [2.2, 0.6, 0.2], 'dark')
  for (const px of [-41.8, -34.2]) addBoxInto(staticBoxes, [px, 1.8, -114.2], [0.18, 3.6, 0.18], 'metal')
  signs.push({ text: '北码头 · 快艇撤离点', position: [-38, 3.3, -114.0], rotY: 0, width: 8, bg: '#193b4d', fg: '#bfeaff' })
  props.push({ modelKey: 'world/sandbag_wall', position: [-44.5, 0, -102.8], rotY: 0.2 })
  props.push({ modelKey: 'world/sandbag_wall', position: [-31.5, 0, -102.8], rotY: -0.2 })
  loot('crate_military', -44.8, 0.02, -107.2, 0, 'dock')
  loot('hiking_pack', -31.8, 0.02, -107.5, 0.4, 'dock')
  lampPositions.push([-38, 4.2, -110])

  // ════════════════════════════════════════════════════════════════════════
  // 6. 中北「旧仓库区」：海关大楼 + 监管仓 + 围墙仓储大院 + 地下掩体
  // ════════════════════════════════════════════════════════════════════════
  buildCustomsHouse(staticBoxes, footprints, signs, lampPositions, loot, props)
  containerSpawns.push(
    { sourceId: 'red-safe-1', archetypeId: 'red_safe', position: [-11.2, 0.02, -45.2], rotY: Math.PI },
    { sourceId: 'red-safe-2', archetypeId: 'red_safe', position: [-8.4, 0.02, -45.2], rotY: Math.PI },
  )

  place((b) => roomWarehouseHall(b, { w: 22, d: 13, label: '海关监管仓 1 号', seed: 4 }), 8, -78, 0)
  place((b) => roomWarehouseHall(b, { w: 24, d: 12, label: '旧仓库 2 号库', seed: 5 }), 71, -82, 0)
  place((b) => roomWarehouseHall(b, { w: 22, d: 13, label: '旧仓库 3 号库', seed: 6 }), 128, -78, 0)

  place((b) => compoundStorageYard(b, 1, '仓库 A 区大院', 44, 38), 71, -31, 0)
  place((b) => compoundStorageYard(b, 0, '仓库 B 区大院', 32, 38), 128, -31, 0)

  // 海关前广场查验棚与车辆掩体
  props.push({ modelKey: 'world/car_wreck', position: [22, 0, -24], rotY: 1.55 })
  props.push({ modelKey: 'world/car_wreck', position: [27, 0, -31], rotY: 1.5 })
  props.push({ modelKey: 'world/sandbag_wall', position: [-10, 0, -21], rotY: 0 })
  loot('customs_lockbox', 18.5, 0.02, -28, -Math.PI / 2, 'cusq')
  loot('suitcase', 23.5, 0.02, -27.5, 0.2, 'cusq')

  // 地下掩体撤离点（ex_bunker，保留原契约坐标与几何）
  const bunkerPos: Vec3 = [70, 0, -64]
  addBoxInto(staticBoxes, [bunkerPos[0], 1.8, bunkerPos[2] - 4.6], [9, 3.6, 1.2], 'concrete')
  addBoxInto(staticBoxes, [bunkerPos[0] - 4.5, 1.4, bunkerPos[2]], [1.2, 2.8, 8], 'concrete')
  addBoxInto(staticBoxes, [bunkerPos[0] + 4.5, 1.4, bunkerPos[2]], [1.2, 2.8, 8], 'concrete')
  addBoxInto(staticBoxes, [bunkerPos[0], 3.5, bunkerPos[2]], [10.5, 0.4, 10.5], 'dark')
  addBoxInto(staticBoxes, [bunkerPos[0], 1.1, bunkerPos[2] - 3.95], [4.2, 2.2, 0.2], 'greenAccent')
  footprints.push({ cx: bunkerPos[0], cz: bunkerPos[2], w: 10.5, d: 10.5 })
  signs.push({ text: '地下掩体撤离点', position: [bunkerPos[0], 3.0, bunkerPos[2] + 5.35], rotY: 0, width: 5.5, bg: '#1d3527', fg: '#7dffb2' })
  loot('crate_military', bunkerPos[0] - 3.1, 0.02, bunkerPos[2] + 3.2, 0, 'bunk')
  loot('safe_large', bunkerPos[0] + 3, 0.02, bunkerPos[2] + 1, 0, 'bunk')
  props.push({ modelKey: 'world/sandbag_wall', position: [bunkerPos[0] - 3.5, 0, bunkerPos[2] + 6.5], rotY: 0 })
  props.push({ modelKey: 'world/sandbag_wall', position: [bunkerPos[0] + 3.5, 0, bunkerPos[2] + 6.5], rotY: 0 })

  // ════════════════════════════════════════════════════════════════════════
  // 7. 中南「旧港区总部」：办公大院、港务总部、隔离舱固定稀缺点、加油站、宿舍院
  // ════════════════════════════════════════════════════════════════════════
  place((b) => compoundOfficeCourtyard(b, 0, '港务调度大院', 46, 48), 5.5, 29.5, 0)
  place((b) => compoundOfficeCourtyard(b, 1, '海关港务总部大院', 46, 48), 70, 29.5, 0)

  // 总部东区食堂便利部 + 宿舍 + 灰岸隔离舱固定稀缺点（quarantine_safe）
  place((b) => roomShopBuilding(b, '港区食堂便利部'), 113, 15, 0)
  place((b) => roomSmallHouse(b, { w: 11, d: 8, label: '港务宿舍' }), 134, 14, 0)
  place((b) => {
    b.perimeterWall(0, 0, 30, 26, 3.0, 0.35, [
      { side: 'south', offset: 0, width: 4.6, height: 2.7 },
      { side: 'west', offset: 0, width: 3.6, height: 2.7 },
    ], 'concrete')
    b.sign('灰岸核心舱 · 隔离区', [0, 2.75, 13.2], 0, 8.5, '#1f2c38', '#9be8d8')
    b.prop('world/sandbag_wall', -5, 10, 0)
    b.prop('world/barrel', 13, -9, 0.4)
    b.loot('hiking_pack', 10, 7, 0.3)
    b.loot('med_kit', 8.5, 7.5, 0)
  }, 122, 38, 0)
  // 隔离舱金属加固舱室（门洞朝南，内部 10×7m）
  buildBuildingInto(staticBoxes, {
    cx: 119, cz: 36, width: 10, depth: 7, height: 3.4, matKind: 'blueMetal', roof: true, slab: true,
    openings: [
      { side: 'south', offset: 0, width: 2.4, height: 2.5 },
      { side: 'north', offset: 2, width: 1.6, height: 1.1, sill: 1.4 },
    ],
  })
  footprints.push({ cx: 119, cz: 36, w: 10.7, d: 7.7 })
  loot('quarantine_safe', 116.5, 0.02, 35.0, 0, 'iso')
  loot('safe_large', 122, 0.02, 33.6, Math.PI, 'iso')
  loot('crate_military', 122.2, 0.02, 38.0, 0, 'iso')

  // 西南加油站与便利超市（收银台落在便利店场景）
  place((b) => roomShopBuilding(b, '公路加油站超市'), 7, 80, 0)
  addBoxInto(staticBoxes, [-10, 4.8, 80], [13, 0.35, 12], 'trim')
  for (const px of [-15, -5]) for (const pz of [75.5, 84.5]) addBoxInto(staticBoxes, [px, 2.4, pz], [0.32, 4.8, 0.32], 'metal')
  for (const pz of [77.5, 82.5]) {
    addBoxInto(staticBoxes, [-10, 0.08, pz], [1.6, 0.16, 3.0], 'concrete')
    addBoxInto(staticBoxes, [-10, 0.85, pz], [0.6, 1.4, 0.55], 'redDoor')
  }
  loot('duffel', -8.2, 0.02, 84.4, 0.6, 'gas')
  props.push({ modelKey: 'world/barrel', position: [-16.8, 0, 86.2], rotY: 0.2 })
  props.push({ modelKey: 'world/barrel', position: [-17.4, 0, 87.2], rotY: 0.7 })
  props.push({ modelKey: 'world/car_wreck', position: [20, 0, 79], rotY: 0.1 })
  place((b) => compoundOfficeCourtyard(b, 2, '港务生活宿舍区', 46, 44), 5.5, 121, 0)

  // 东南生活院落群：院外一排基础小平房 + 公寓大院 + 军需物资院
  place((b) => roomSmallHouse(b, { label: '港务值班点' }), 58, 75, 0)
  place((b) => roomSmallHouse(b, { label: '机修工具间', mat: 'trim' }), 75, 75, 0)
  loot('hiking_pack', 65.5, 0.02, 78.5, 0.4, 'roadh')
  loot('plank_crate', 64.5, 0.02, 76, 0.2, 'roadh')
  place((b) => compoundOfficeCourtyard(b, 1, '港务东区公寓院', 46, 46), 70, 112, 0)
  place((b) => compoundStorageYard(b, 1, '总部军需物资院', 44, 46), 120, 112, 0)

  // ════════════════════════════════════════════════════════════════════════
  // 8. 公路出口延伸段（围城外）掩体、路牌与末端空气墙
  // ════════════════════════════════════════════════════════════════════════
  const roadExPos: Vec3 = [-28, 0, 166]
  // 公路关卡龙门架（横跨南延伸公路 x=-28）
  for (const px of [-35.5, -20.5]) addBoxInto(staticBoxes, [px, 2.6, 161], [0.35, 5.2, 0.35], 'metal')
  addBoxInto(staticBoxes, [-28, 5.2, 161], [15.8, 0.9, 0.5], 'trim')
  signs.push({ text: '撤离点 · 公路关卡', position: [-28, 5.2, 160.7], rotY: Math.PI, width: 8, bg: '#1b4a2a', fg: '#b9ffd0' })
  for (const bx of [-37.5, -18.5]) {
    props.push({ modelKey: 'world/jersey_barrier', position: [bx, 0, 166], rotY: 0 })
    props.push({ modelKey: 'world/sandbag_wall', position: [bx, 0, 171], rotY: Math.PI / 2 })
  }
  loot('crate_military', -37, 0.02, 164, 0.3, 'road')
  loot('duffel', -19.2, 0.02, 164, 0, 'road')
  loot('med_kit', -36.5, 0.02, 174, 0, 'road')
  // 关卡小屋（路东外侧，不在路面上）
  place((b) => roomGuardhouse(b, '公路检查站'), -15, 168, 0)

  // 延伸公路沿途车辆残骸、护栏与路灯杆
  const outerWrecks: [number, number, number][] = [
    [-31.5, 186, 0.12], [-24.5, 196, -0.08], [35, 182, 0.05], [41, 194, 0.2],
    [-174, -2, 1.52], [-163, -6.5, 1.6], [168, -1.5, 1.5], [179, -6.5, 1.62],
  ]
  for (const [x, z, r] of outerWrecks) props.push({ modelKey: 'world/car_wreck', position: [x, 0, z], rotY: r, tintHex: 0x4b5c66 })

  // 公路延伸尽头可见的混凝土隔离墩/拒马（位于空气墙内侧 1.5~2m，先撞见实体路障再被空气墙兜住）
  for (let i = -3; i <= 3; i++) {
    if (Math.abs(i) === 1) continue // 留出路面缝隙但空气墙仍在后方
    props.push({ modelKey: 'world/jersey_barrier', position: [-28 + i * 2.6, 0, 209.2], rotY: 0 })
    props.push({ modelKey: 'world/jersey_barrier', position: [38 + i * 1.7, 0, 209.2], rotY: 0 })
    props.push({ modelKey: 'world/jersey_barrier', position: [-191.2, 0, -4 + i * 1.7], rotY: Math.PI / 2 })
    props.push({ modelKey: 'world/jersey_barrier', position: [191.2, 0, -4 + i * 1.7], rotY: Math.PI / 2 })
  }
  // 封锁警示牌
  for (const [sx, sz, r] of [[-28, 207.8, Math.PI], [-190.2, -4, Math.PI / 2], [190.2, -4, -Math.PI / 2]] as const) {
    addBoxInto(staticBoxes, [sx, 1.5, sz], [0.12, 3.0, 0.12], 'metal')
    signs.push({ text: '灰潮封锁区 · 禁止通行', position: [sx + Math.sin(r) * 0.1, 2.6, sz + Math.cos(r) * 0.1], rotY: r, width: 5.5, bg: '#7a1f17', fg: '#fff1d6' })
  }

  // 四面空气墙（invisible 材质：只进物理碰撞，不渲染网格、不画小地图）
  const wallDefs: { pos: Vec3; size: Vec3 }[] = [
    { pos: [0, 5, -115.85], size: [390, 10, 0.4] }, // 北：码头岸线防坠海
    { pos: [0, 5, 211.2], size: [390, 10, 0.5] }, // 南：南公路延伸尽头
    { pos: [-193.2, 5, 47.6], size: [0.5, 10, 327.4] }, // 西：西公路延伸尽头
    { pos: [193.2, 5, 47.6], size: [0.5, 10, 327.4] }, // 东：东公路延伸尽头
  ]
  for (const w of wallDefs) addBoxInto(staticBoxes, w.pos, w.size, 'invisible')

  // ════════════════════════════════════════════════════════════════════════
  // 9. 全图路面与院落掩体（报废汽车、隔离墩、沙袋）
  // ════════════════════════════════════════════════════════════════════════
  const wrecks: [number, number, number][] = [
    [-30, -60, 0.1], [-25, 20, -0.15], [-31, 92, 3.05], [-110, -4, 1.5], [-60, -1.5, 1.62],
    [70, -5, 1.48], [125, -3, 1.52], [38, -22, 0.05], [104, -28, 0.1], [76, -95, 0.2],
    [-44, -95, 0.12], [56, 62, 1.55], [112, 63, 1.5],
  ]
  for (const [x, z, r] of wrecks) props.push({ modelKey: 'world/car_wreck', position: [x, 0, z], rotY: r, tintHex: [0x3f5668, 0x6b3d32, 0x3c4238, 0x7b6b45][Math.abs(Math.round(x)) % 4] })

  for (const [x, z, r] of [
    [-35, -74, 0], [-21, -75, 0], [-118, -12, 0.3], [-60, -12, 0], [-124, 56, 0], [-70, 56, 0],
    [24, -13, 0], [92, -13, 0], [45, 8, Math.PI / 2], [96, 8, Math.PI / 2], [-40, 90, 0], [-96, 90, 0],
  ] as const) {
    props.push({ modelKey: 'world/jersey_barrier', position: [x, 0, z], rotY: r })
    props.push({ modelKey: 'world/jersey_barrier', position: [x + Math.cos(r) * 2.6, 0, z - Math.sin(r) * 2.6], rotY: r })
  }
  for (const [x, z, r] of [
    [-40, -82, 0.2], [-30, 60, 0], [15, -96, Math.PI / 2], [84, -62, 0.4], [-70, 40, 0.5],
    [112, -62, 0.2], [-24, 114, 0], [44, 128, 1.5], [142, 22, 1.57],
  ] as const) {
    props.push({ modelKey: 'world/sandbag_wall', position: [x, 0, z], rotY: r })
  }

  const extractions: ExtractionSpec[] = [
    { id: 'ex_road', name: '公路关卡', position: roadExPos, radius: 5.5, requiredSec: 10, condition: { type: 'always' } },
    { id: 'ex_dock', name: '北码头快艇', position: dockExPos, radius: 5.0, requiredSec: 12, condition: { type: 'always' } },
    { id: 'ex_bunker', name: '地下掩体', position: bunkerPos, radius: 4.5, requiredSec: 12, condition: { type: 'switch', switchId: 'sw_power' } },
  ]
  const doors: DoorSpec[] = [
    { id: 'door_customs_red', name: '海关档案室门禁', position: [-6, 1.15, -37.5], keyItemId: 'key_customs' },
  ]
  const switches: SwitchSpec[] = [
    { id: 'sw_power', name: '配电房地下掩体电闸', position: switchPos },
  ]

  const botSpawns: BotSpawnSpec[] = [
    { position: [-9, 0, -33], elite: false },
    { position: [6, 0, -42], elite: false },
    { position: [-3, CUSTOMS_MID_TOP_Y, -35], elite: true },
    { position: [-20, 0, -20], elite: false },
    { position: [-67, 0, -49], elite: false }, // 集装箱巷道口
    { position: [-111, 0, -49], elite: false },
    { position: [-92, 0, 13], elite: true },
    { position: [-48, 0, 14], elite: false },
    { position: [-112, 0, 63], elite: false },
    { position: [-70, 0, 63.5], elite: true },
    { position: [-40, 0, 103], elite: false },
    { position: [-100, 0, 101], elite: false },
    { position: [-131, 0, 10], elite: false },
    { position: [18, 0, -74], elite: false }, // 监管仓外
    { position: [30, 0, -64], elite: true },
    { position: [66, 0, -46], elite: false }, // 仓库 A 院内
    { position: [84, 0, -18], elite: true },
    { position: [115, 0, -26], elite: false }, // 仓库 B 院内
    { position: [70, 0, -56], elite: true }, // 地下掩体口
    { position: [120, 0, -100], elite: false }, // 滨海大道东
    { position: [-20, 0, -104], elite: false }, // 北码头岸沿
    { position: [18, 0, -105], elite: true },
    { position: [12, 0, 10], elite: false }, // 港务调度院巷道
    { position: [46, 0, 22], elite: false }, // 总部大道
    { position: [102, 0, 24], elite: true }, // 总部东院街
    { position: [18, 0, 72], elite: false }, // 加油站方向
    { position: [68, 0, 70], elite: false }, // 东区街
    { position: [94, 0, 102], elite: true }, // 东南院落间
    { position: [-28, 0, 130], elite: false }, // 南主路
  ]

  const playerSpawns: PlayerSpawnOption[] = [
    { name: '西延伸公路入口', position: [-184, 0.05, -4], yaw: yawTowards(-184, -4, -80, -4) },
    { name: '东延伸公路入口', position: [184, 0.05, -4], yaw: yawTowards(184, -4, 80, -4) },
    { name: '南延伸公路入口', position: [-28, 0.05, 198], yaw: yawTowards(-28, 198, -28, 120) },
    { name: '西南围墙根', position: [-140, 0.05, 138], yaw: yawTowards(-140, 138, -80, 80) },
    { name: '东南宿舍区外', position: [136, 0.05, 138], yaw: yawTowards(136, 138, 80, 80) },
    { name: '西北码头岸沿', position: [-136, 0.05, -108], yaw: yawTowards(-136, -108, -90, -70) },
  ]

  const landmarks = [
    { name: '集装箱码头', x: 34, z: -108 },
    { name: '海关大楼', x: 0, z: -38 },
    { name: '仓库 A 区', x: 71, z: -31 },
    { name: '仓库 B 区', x: 128, z: -31 },
    { name: '地下掩体', x: 70, z: -64 },
    { name: '港务调度院', x: 5.5, z: 29.5 },
    { name: '港务总部', x: 70, z: 29.5 },
    { name: '隔离舱', x: 122, z: 38 },
    { name: '加油站', x: -6, z: 80 },
    { name: '公路关卡', x: -28, z: 166 },
  ]

  // ════════════════════════════════════════════════════════════════════════
  // 10. 露天物资刷新：码头广场、集装箱巷道、仓库间隙、加油站周边、延伸公路路肩等
  // 全部位于建筑屋顶之外、上方无遮挡、不占柏油车道，并自动避开墙/道具/其他容器/出生点/撤离圈。
  // ════════════════════════════════════════════════════════════════════════
  scatterOpenAirLoot({
    staticBoxes, props, containerSpawns, roadRects, footprints, botSpawns, playerSpawns, extractions, doors, switches, loot,
  })

  return {
    staticBoxes: staticBoxes.map((b) => ({ ...b })),
    props: props.map((p) => ({ ...p })),
    signs: [...signs],
    lampPositions: lampPositions.map((p) => [...p] as Vec3),
    extractions,
    doors,
    doorColliderSizes: { door_customs_red: [1.7, 2.3, 0.14] },
    switches,
    containerSpawns,
    botSpawns,
    playerSpawns,
    landmarks,
    roadRects,
    roadMarkings,
    footprints,
    quayEdgeZ: QUAY_EDGE_Z,
    mapViewBounds: { minX: -198, maxX: 198, minZ: -126, maxZ: 216 },
  }
}

function pushContainerStackWorld(props: MapProp[], x: number, z: number, rot: number, stack: number): void {
  for (let level = 0; level < stack; level++) {
    const idx = Math.abs(Math.round(x * 7 + z * 13 + level * 5)) % CONTAINER_TINTS.length
    props.push({ modelKey: 'world/container', position: [x, level * 2.6, z], rotY: rot, tintHex: CONTAINER_TINTS[idx] })
  }
}

/** 海关大楼（双层 + 红卡档案室 + 东侧室内坡道；保留既有契约坐标与二楼板高） */
function buildCustomsHouse(
  staticBoxes: MapStaticBox[],
  footprints: FootprintRect[],
  signs: MapSign[],
  lampPositions: Vec3[],
  loot: (archetypeId: string, x: number, y: number, z: number, rotY?: number, tag?: string) => void,
  props: MapProp[],
): void {
  buildBuildingInto(staticBoxes, {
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
  footprints.push({ cx: 0, cz: -38, w: 28.7, d: 20.7 })
  addBoxInto(staticBoxes, [-2.5, 3.4, -38], [22.6, 0.24, 19.4], 'floor')
  addRampInto(staticBoxes, 10.8, 0.02, -29.5, CUSTOMS_MID_TOP_Y, -43.8, 3.2)
  addBoxInto(staticBoxes, [8.8, CUSTOMS_MID_TOP_Y + 0.55, -39], [0.15, 1.1, 9.4], 'trim')
  const roomZ = -37.5
  const doorX = -6.0
  const doorW = 1.7
  const roomH = 3.3
  addWallRunInto(staticBoxes, 'x', roomZ, -13.8, doorX - doorW / 2, 0, roomH, 0.3, 'trim')
  addWallRunInto(staticBoxes, 'x', roomZ, doorX + doorW / 2, -2.5, 0, roomH, 0.3, 'trim')
  addWallRunInto(staticBoxes, 'x', roomZ, doorX - doorW / 2, doorX + doorW / 2, 2.3, roomH, 0.3, 'trim')
  addWallRunInto(staticBoxes, 'z', -2.5, -47.8, roomZ, 0, roomH, 0.3, 'trim')

  signs.push({ text: '旧港海关大楼', position: [0, 5.8, -27.7], rotY: 0, width: 8, bg: '#1c2733', fg: '#f0d494' })
  signs.push({ text: '档案室 · 刷卡门禁', position: [-6, 2.72, -37.3], rotY: 0, width: 3.2, bg: '#6e1717', fg: '#ffffff' })
  lampPositions.push([0, 3.05, -34], [7, 3.05, -34], [3, 3.05, -44], [-8, 3.05, -43], [0, 6.4, -38], [-8, 6.4, -38])

  containerRedLoot(loot, props)
  furnishCustomsInterior({ staticBoxes, props, signs, lampPositions, footprints }, loot)
}

/** 海关大楼室内家具升级：一楼大厅查验/办公桌椅、书柜，红卡档案室档案架与电脑桌，二楼办公桌椅与货架 */
function furnishCustomsInterior(
  target: { staticBoxes: MapStaticBox[]; props: MapProp[]; signs: MapSign[]; lampPositions: Vec3[]; footprints: FootprintRect[] },
  lootCb: (a: string, x: number, y: number, z: number, r?: number, t?: string) => void,
): void {
  const lb = new LocalBuilder()
  // 一楼大厅（室内地坪 y=0.02）：避开南门 x=-6 与 x=8 两条进门走廊及红卡门走廊 x=-6
  placeOfficeDesk(lb, 1.5, -35.6, 0, 0.02, { computer: true })
  placeOfficeDesk(lb, -10.9, -36.3, 0, 0.02, { computer: true, loot: 'med_kit' })
  placeConferenceTable(lb, -0.3, -31.7, 0, 0.02, 2.8)
  placeBookshelf(lb, 0.0, -47.3, 0, 0.02)
  placeBookshelf(lb, 13.4, -44.0, Math.PI / 2, 0.02)
  // 红卡档案室（门在 (-6, -37.5)，留宽走廊）
  placeMetalShelf(lb, -13.46, -45.2, Math.PI / 2, 0.02, { w: 2.2, topLoot: 'pc_case' })
  placeMetalShelf(lb, -10.6, -47.46, 0, 0.02, { w: 2.2 })
  placeOfficeDesk(lb, -10.5, -43.6, 0, 0.02, { computer: true })
  // 二楼办公区（楼板顶 CUSTOMS_MID_TOP_Y=3.52，x ∈ [-13.8, 8.8]，避开东侧坡道与护栏 x≥8.8）
  placeOfficeDesk(lb, 4.2, -38.6, 0, CUSTOMS_MID_TOP_Y, { computer: true })
  placeOfficeDesk(lb, -8.4, -38.2, 0, CUSTOMS_MID_TOP_Y, { computer: true, loot: 'med_kit' })
  placeBookshelf(lb, -0.5, -47.28, 0, CUSTOMS_MID_TOP_Y)
  placeMetalShelf(lb, -11.2, -45.8, Math.PI / 2, CUSTOMS_MID_TOP_Y, { w: 2.0, topLoot: 'med_kit' })

  mergeLocalBuilder(lb, {
    ...target,
    placeLoot: (arch, x, y, z, rotY, tag) => lootCb(arch, x, y, z, rotY, tag),
  }, 0, 0, 0)
}

interface OpenScatterCtx {
  staticBoxes: MapStaticBox[]
  props: MapProp[]
  containerSpawns: ContainerSpawnSpec[]
  roadRects: RoadRect[]
  footprints: FootprintRect[]
  botSpawns: BotSpawnSpec[]
  playerSpawns: PlayerSpawnOption[]
  extractions: ExtractionSpec[]
  doors: DoorSpec[]
  switches: SwitchSpec[]
  loot: (archetypeId: string, x: number, y: number, z: number, rotY?: number, tag?: string) => void
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function halfExtentsForRot(w: number, d: number, rot: number): [number, number] {
  const c = Math.abs(Math.cos(rot))
  const s = Math.abs(Math.sin(rot))
  return [c * w + s * d, s * w + c * d]
}

function rectsOverlap(cx1: number, cz1: number, hx1: number, hz1: number, cx2: number, cz2: number, hx2: number, hz2: number, margin = 0): boolean {
  return Math.abs(cx1 - cx2) < hx1 + hx2 + margin && Math.abs(cz1 - cz2) < hz1 + hz2 + margin
}

function propBaseHalf(modelKey: string): [number, number] {
  switch (modelKey) {
    case 'world/container': return [3.08, 1.26]
    case 'world/barrel': return [0.36, 0.36]
    case 'world/sandbag_wall': return [1.28, 0.34]
    case 'world/jersey_barrier': return [1.38, 0.34]
    case 'world/car_wreck': return [2.25, 1.12]
    default: return [0.8, 0.8]
  }
}

/**
 * 露天物资自动撒布：在指定露天矩形带内做确定性随机候选筛选。
 * 通过条件：不在建筑轮廓内、无上方屋顶/横梁遮挡、不占道路、不与静态碰撞/道具/已有容器重叠、
 * 不靠近 AI/玩家出生点与撤离圈，四周留有 ≥0.45m 站位余量。
 */
function scatterOpenAirLoot(ctx: OpenScatterCtx): void {
  const rand = mulberry32(20261228)
  const baseY = 0.02

  const freeForBox = (x: number, z: number, hx: number, hz: number, h: number, margin: number, checkProps: boolean): boolean => {
    // 建筑轮廓（含屋檐外扩）之外才是露天
    for (const f of ctx.footprints) {
      if (rectsOverlap(x, z, hx, hz, f.cx, f.cz, f.w / 2 + 0.25, f.d / 2 + 0.25)) return false
    }
    // 不压柏油路面
    for (const r of ctx.roadRects) {
      if (rectsOverlap(x, z, hx, hz, r.cx, r.cz, r.w / 2, r.d / 2, 0.55)) return false
    }
    // 静态碰撞盒（墙、柱、坡道、路障等）与上方遮挡（顶棚/二层板）
    for (const b of ctx.staticBoxes) {
      if (b.material === 'invisible' || b.material === 'floor') continue
      const bBot = b.position[1] - b.size[1] / 2
      const bTop = b.position[1] + b.size[1] / 2
      const [bhx, bhz] = b.quaternion ? [b.size[0] * 0.75 + b.size[2] * 0.5, b.size[2] * 0.75 + b.size[0] * 0.5] : [b.size[0] / 2, b.size[2] / 2]
      if (!rectsOverlap(x, z, hx, hz, b.position[0], b.position[2], bhx, bhz, margin)) continue
      if (bBot >= baseY + h + 0.1 && bBot < baseY + 6.5) return false // 头顶有遮挡，不算露天
      if (bTop > baseY + 0.04 && bBot < baseY + h) return false
    }
    // 已有战利品容器
    for (const cs of ctx.containerSpawns) {
      const arch = getLootArchetype(cs.archetypeId)
      const [chx, chz] = halfExtentsForRot(arch.sizeMeters[0], arch.sizeMeters[2], cs.rotY ?? 0)
      if (rectsOverlap(x, z, hx, hz, cs.position[0], cs.position[2], chx, chz, margin + 0.2)) {
        if (Math.abs(cs.position[1] - baseY) < h + arch.sizeMeters[1]) return false
      }
    }
    if (checkProps) {
      for (const p of ctx.props) {
        if (p.position[1] > baseY + h || p.position[1] + 2.6 < baseY) continue
        const [pw, pd] = propBaseHalf(p.modelKey)
        const [phx, phz] = halfExtentsForRot(pw, pd, p.rotY)
        if (rectsOverlap(x, z, hx, hz, p.position[0], p.position[2], phx, phz, margin)) return false
      }
    }
    // 出生点、撤离圈、门禁与电闸安全距离
    for (const s of ctx.botSpawns) {
      if (Math.abs(s.position[1] - baseY) < 2 && Math.hypot(s.position[0] - x, s.position[2] - z) < Math.hypot(hx, hz) + 2.6) return false
    }
    for (const s of ctx.playerSpawns) {
      if (Math.hypot(s.position[0] - x, s.position[2] - z) < Math.hypot(hx, hz) + 4.5) return false
    }
    for (const e of ctx.extractions) {
      if (Math.hypot(e.position[0] - x, e.position[2] - z) < e.radius + Math.hypot(hx, hz) + 1.8) return false
    }
    for (const d of ctx.doors) {
      if (Math.hypot(d.position[0] - x, d.position[2] - z) < 4.2) return false
    }
    for (const s of ctx.switches) {
      if (Math.hypot(s.position[0] - x, s.position[2] - z) < 4.2) return false
    }
    return true
  }

  const addPropIfFree = (modelKey: string, x: number, z: number, rotY: number): void => {
    const [bw, bd] = propBaseHalf(modelKey)
    const [hx, hz] = halfExtentsForRot(bw, bd, rotY)
    if (x - hx < -189 || x + hx > 189 || z - hz < -114 || z + hz > 207) return
    if (!freeForBox(x, z, hx, hz, 1.6, 0.35, true)) return
    ctx.props.push({ modelKey, position: [x, 0, z], rotY })
  }

  const zones: { x0: number; x1: number; z0: number; z1: number; target: number; pool: string[] }[] = [
    // 北码头岸线广场（岸桥与货轮前方露天带）
    { x0: -142, x1: 142, z0: -113.6, z1: -102.2, target: 30, pool: ['plank_crate', 'crate_military', 'duffel', 'customs_lockbox', 'oil_sample_can', 'hiking_pack', 'crane_control_box', 'plank_crate'] },
    // 滨海大道南侧路肩与仓库后巷之间露天带
    { x0: -140, x1: 140, z0: -90.4, z1: -86.2, target: 14, pool: ['plank_crate', 'crate_military', 'duffel', 'oil_sample_can', 'med_kit'] },
    // 西墙内侧集装箱列之间与道路边露天散货
    { x0: -143, x1: -125, z0: -110, z1: 140, target: 16, pool: ['plank_crate', 'smuggler_stash', 'duffel', 'crate_military', 'customs_lockbox'] },
    // 集装箱区东缘与南北主脊西侧路肩之间
    { x0: -44, x1: -35.5, z0: -108, z1: 138, target: 16, pool: ['plank_crate', 'crate_weapon', 'smuggler_stash', 'duffel', 'suitcase'] },
    // 集装箱区南侧横巷外露天空地
    { x0: -140, x1: -42, z0: 101, z1: 113, target: 10, pool: ['plank_crate', 'crate_military', 'hiking_pack', 'duffel'] },
    // 海关北广场两侧与旧仓库间隙露天物资
    { x0: -20, x1: 42, z0: -89, z1: -60, target: 12, pool: ['plank_crate', 'crate_military', 'crate_weapon', 'oil_sample_can', 'duffel'] },
    { x0: 82, x1: 140, z0: -68, z1: -52, target: 8, pool: ['plank_crate', 'crate_military', 'med_kit', 'duffel'] },
    // 加油站周边燃料补给（油样罐/油桶旁）
    { x0: -20, x1: 28, z0: 87.5, z1: 104, target: 8, pool: ['oil_sample_can', 'duffel', 'plank_crate', 'med_kit'] },
    // 总部东侧街道外与围墙边露天物资
    { x0: 96, x1: 140, z0: 67, z1: 72, target: 8, pool: ['plank_crate', 'duffel', 'suitcase', 'crate_military'] },
    // 围墙外延伸公路：南路肩、北路肩（玩家出墙沿公路可搜的露天散货）
    { x0: -48, x1: -36, z0: 150, z1: 204, target: 12, pool: ['duffel', 'hiking_pack', 'crate_military', 'oil_sample_can', 'med_kit'] },
    { x0: -20, x1: -4, z0: 150, z1: 204, target: 12, pool: ['duffel', 'plank_crate', 'smuggler_stash', 'med_kit', 'crate_weapon'] },
    { x0: 45, x1: 64, z0: 150, z1: 204, target: 9, pool: ['duffel', 'plank_crate', 'crate_military', 'oil_sample_can'] },
    { x0: -188, x1: -150, z0: -20, z1: -11, target: 9, pool: ['plank_crate', 'duffel', 'hiking_pack', 'crate_weapon'] },
    { x0: -188, x1: -150, z0: 3, z1: 12, target: 9, pool: ['plank_crate', 'duffel', 'med_kit', 'oil_sample_can'] },
    { x0: 150, x1: 188, z0: -20, z1: -11, target: 9, pool: ['plank_crate', 'duffel', 'hiking_pack', 'crate_weapon'] },
    { x0: 150, x1: 188, z0: 3, z1: 12, target: 9, pool: ['plank_crate', 'duffel', 'med_kit', 'oil_sample_can'] },
  ]

  for (const zone of zones) {
    let placed = 0
    const maxTries = zone.target * 140
    for (let tries = 0; tries < maxTries && placed < zone.target; tries++) {
      const archId = zone.pool[Math.floor(rand() * zone.pool.length)]!
      const arch = getLootArchetype(archId)
      const rotY = rand() < 0.5 ? 0 : Math.PI / 2
      const [hx, hz] = halfExtentsForRot(arch.sizeMeters[0], arch.sizeMeters[2], rotY)
      const x = zone.x0 + rand() * (zone.x1 - zone.x0)
      const z = zone.z0 + rand() * (zone.z1 - zone.z0)
      if (!freeForBox(x, z, hx, hz, arch.sizeMeters[1], 0.45, true)) continue
      ctx.loot(archId, x, baseY, z, rotY, 'open')
      placed++
      // 约四成露天物资旁配油桶或沙袋小掩体点缀（同样净空检测，不贴死容器）
      if (rand() < 0.42) {
        const ang = Math.floor(rand() * 4) * (Math.PI / 2) + 0.3
        const dist = Math.max(hx, hz) + 1.35
        const px = x + Math.cos(ang) * dist
        const pz = z + Math.sin(ang) * dist
        addPropIfFree(rand() < 0.6 ? 'world/barrel' : 'world/sandbag_wall', px, pz, rand() < 0.6 ? 0.3 : 0)
      }
    }
  }
}

function containerRedLoot(loot: (a: string, x: number, y: number, z: number, r?: number, t?: string) => void, props: MapProp[]): void {
  // 红卡房内顶级战利品（沿用原 sourceId，E2E 与测试习惯一致）
  void props
  loot('safe', -11.5, 0.02, -40.5, 0, 'red')
  loot('safe_small', -6.3, 0.02, -41.4, 0.3, 'red')
  loot('crate_weapon', -4.6, 0.02, -45.4, 0, 'red')
  loot('crate_military', -3.6, 0.02, -40.2, 0, 'red')
  loot('safe', 4.5, 0.02, -45, 0.2, 'cus')
  loot('duffel', -0.5, 0.02, -44, 0.5, 'cus')
  loot('suitcase', 1.6, 0.02, -46.5, 0.4, 'cus')
  loot('med_kit', 6.5, 0.02, -39.5, 0, 'cus')
  loot('customs_lockbox', 11.5, 0.02, -34.5, -Math.PI / 2, 'cus')
  loot('drawer_cabinet', 10.5, 0.02, -29.8, -Math.PI / 2, 'cus')
  loot('plank_crate', -10.5, 0.02, -31, 0, 'cus')
  loot('plank_crate', 3.5, 0.02, -31, 0.3, 'cus')
  loot('crate_military', 11.5, 0.02, -45, 0, 'cus')
  loot('crate_military', -10, CUSTOMS_MID_TOP_Y, -44, 0.2, '2f')
  loot('crate_military', 4, CUSTOMS_MID_TOP_Y, -45, 0, '2f')
  loot('crate_weapon', -6, CUSTOMS_MID_TOP_Y, -40, 1.57, '2f')
  loot('crate_weapon', 6, CUSTOMS_MID_TOP_Y, -32, 0, '2f')
  loot('customs_lockbox', 8, CUSTOMS_MID_TOP_Y, -36, -Math.PI / 2, '2f')
  loot('pc_case', 1, CUSTOMS_MID_TOP_Y, -34.5, 0, '2f')
  loot('med_kit', -11, CUSTOMS_MID_TOP_Y, -32, 0, '2f')
  props.push({ modelKey: 'world/sandbag_wall', position: [-5, CUSTOMS_MID_TOP_Y, -29.3], rotY: 0 })
  props.push({ modelKey: 'world/sandbag_wall', position: [4, CUSTOMS_MID_TOP_Y, -29.3], rotY: 0 })
}
