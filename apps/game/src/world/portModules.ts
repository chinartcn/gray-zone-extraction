/**
 * 港口「基础房间(room) → 院落/街区模块(compound)」拼装库。
 * 架构参考 2D 项目：先做若干基础房子/空间原型，再拼成不同的小院落/集装箱街区模块，
 * 最后通过 (cx, cz, rotQuarterTurns) 平移与 0/90/180/270° 旋转复制到大地图上。
 * 所有模块先在局部坐标（原点在模块中心）内构建，再统一做刚体变换合并进 MapDefinition。
 */
import type { Vec3 } from '@gray-zone/contracts'
import type { ContainerSpawnSpec } from '@gray-zone/raid'
import {
  addBoxInto,
  addRampInto,
  addWallRunInto,
  buildBuildingInto,
  buildWallSideInto,
  type BoxMaterialKind,
  type BuildingOpts,
  type MapProp,
  type MapSign,
  type MapStaticBox,
  type Opening,
  type Side,
} from './modules'

export interface FootprintRect {
  cx: number
  cz: number
  w: number
  d: number
}

export interface LocalLootSpec {
  archetypeId: string
  x: number
  y: number
  z: number
  rotY: number
  tag: string
}

/** 局部坐标构建器：所有坐标先相对模块原点书写，最后一次性变换到世界坐标 */
export class LocalBuilder {
  readonly staticBoxes: MapStaticBox[] = []
  readonly props: MapProp[] = []
  readonly signs: MapSign[] = []
  readonly lamps: Vec3[] = []
  readonly lootItems: LocalLootSpec[] = []
  readonly footprints: FootprintRect[] = []

  box(position: Vec3, size: Vec3, material: BoxMaterialKind): void {
    addBoxInto(this.staticBoxes, position, size, material)
  }

  ramp(x: number, y0: number, zStart: number, y1: number, zEnd: number, width: number): void {
    addRampInto(this.staticBoxes, x, y0, zStart, y1, zEnd, width)
  }

  wall(axis: 'x' | 'z', fixed: number, a0: number, a1: number, y0: number, y1: number, t: number, mat: BoxMaterialKind): void {
    addWallRunInto(this.staticBoxes, axis, fixed, a0, a1, y0, y1, t, mat)
  }

  wallSide(cx: number, cz: number, w: number, d: number, h: number, t: number, side: Side, openings: Opening[], mat: BoxMaterialKind): void {
    buildWallSideInto(this.staticBoxes, cx, cz, w, d, h, t, side, openings, mat)
  }

  building(opts: BuildingOpts, tag?: string): void {
    buildBuildingInto(this.staticBoxes, opts)
    this.footprints.push({ cx: opts.cx, cz: opts.cz, w: opts.width + 0.6, d: opts.depth + 0.6 })
    if (tag) {
      const southZ = opts.cz + opts.depth / 2 + 0.32
      this.sign(tag, [opts.cx, opts.height - 0.7, southZ], 0, Math.min(9, opts.width * 0.45))
    }
  }

  /** 围墙段（按 openings 留门洞），并附带门柱/顶沿压顶 */
  perimeterWall(cx: number, cz: number, w: number, d: number, h = 2.8, t = 0.32, openings: Opening[] = [], mat: BoxMaterialKind = 'concrete'): void {
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      this.wallSide(cx, cz, w, d, h, t, side, openings, mat)
    }
  }

  prop(modelKey: string, x: number, z: number, rotY = 0, y = 0, tintHex?: number): void {
    this.props.push({ modelKey, position: [x, y, z], rotY, ...(tintHex !== undefined ? { tintHex } : {}) })
  }

  sign(text: string, position: Vec3, rotY = 0, width = 6, bg = '#1f2a33', fg = '#efe4c2'): void {
    this.signs.push({ text, position, rotY, width, bg, fg })
  }

  lamp(x: number, y: number, z: number): void {
    this.lamps.push([x, y, z])
  }

  loot(archetypeId: string, x: number, z: number, rotY = 0, y = 0.02, tag = 'p'): void {
    this.lootItems.push({ archetypeId, x, y, z, rotY, tag })
  }
}

function quatMulY(qY: number, qLocal: readonly [number, number, number, number] | undefined): [number, number, number, number] | undefined {
  if (!qLocal) return undefined
  const [lx, ly, lz, lw] = qLocal
  // qY = [0, sin, 0, cos] * [lx, ly, lz, lw]
  const s = Math.sin(qY / 2)
  const c = Math.cos(qY / 2)
  return [c * lx + s * lz, c * ly + s * lw, -s * lx + c * lz, c * lw - s * ly]
}

export interface BuildTarget {
  staticBoxes: MapStaticBox[]
  props: MapProp[]
  signs: MapSign[]
  lampPositions: Vec3[]
  footprints: FootprintRect[]
  placeLoot: (archetypeId: string, x: number, y: number, z: number, rotY: number, tag: string) => void
}

/** 将局部构建结果按 (cx, cz) 平移、rot 弧度绕 Y 旋转（支持任意角，推荐 0/90/180/270° 整数步）后并入目标 */
export function mergeLocalBuilder(local: LocalBuilder, target: BuildTarget, cx: number, cz: number, rot = 0): void {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  const mapX = (lx: number, lz: number) => cx + lx * c + lz * s
  const mapZ = (lx: number, lz: number) => cz - lx * s + lz * c
  const axisAligned = Math.abs(s) < 1e-6 || Math.abs(c) < 1e-6
  const swap = axisAligned && Math.abs(c) < 1e-6

  for (const b of local.staticBoxes) {
    const wx = mapX(b.position[0], b.position[2])
    const wz = mapZ(b.position[0], b.position[2])
    const size: Vec3 = swap ? [b.size[2], b.size[1], b.size[0]] : axisAligned ? [b.size[0], b.size[1], b.size[2]] : [b.size[0], b.size[1], b.size[2]]
    const q = quatMulY(rot, b.quaternion)
    target.staticBoxes.push({
      position: [wx, b.position[1], wz],
      size,
      material: b.material,
      ...(q ? { quaternion: q } : {}),
      ...(b.tag ? { tag: b.tag } : {}),
    })
  }
  for (const p of local.props) {
    target.props.push({
      modelKey: p.modelKey,
      position: [mapX(p.position[0], p.position[2]), p.position[1], mapZ(p.position[0], p.position[2])],
      rotY: p.rotY + rot,
      ...(p.tintHex !== undefined ? { tintHex: p.tintHex } : {}),
    })
  }
  for (const sgn of local.signs) {
    target.signs.push({
      ...sgn,
      position: [mapX(sgn.position[0], sgn.position[2]), sgn.position[1], mapZ(sgn.position[0], sgn.position[2])],
      rotY: sgn.rotY + rot,
    })
  }
  for (const lp of local.lamps) target.lampPositions.push([mapX(lp[0], lp[2]), lp[1], mapZ(lp[0], lp[2])])
  for (const f of local.footprints) {
    target.footprints.push({ cx: mapX(f.cx, f.cz), cz: mapZ(f.cx, f.cz), w: swap ? f.d : f.w, d: swap ? f.w : f.d })
  }
  for (const l of local.lootItems) {
    target.placeLoot(l.archetypeId, mapX(l.x, l.z), l.y, mapZ(l.x, l.z), l.rotY + rot, l.tag)
  }
}

const CONTAINER_TINTS = [0x2f6b6e, 0x8c3b2e, 0x2b4f78, 0x4f5b36, 0x9a7b2c, 0x6b4a3a, 0x3d6468, 0x7a3129] as const

function pushContainerStack(b: LocalBuilder, x: number, z: number, rot: number, stack: number, seed: number): void {
  // stack = 0 表示留空（局部小广场/巷道开口），levelHeight 2.6 与 2.59m 箱高留出 1cm 防闪烁缝
  const h = 2.6
  for (let level = 0; level < stack; level++) {
    const idx = Math.abs(Math.round(x * 13 + z * 7 + level * 3 + seed * 11)) % CONTAINER_TINTS.length
    b.prop('world/container', x, z, rot, level * h, CONTAINER_TINTS[idx])
  }
}

// ══════════════════════════════════════════════════════════════════════════
// 家具构件库（全部打在 'furniture' 标签静态盒上：同材质合并渲染、参与物理碰撞；
// 局部子构件之间按精确接缝摆放，体积零重叠，可随房间做 0/90/180/270° 旋转复制）
// ══════════════════════════════════════════════════════════════════════════

function fbox(l: LocalBuilder, position: Vec3, size: Vec3, material: BoxMaterialKind): void {
  addBoxInto(l.staticBoxes, position, size, material, undefined, 'furniture')
}

/** 在指定位置以指定朝向放置家具子模块（局部构建后按刚体变换合并） */
function subLocal(parent: LocalBuilder, fn: (l: LocalBuilder) => void, x: number, z: number, rotY = 0): void {
  const l = new LocalBuilder()
  fn(l)
  mergeLocalBuilder(l, localSink(parent), x, z, rotY)
}

/** 办公椅：坐垫顶 y=floorY+0.455，椅背在 facingZ 反侧（facingZ=-1 表示面朝 -Z 的电脑屏幕） */
function chairInto(l: LocalBuilder, cx: number, cz: number, floorY: number, facingZ: 1 | -1): void {
  fbox(l, [cx, floorY + 0.43, cz], [0.46, 0.05, 0.46], 'dark') // 坐垫 [0.405, 0.455]
  fbox(l, [cx, floorY + 0.2025, cz], [0.09, 0.405, 0.09], 'metal') // 椅柱 [0, 0.405]
  const backZ = cz - facingZ * 0.205
  fbox(l, [cx, floorY + 0.685, backZ], [0.46, 0.46, 0.05], 'dark') // 椅背 [0.455, 0.915]
}

/**
 * 办公桌 + 显示器（自发光屏幕）+ 键盘（+鼠标）+ 可选桌面战利品 + 椅子。
 * 桌面顶面高度 floorY + 0.75；默认朝向：显示器在 -Z 侧，椅子在 +Z 侧（rotY=0 适合贴北墙）。
 */
export function placeOfficeDesk(
  b: LocalBuilder,
  x: number,
  z: number,
  rotY: number,
  floorY: number,
  opts?: { computer?: boolean; loot?: string; chair?: boolean; tag?: string },
): void {
  subLocal(b, (l) => {
    const w = 1.5, d = 0.72
    fbox(l, [0, floorY + 0.725, 0], [w, 0.05, d], 'wood') // 桌面 [0.70, 0.75]
    for (const sx of [-1, 1]) fbox(l, [sx * (w / 2 - 0.06), floorY + 0.35, 0], [0.05, 0.7, d - 0.06], 'wood') // 侧板 [0, 0.70]
    fbox(l, [0, floorY + 0.38, -d / 2 + 0.06], [w - 0.22, 0.48, 0.03], 'wood') // 背挡板
    const topY = floorY + 0.75
    if (opts?.computer !== false) {
      const mx = -0.2
      fbox(l, [mx, topY + 0.01, -0.12], [0.26, 0.02, 0.2], 'dark') // 显示器底座 [0, 0.02] 相对 topY
      fbox(l, [mx, topY + 0.11, -0.15], [0.06, 0.18, 0.04], 'metal') // 支架 [0.02, 0.20]
      fbox(l, [mx, topY + 0.38, -0.15], [0.6, 0.36, 0.04], 'dark') // 显示器外壳 [0.20, 0.56]
      fbox(l, [mx, topY + 0.38, -0.123], [0.54, 0.3, 0.014], 'screen') // 发光屏幕 [-0.13, -0.116]，凸出外壳前表面
      fbox(l, [mx, topY + 0.012, 0.12], [0.44, 0.024, 0.15], 'dark') // 键盘
      if (!opts?.loot) fbox(l, [mx + 0.34, topY + 0.011, 0.12], [0.07, 0.022, 0.11], 'dark') // 鼠标
    } else {
      fbox(l, [-0.35, topY + 0.03, -0.1], [0.26, 0.06, 0.32], 'floor') // 文件堆
    }
    if (opts?.loot) {
      const lx = opts.loot === 'med_kit' ? 0.44 : 0.52
      l.loot(opts.loot, lx, -0.05, 0, topY, 'onfurn')
    }
    if (opts?.chair !== false) chairInto(l, 0, 0.78, floorY, -1)
  }, x, z, rotY)
}

/** 会议桌：长桌 + 两台打开的笔记本电脑 + 三把椅子 */
export function placeConferenceTable(b: LocalBuilder, x: number, z: number, rotY: number, floorY: number, w = 3.0): void {
  subLocal(b, (l) => {
    fbox(l, [0, floorY + 0.725, 0], [w, 0.05, 1.2], 'wood')
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) fbox(l, [sx * (w / 2 - 0.18), floorY + 0.35, sz * 0.48], [0.08, 0.7, 0.08], 'metal')
    }
    const topY = floorY + 0.75
    for (const lx of [-w * 0.2, w * 0.22]) {
      fbox(l, [lx, topY + 0.012, -0.08], [0.38, 0.024, 0.28], 'dark') // 笔记本底座 [0, 0.024]
      fbox(l, [lx, topY + 0.15, -0.21], [0.36, 0.25, 0.014], 'dark') // 屏幕后盖 [-0.217, -0.203]
      fbox(l, [lx, topY + 0.15, -0.197], [0.32, 0.21, 0.01], 'screen') // 笔记本屏幕 [-0.202, -0.192]
    }
    chairInto(l, -w * 0.25, 0.98, floorY, -1)
    chairInto(l, w * 0.25, 0.98, floorY, -1)
    chairInto(l, 0, -0.98, floorY, 1)
  }, x, z, rotY)
}

/**
 * 工业置物货架：四柱 + 四块层板 + 层板纸箱货垛，顶面可放小型战利品容器（默认货架顶 1.72m）。
 * 宽 w 沿局部 X，深 0.62 沿局部 Z。
 */
export function placeMetalShelf(
  b: LocalBuilder,
  x: number,
  z: number,
  rotY: number,
  floorY: number,
  opts?: { w?: number; h?: number; topLoot?: string; tag?: string },
): void {
  const w = opts?.w ?? 2.2
  const h = opts?.h ?? 1.72
  const d = 0.62
  subLocal(b, (l) => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) fbox(l, [sx * (w / 2 - 0.03), floorY + h / 2, sz * (d / 2 - 0.03)], [0.06, h, 0.06], 'metal')
    }
    const levels = [0.08, 0.6, 1.12]
    levels.push(h - 0.02)
    levels.forEach((ly, li) => {
      const boardCenterY = floorY + ly
      const boardH = 0.04
      fbox(l, [0, boardCenterY, 0], [w - 0.14, boardH, d - 0.14], 'metal')
      if (li < 3) {
        const boardTop = boardCenterY + boardH / 2
        const goodsMats: BoxMaterialKind[] = ['wood', 'rustSteel', 'floor', 'blueMetal']
        for (let slot = 0; slot < 3; slot++) {
          const k = li * 3 + slot + Math.round(Math.abs(w * 10))
          const gw = 0.34 + (k % 3) * 0.04
          const gh = 0.24 + (k % 3) * 0.04
          const gx = (slot - 1) * (w * 0.28)
          fbox(l, [gx, boardTop + gh / 2, 0], [gw, gh, 0.38], goodsMats[k % goodsMats.length]!)
        }
      }
    })
    if (opts?.topLoot) l.loot(opts.topLoot, -w / 2 + 0.55, 0, 0, floorY + h, 'onfurn')
  }, x, z, rotY)
}

/** 木质文件书柜（带书脊文件盒），宽 1.4 深 0.4 高 2.08 */
export function placeBookshelf(b: LocalBuilder, x: number, z: number, rotY: number, floorY: number): void {
  subLocal(b, (l) => {
    const w = 1.4, d = 0.4, h = 2.08
    for (const sx of [-1, 1]) fbox(l, [sx * (w / 2 - 0.02), floorY + h / 2, 0], [0.04, h, d], 'wood')
    fbox(l, [0, floorY + h / 2, -d / 2 + 0.015], [w - 0.08, h - 0.04, 0.03], 'wood') // 背板 [-0.2, -0.17]
    const boardYs = [0.04, 0.54, 1.04, 1.54, 2.04]
    const bookMats: BoxMaterialKind[] = ['redDoor', 'blueMetal', 'trim', 'floor', 'greenAccent']
    boardYs.forEach((by, bi) => {
      const bcY = floorY + by
      fbox(l, [0, bcY, 0.015], [w - 0.08, 0.03, 0.33], 'wood') // 层板 z ∈ [-0.15, 0.18]
      if (bi < 4) {
        const bTop = bcY + 0.015
        for (let k = 0; k < 8; k++) {
          if ((k + bi) % 7 === 3) continue // 偶尔留空一格更自然
          const bh = 0.26 + ((k + bi) % 4) * 0.02
          fbox(l, [-0.52 + k * 0.14, bTop + bh / 2, 0.02], [0.11, bh, 0.26], bookMats[(k + bi) % bookMats.length]!)
        }
      }
    })
  }, x, z, rotY)
}

/** 宿舍单人床（床架 + 床垫 + 枕头 + 毯子），宽 1.1 长 2.04，床头在 -Z */
export function placeBed(b: LocalBuilder, x: number, z: number, rotY: number, floorY: number): void {
  subLocal(b, (l) => {
    fbox(l, [0, floorY + 0.21, 0], [1.1, 0.08, 2.04], 'metal') // 床框 [0.17, 0.25]
    for (const sx of [-0.48, 0.48]) {
      for (const sz of [-0.94, 0.94]) fbox(l, [sx, floorY + 0.085, sz], [0.08, 0.17, 0.08], 'metal')
    }
    fbox(l, [0, floorY + 0.5, -1.0], [1.1, 0.5, 0.05], 'metal') // 床头板 [0.25, 0.75]
    fbox(l, [0, floorY + 0.35, 0.01], [1.02, 0.2, 1.94], 'shipWhite') // 床垫 [0.25, 0.45]
    fbox(l, [0, floorY + 0.49, -0.7], [0.58, 0.08, 0.34], 'floor') // 枕头 [0.45, 0.53]
    fbox(l, [0, floorY + 0.47, 0.4], [1.0, 0.04, 1.04], 'blueMetal') // 毯子 [0.45, 0.49]
  }, x, z, rotY)
}

/** 维修工作台（木台面 + 下层隔板工具箱 + 台面工具盒），可放 med_kit 在台面右侧 */
export function placeWorkbench(b: LocalBuilder, x: number, z: number, rotY: number, floorY: number, topLoot = false): void {
  subLocal(b, (l) => {
    const w = 2.2, d = 0.78, h = 0.92
    fbox(l, [0, floorY + 0.89, 0], [w, 0.06, d], 'wood') // 台面 [0.86, 0.92]
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) fbox(l, [sx * (w / 2 - 0.08), floorY + 0.43, sz * (d / 2 - 0.07)], [0.07, 0.86, 0.07], 'metal')
    }
    fbox(l, [0, floorY + 0.25, 0], [w - 0.26, 0.03, d - 0.26], 'metal') // 下隔板顶 0.265
    const sb = floorY + 0.265
    fbox(l, [-0.5, sb + 0.14, 0], [0.48, 0.28, 0.36], 'rustSteel')
    fbox(l, [0.35, sb + 0.11, 0], [0.4, 0.22, 0.32], 'blueMetal')
    const topY = floorY + h
    fbox(l, [-0.5, topY + 0.1, -0.06], [0.44, 0.2, 0.26], 'redDoor') // 台面工具箱
    fbox(l, [-0.05, topY + 0.08, -0.12], [0.14, 0.16, 0.14], 'dark') // 油罐
    if (topLoot) l.loot('med_kit', 0.65, -0.02, 0, topY, 'onfurn')
  }, x, z, rotY)
}

/** 超市商品货架：金属层板 + 彩色商品盒，宽 2.4 深 0.56 高 1.78 */
export function placeShopShelf(b: LocalBuilder, x: number, z: number, rotY: number, floorY: number): void {
  subLocal(b, (l) => {
    const w = 2.4, d = 0.56, h = 1.78
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) fbox(l, [sx * (w / 2 - 0.03), floorY + h / 2, sz * (d / 2 - 0.03)], [0.06, h, 0.06], 'metal')
    }
    const levels = [0.08, 0.5, 0.92, 1.34, h - 0.02]
    const prodMats: BoxMaterialKind[] = ['redDoor', 'greenAccent', 'blueMetal', 'yellowCrane', 'wood']
    levels.forEach((ly, li) => {
      const bcY = floorY + ly
      fbox(l, [0, bcY, 0], [w - 0.14, 0.04, d - 0.14], 'metal')
      if (li < 4) {
        const bTop = bcY + 0.02
        for (let s = 0; s < 5; s++) {
          const ph = 0.24 + ((s + li) % 2) * 0.05
          fbox(l, [(s - 2) * 0.43, bTop + ph / 2, 0], [0.36, ph, 0.34], prodMats[(s + li * 2) % prodMats.length]!)
        }
      }
    })
  }, x, z, rotY)
}

/** 装饰服务器/通讯机柜（非战利品，带 LED 状态灯条） */
export function placeServerCabinet(b: LocalBuilder, x: number, z: number, rotY: number, floorY: number): void {
  subLocal(b, (l) => {
    fbox(l, [0, floorY + 0.9, 0], [0.78, 1.8, 0.78], 'dark')
    for (let i = 0; i < 5; i++) {
      fbox(l, [0, floorY + 0.3 + i * 0.32, 0.395], [0.66, 0.04, 0.01], 'screen')
    }
  }, x, z, rotY)
}

// ══════════════════════════════════════════════════════════════════════════
// 第一层：基础房子 / 建筑房间原型（rooms）
// ══════════════════════════════════════════════════════════════════════════

/** 大跨度仓库：多樘卷帘门洞、高侧窗、屋脊采光顶、装卸月台与内部货架箱垛 */
export function roomWarehouseHall(
  b: LocalBuilder,
  opts: { w?: number; d?: number; h?: number; mat?: BoxMaterialKind; label?: string; seed?: number },
): void {
  const w = opts.w ?? 24
  const d = opts.d ?? 15
  const h = opts.h ?? 6.8
  const mat = opts.mat ?? 'concrete'
  buildBuildingInto(b.staticBoxes, {
    cx: 0,
    cz: 0,
    width: w,
    depth: d,
    height: h,
    matKind: mat,
    roof: true,
    slab: true,
    openings: [
      { side: 'south', offset: -w * 0.24, width: 5.2, height: 4.6 },
      { side: 'south', offset: w * 0.24, width: 5.2, height: 4.6 },
      { side: 'north', offset: -w * 0.24, width: 4.8, height: 4.4 },
      { side: 'north', offset: w * 0.24, width: 4.8, height: 4.4 },
      { side: 'east', offset: 0, width: 4.6, height: 4.4 },
      { side: 'west', offset: -d * 0.2, width: 2.2, height: 2.6 },
      { side: 'east', offset: -d * 0.28, width: 2.8, height: 1.4, sill: 4.8 },
      { side: 'east', offset: d * 0.28, width: 2.8, height: 1.4, sill: 4.8 },
      { side: 'west', offset: d * 0.28, width: 2.8, height: 1.4, sill: 4.8 },
    ],
  })
  b.footprints.push({ cx: 0, cz: 0, w: w + 0.7, d: d + 0.7 })

  // 装卸月台（南门外 0.35m 高台，KCC 可轻松踏上）
  b.box([0, 0.17, d / 2 + 1.3], [w * 0.7, 0.34, 2.6], 'concrete')
  // 屋顶采光脊（间隔排列的梯形感小盒，丰富工业厂房天际线）
  for (let x = -w / 2 + 3; x <= w / 2 - 3; x += 4.5) {
    b.box([x, h + 0.45, 0], [2.4, 0.3, d - 2], 'blueMetal')
  }
  if (opts.label) {
    b.sign(opts.label, [0, h - 0.9, d / 2 + 0.24], 0, Math.min(10, w * 0.45), '#242b28', '#ece2c4')
  }
  b.lamp(-w * 0.25, h - 0.7, 0)
  b.lamp(w * 0.25, h - 0.7, 0)

  // 室内货架/板条箱与木箱（贴墙放，留出中央装卸通道）
  const seed = opts.seed ?? 0
  b.loot('crate_military', -w / 2 + 2.2, -d / 2 + 2.2, 0.1, 0.02, 'wh')
  b.loot('crate_weapon', w / 2 - 2.2, -d / 2 + 2.2, -0.2, 0.02, 'wh')
  b.loot('plank_crate', -w / 2 + 2.2, 2.0, 0.3, 0.02, 'wh')
  b.loot('plank_crate', -w / 2 + 3.6, 2.8, -0.2, 0.02, 'wh')
  b.loot('plank_crate', w / 2 - 2.2, d / 2 - 2.2, 0.4, 0.02, 'wh')
  b.loot(seed % 2 === 0 ? 'duffel' : 'hiking_pack', 1.8, -d / 2 + 2.0, 0.5, 0.02, 'wh')
  b.loot('med_kit', -2.2, d / 2 - 2.4, 0, 0.02, 'wh')
  if (seed % 3 === 0) b.loot('safe', w / 2 - 3.6, d / 2 - 2.2, 0, 0.02, 'wh')

  // 仓储家具：北墙工业货架（顶面放医疗包）、南墙副货架 + 带电脑盘点桌（桌上有 pc_case）
  placeMetalShelf(b, -1.05, -d / 2 + 0.54, 0, 0.02, { w: 2.2, topLoot: 'med_kit' })
  placeMetalShelf(b, -1.25, d / 2 - 0.54, Math.PI, 0.02, { w: 1.6 })
  placeOfficeDesk(b, 0.65, d / 2 - 0.85, Math.PI, 0.02, { computer: true, loot: 'pc_case' })
}

/** 双层办公楼：一楼多房间隔墙、东侧室内坡道上二楼（板顶 3.52m）、二层窗与办公室物资 */
export function roomOfficeBlock(
  b: LocalBuilder,
  opts: { w?: number; d?: number; label?: string; midTopY?: number },
): void {
  const w = opts.w ?? 18
  const d = opts.d ?? 12
  const h = 6.8
  const midTop = opts.midTopY ?? 3.52
  buildBuildingInto(b.staticBoxes, {
    cx: 0,
    cz: 0,
    width: w,
    depth: d,
    height: h,
    matKind: 'concrete',
    roof: true,
    slab: true,
    openings: [
      { side: 'south', offset: -w * 0.22, width: 2.4, height: 2.7 },
      { side: 'south', offset: w * 0.24, width: 2.2, height: 2.7 },
      { side: 'north', offset: -w * 0.2, width: 2.2, height: 2.7 },
      { side: 'west', offset: 0, width: 2.2, height: 2.7 },
      // 一层窗
      { side: 'south', offset: 0.2, width: 2.2, height: 1.4, sill: 1.1 },
      { side: 'south', offset: -w * 0.38, width: 1.8, height: 1.4, sill: 1.1 },
      { side: 'north', offset: 2.5, width: 2.4, height: 1.4, sill: 1.1 },
      { side: 'north', offset: -w * 0.36, width: 2.0, height: 1.4, sill: 1.1 },
      { side: 'east', offset: 2.2, width: 2.2, height: 1.4, sill: 1.1 },
      // 二层窗
      { side: 'south', offset: -w * 0.32, width: 2.4, height: 1.5, sill: 4.4 },
      { side: 'south', offset: 0, width: 2.4, height: 1.5, sill: 4.4 },
      { side: 'south', offset: w * 0.32, width: 2.4, height: 1.5, sill: 4.4 },
      { side: 'north', offset: -w * 0.3, width: 2.4, height: 1.5, sill: 4.4 },
      { side: 'north', offset: 0, width: 2.4, height: 1.5, sill: 4.4 },
      { side: 'north', offset: w * 0.3, width: 2.4, height: 1.5, sill: 4.4 },
      { side: 'west', offset: -2.2, width: 2.2, height: 1.5, sill: 4.4 },
      { side: 'west', offset: 2.2, width: 2.2, height: 1.5, sill: 4.4 },
    ],
  })
  b.footprints.push({ cx: 0, cz: 0, w: w + 0.7, d: d + 0.7 })

  // 二层楼板与东侧室内坡道精确接缝（无重叠共面、无掉落缝）
  const rw = 3.2
  const xIn = w / 2 - 0.2
  const wellX = xIn - rw / 2 - 0.15
  const wellLeft = wellX - rw / 2
  const slabLeft = -w / 2 + 0.2
  const slabW = wellLeft - slabLeft
  b.box([(slabLeft + wellLeft) / 2, midTop - 0.12, 0], [slabW, 0.24, d - 0.6], 'floor')
  // 室内坡道（沿东侧从南向北升至 midTop）
  b.ramp(wellX, 0.02, d / 2 - 1.6, midTop, -d / 2 + 2.0, rw)
  // 二层坡道护栏只护南段，北段留出上二楼后的宽敞出口
  const railStart = -d / 2 + 5.2
  const railEnd = d / 2 - 1.2
  b.box([wellLeft - 0.08, midTop + 0.55, (railStart + railEnd) / 2], [0.14, 1.1, railEnd - railStart], 'trim')

  // 一层内隔墙（分两个小办公室 + 门洞）
  const partX = -w * 0.18
  b.wall('z', partX, -d / 2 + 0.2, -1.1, 0, 3.3, 0.25, 'trim')
  b.wall('z', partX, 1.1, d / 2 - 0.2, 0, 3.3, 0.25, 'trim')
  // 屋顶女儿墙压顶
  b.box([0, h + 0.45, -d / 2 - 0.1], [w + 0.7, 0.3, 0.25], 'trim')
  b.box([0, h + 0.45, d / 2 + 0.1], [w + 0.7, 0.3, 0.25], 'trim')

  if (opts.label) b.sign(opts.label, [-1, h - 0.9, d / 2 + 0.24], 0, Math.min(10, w * 0.48), '#1e2c3a', '#f0dfae')
  b.lamp(-w * 0.2, 3.0, -2)
  b.lamp(w * 0.15, 3.0, 2)
  b.lamp(-w * 0.2, 6.3, -2)
  b.lamp(w * 0.2, 6.3, 2)

  // 办公物资（严格按 container.txt：抽屉柜进办公室、电脑机箱/手提箱进办公总部）
  b.loot('drawer_cabinet', -w / 2 + 1.2, -d / 2 + 1.0, 0, 0.02, 'of')
  b.loot('drawer_cabinet', partX - 1.1, -d / 2 + 1.0, 0.1, 0.02, 'of')
  b.loot('pc_case', -w / 2 + 3.4, -d / 2 + 1.2, 0.2, 0.02, 'of')
  b.loot('suitcase', -w / 2 + 2.4, 2.6, 0.4, 0.02, 'of')
  b.loot('drawer_cabinet', 1.8, d / 2 - 1.1, Math.PI, 0.02, 'of')
  b.loot('med_kit', 3.4, d / 2 - 1.4, 0, 0.02, 'of')
  // 二层办公室
  b.loot('pc_case', -w / 2 + 2.0, -d / 2 + 1.4, 0.2, midTop, 'of2')
  b.loot('pc_case', -w / 2 + 4.6, -d / 2 + 1.4, 0, midTop, 'of2')
  b.loot('drawer_cabinet', -w / 2 + 1.2, 2.4, Math.PI / 2, midTop, 'of2')
  b.loot('suitcase', -2.0, -d / 2 + 1.6, 0, midTop, 'of2')
  b.loot('customs_lockbox', 2.2, -d / 2 + 1.4, 0, midTop, 'of2')

  // 一层办公家具：西侧办公室电脑桌+书柜，东侧办公室会议桌（带笔记本）、北墙书柜、带电脑与桌面医疗包的办公桌、服务器机柜
  placeOfficeDesk(b, -6.6, -2.5, 0, 0.02, { computer: true })
  placeBookshelf(b, -8.3, -3.5, Math.PI / 2, 0.02)
  placeConferenceTable(b, 0.8, -2.6, 0, 0.02, 3.0)
  placeBookshelf(b, 1.6, -5.55, 0, 0.02)
  placeOfficeDesk(b, 2.3, 1.5, 0, 0.02, { computer: true, loot: 'med_kit' })
  placeServerCabinet(b, 4.3, -5.25, 0, 0.02)
  // 二层办公家具（全部位于二层楼板 x < 5.45 以内，远离坡道出口）
  placeOfficeDesk(b, -6.8, -2.6, 0, midTop, { computer: true })
  placeBookshelf(b, -4.0, -5.55, 0, midTop)
  placeOfficeDesk(b, -3.2, 2.4, 0, midTop, { computer: true, loot: 'med_kit' })
}

/** 基础小平房：住宅/宿舍/值班室（一门三窗，可快速拼装成村落式小院） */
export function roomSmallHouse(
  b: LocalBuilder,
  opts: { w?: number; d?: number; mat?: BoxMaterialKind; label?: string },
): void {
  const w = opts.w ?? 9
  const d = opts.d ?? 7
  const h = 3.5
  buildBuildingInto(b.staticBoxes, {
    cx: 0,
    cz: 0,
    width: w,
    depth: d,
    height: h,
    matKind: opts.mat ?? 'concrete',
    roof: true,
    slab: true,
    openings: [
      { side: 'south', offset: -w * 0.18, width: 1.6, height: 2.4 },
      { side: 'south', offset: w * 0.22, width: 2.0, height: 1.4, sill: 0.95 },
      { side: 'north', offset: -w * 0.2, width: 2.0, height: 1.3, sill: 1.0 },
      { side: 'east', offset: 0, width: 1.8, height: 1.3, sill: 1.0 },
      { side: 'west', offset: 0, width: 1.6, height: 2.3 },
    ],
  })
  b.footprints.push({ cx: 0, cz: 0, w: w + 0.6, d: d + 0.6 })
  b.box([0, h + 0.42, 0], [w - 0.6, 0.26, 1.2], 'trim')
  if (opts.label) b.sign(opts.label, [0, h - 0.55, d / 2 + 0.24], 0, 4.4, '#2a2f2a', '#efe3bf')
  b.lamp(0, h - 0.45, 0)
  b.loot('drawer_cabinet', -w / 2 + 0.9, -d / 2 + 0.9, 0, 0.02, 'sh')
  b.loot('plank_crate', w / 2 - 1.1, -d / 2 + 1.0, 0.2, 0.02, 'sh')
  b.loot('suitcase', w / 2 - 1.2, d / 2 - 1.1, 0.3, 0.02, 'sh')
  // 宿舍家具：单人床（贴东墙窗下）、带电脑书桌（北墙窗下）、木质书柜（西墙南段，避开门洞）
  placeBed(b, w / 2 - 0.95, 0.35, 0, 0.02)
  placeOfficeDesk(b, w / 2 - 2.85, -d / 2 + 0.95, 0, 0.02, { computer: true })
  placeBookshelf(b, -w / 2 + 0.44, d / 2 - 1.25, Math.PI / 2, 0.02)
}

/** 便利店/商铺：临街橱窗洞、玻璃门洞、外挑雨棚、收银台与货架 */
export function roomShopBuilding(b: LocalBuilder, label = '旧港便利超市'): void {
  const w = 12
  const d = 9
  const h = 4.2
  buildBuildingInto(b.staticBoxes, {
    cx: 0,
    cz: 0,
    width: w,
    depth: d,
    height: h,
    matKind: 'concrete',
    roof: true,
    slab: true,
    openings: [
      { side: 'south', offset: -1.6, width: 2.2, height: 2.6 },
      { side: 'south', offset: 3.0, width: 3.4, height: 1.9, sill: 0.85 },
      { side: 'south', offset: -4.2, width: 2.0, height: 1.9, sill: 0.85 },
      { side: 'west', offset: 0, width: 2.2, height: 2.5 },
      { side: 'east', offset: 1.4, width: 2.8, height: 1.7, sill: 0.9 },
      { side: 'north', offset: 2, width: 2.0, height: 2.4 },
    ],
  })
  b.footprints.push({ cx: 0, cz: 0, w: w + 0.6, d: d + 0.6 })
  // 外挑招牌雨棚（立柱远离门口）
  b.box([-1.6, 3.2, d / 2 + 1.2], [11.5, 0.26, 2.4], 'redDoor')
  b.box([-7.0, 1.6, d / 2 + 2.1], [0.16, 3.2, 0.16], 'metal')
  b.box([3.8, 1.6, d / 2 + 2.1], [0.16, 3.2, 0.16], 'metal')
  b.sign(label, [-1.6, 3.85, d / 2 + 0.24], 0, 7.5, '#8a2318', '#fff4d2')
  b.lamp(-1.5, 3.6, 0)
  // 柜台（收银台摆在柜台上方 y=1.0 或地面旁，避免嵌入碰撞）
  b.box([1.6, 0.5, -d / 2 + 1.6], [4.2, 1.0, 0.8], 'trim')
  b.loot('cash_register', 1.6, -d / 2 + 1.6, 0, 1.0, 'shop')
  b.loot('cash_register', -3.6, -d / 2 + 1.8, 0.2, 0.02, 'shop')
  b.loot('plank_crate', 4.4, 1.8, 0, 0.02, 'shop')
  b.loot('med_kit', 4.4, -2.2, 0, 0.02, 'shop')
  b.loot('suitcase', -4.4, 2.4, 0.4, 0.02, 'shop')
  // 超市双排货架（中岛排列，留出中央 1.24m 过道，不挡橱窗采光与南门通道）
  placeShopShelf(b, 0.9, 0.9, 0, 0.02)
  placeShopShelf(b, 0.9, -0.9, 0, 0.02)
  // 柜台上的刷卡终端/小屏幕
  b.box([0.05, 1.06, -d / 2 + 1.6], [0.24, 0.12, 0.2], 'dark')
  b.box([0.05, 1.13, -d / 2 + 1.72], [0.18, 0.08, 0.012], 'screen')
}

/** 门卫岗亭：小体块，多向开窗，适合守大院门口与路口 */
export function roomGuardhouse(b: LocalBuilder, label?: string): void {
  buildBuildingInto(b.staticBoxes, {
    cx: 0,
    cz: 0,
    width: 5,
    depth: 4.2,
    height: 3.1,
    matKind: 'concrete',
    roof: true,
    slab: true,
    openings: [
      { side: 'south', offset: 0, width: 1.5, height: 2.4 },
      { side: 'north', offset: 0, width: 2.4, height: 1.3, sill: 1.05 },
      { side: 'west', offset: 0, width: 2.2, height: 1.3, sill: 1.05 },
      { side: 'east', offset: 0, width: 2.2, height: 1.3, sill: 1.05 },
    ],
  })
  b.footprints.push({ cx: 0, cz: 0, w: 5.4, d: 4.6 })
  if (label) b.sign(label, [0, 2.75, 2.34], 0, 3.6, '#25322a', '#d8f0d0')
  b.lamp(0, 2.8, 0)
  b.loot('drawer_cabinet', -1.5, -1.2, 0, 0.02, 'gh')
  b.loot('customs_lockbox', 1.5, -1.2, 0, 0.02, 'gh')
  // 岗亭值班桌 + 电脑（放在抽屉柜与海关锁柜之间，不挡南门动线）
  placeOfficeDesk(b, -0.09, -1.48, 0, 0.02, { computer: true })
}

/** 敞口工棚/修箱车间：三面蓝钢板墙 + 正面大开口，放工具零件与吊机控制箱 */
export function roomWorkshopShed(b: LocalBuilder): void {
  const w = 14
  const d = 10
  const h = 5.6
  buildWallSideInto(b.staticBoxes, 0, 0, w, d, h, 0.3, 'north', [], 'blueMetal')
  buildWallSideInto(b.staticBoxes, 0, 0, w, d, h, 0.3, 'west', [{ side: 'west', offset: 0, width: 1.8, height: 2.4 }], 'blueMetal')
  buildWallSideInto(b.staticBoxes, 0, 0, w, d, h, 0.3, 'east', [], 'blueMetal')
  // 正面立柱支撑大雨棚顶
  for (const px of [-w / 2 + 0.2, 0, w / 2 - 0.2]) b.box([px, h / 2, d / 2 - 0.15], [0.35, h, 0.35], 'metal')
  b.box([0, h + 0.15, 0], [w + 0.8, 0.3, d + 0.8], 'blueMetal')
  b.box([0, -0.04, 0], [w + 0.4, 0.12, d + 0.4], 'floor')
  b.footprints.push({ cx: 0, cz: 0, w, d })
  b.sign('集装箱修箱车间', [0, h - 0.5, d / 2 + 0.24], 0, 7, '#253a46', '#e8f2f6')
  b.lamp(0, h - 0.5, 0)
  b.loot('crane_control_box', -w / 2 + 1.2, -d / 2 + 1.0, 0, 0.02, 'ws')
  b.loot('plank_crate', -2.4, -d / 2 + 1.2, 0.2, 0.02, 'ws')
  b.loot('plank_crate', 0.4, -d / 2 + 1.4, -0.3, 0.02, 'ws')
  b.loot('crate_weapon', w / 2 - 1.6, -d / 2 + 1.4, 0, 0.02, 'ws')
  b.prop('world/barrel', w / 2 - 1.0, 3.2, 0.3)
  b.prop('world/barrel', w / 2 - 1.8, 3.6, 0.9)
  // 修箱车间家具：西墙工作台（台面上放医疗包）、东墙置物货架
  placeWorkbench(b, -w / 2 + 0.68, 2.65, Math.PI / 2, 0.02, true)
  placeMetalShelf(b, w / 2 - 0.49, 0.3, Math.PI / 2, 0.02, { w: 2.2 })
}

// ══════════════════════════════════════════════════════════════════════════
// 第二层：院落 / 街区模块（compounds & zones），由基础房子拼装并支持复制变体
// ══════════════════════════════════════════════════════════════════════════

/** 大型港口龙门吊（门式起重机）：黄色钢结构，横跨堆场/道路，腿部有实体碰撞 */
export function buildYardGantryCrane(b: LocalBuilder, opts: { span?: number; height?: number; length?: number }): void {
  const span = opts.span ?? 30 // 沿局部 X 跨距
  const height = opts.height ?? 21
  const halfL = (opts.length ?? 26) / 2 // 沿局部 Z 轨道方向长度
  const legH = 1.0
  for (const sx of [-span / 2, span / 2]) {
    for (const sz of [-halfL + 0.6, halfL - 0.6]) {
      b.box([sx, height / 2, sz], [legH, height, legH], 'yellowCrane')
    }
    // 横向主梁（连接左右支腿顶部）
    b.box([sx, height + 0.6, 0], [1.4, 1.6, halfL * 2 + 2], 'yellowCrane')
    // 下横梁（离地 4.6m，车辆/行人可过）
    b.box([sx, 4.8, 0], [0.8, 0.8, halfL * 2], 'yellowCrane')
  }
  // 顶部连接纵梁
  for (const sz of [-halfL + 0.6, halfL - 0.6]) {
    b.box([0, height + 0.6, sz], [span + 1.4, 1.4, 1.2], 'yellowCrane')
  }
  // 小车与吊具
  b.box([2, height - 0.4, -2], [3.4, 1.4, 4.2], 'dark')
  b.box([2, height - 4.5, -3.2], [0.12, 7.5, 0.12], 'metal')
  b.box([2, height - 4.5, -0.8], [0.12, 7.5, 0.12], 'metal')
  b.box([2, height - 8.2, -2], [2.4, 0.7, 5.8], 'rustSteel')
  b.prop('world/container', 2, -2, Math.PI / 2, height - 10.8, 0x8c3b2e)
}

/** 岸边集装箱装卸桥（岸桥 STS）：伸向海面货轮上方的悬臂大梁 */
export function buildQuayShipCrane(b: LocalBuilder): void {
  // 局部原点在海侧轨道边，Z 负方向为大海（悬臂向 -Z 伸出 34m）
  const legH = 27
  for (const sx of [-11, 11]) {
    for (const sz of [-9, 7]) {
      b.box([sx, legH / 2, sz], [1.4, legH, 1.4], 'yellowCrane')
    }
    // 主梁沿 Z 从 -36（海面）延伸到 +12（陆侧）
    b.box([sx, legH + 1.2, -12], [1.5, 2.4, 50], 'yellowCrane')
    // 塔架斜拉立柱与顶架
    b.box([sx, legH + 7, 7], [1.2, 12, 1.2], 'yellowCrane')
    b.box([sx, legH + 12.5, -12], [0.6, 0.6, 48], 'yellowCrane')
  }
  // 顶部横向连接梁
  for (const sz of [-9, 7]) b.box([0, legH + 1.2, sz], [23.5, 2.0, 1.5], 'yellowCrane')
  b.box([0, legH + 12.5, -9], [23.5, 0.8, 0.8], 'yellowCrane')
  b.box([0, legH + 12.5, 7], [23.5, 0.8, 0.8], 'yellowCrane')
  // 小车 + 吊索 + 集装箱吊具（吊在半空）
  b.box([0, legH - 0.8, -22], [5.2, 2.0, 4.0], 'dark')
  for (const cx of [-2, 2]) {
    for (const cz of [-23.6, -20.4]) b.box([cx, legH - 8, cz], [0.1, 14, 0.1], 'metal')
  }
  b.box([0, legH - 15.2, -22], [2.44, 0.6, 6.06], 'rustSteel')
}

/** 围墙仓储大院模块（variant 0：双仓对置+侧仓；variant 1：L 型仓+装卸院） */
export function compoundStorageYard(b: LocalBuilder, variant: 0 | 1, label: string, W = 40, D = 44): void {
  // 围墙四周开门洞：南门 8m、北门 7m、东/西门洞
  b.perimeterWall(0, 0, W, D, 2.9, 0.32, [
    { side: 'south', offset: 0, width: 8, height: 3.2 },
    { side: 'north', offset: variant === 0 ? -5 : 5, width: 7, height: 3.2 },
    { side: 'west', offset: variant === 0 ? -3 : 6, width: 7, height: 3.2 },
    { side: 'east', offset: variant === 0 ? 4 : -4, width: 6, height: 3.2 },
  ])
  // 门柱
  const postPos: [number, number][] = [[-4.4, D / 2], [4.4, D / 2], [W / 2, -6.4], [W / 2, 0.4]]
  for (const [px, pz] of postPos) {
    b.box([px, 1.7, pz], [0.7, 3.4, 0.7], 'trim')
  }
  // 门卫岗亭（西南角，避开南门 8m 门洞、西门门洞与纵向副库）
  {
    const gh = new LocalBuilder()
    roomGuardhouse(gh, '门卫')
    mergeLocalBuilder(gh, localSink(b), -W / 2 + 4.2, D / 2 - 3.4, 0)
  }

  // 布局：w2 纵向副库贴西墙（局部 x ∈ [-W/2+0.8, -W/2+12.4]），w1 主库偏东（与 w2 保持 ≥2.5m 巷道）
  const subL = Math.min(20, D - 16)
  const w2LocalZ = -0.8
  {
    const w2 = new LocalBuilder()
    roomWarehouseHall(w2, { w: subL, d: 11, label: `${label} · 副库`, seed: variant === 0 ? 2 : 4 })
    mergeLocalBuilder(w2, localSink(b), -W / 2 + 6.6, w2LocalZ, Math.PI / 2)
  }
  const xMinZone = -W / 2 + 18.2
  const xMaxZone = W / 2 - 1.8
  const w1W = Math.max(12, Math.min(variant === 0 ? 26 : 28, xMaxZone - xMinZone))
  const w1D = 13
  const w1X = (xMinZone + xMaxZone) / 2
  const w1Z = -D / 2 + w1D / 2 + 2.2 // 北墙内留出 2.2m 北院巷
  {
    const w1 = new LocalBuilder()
    roomWarehouseHall(w1, { w: w1W, d: w1D, label: `${label} · 主库`, seed: variant === 0 ? 1 : 3 })
    mergeLocalBuilder(w1, localSink(b), w1X, w1Z, 0)
  }
  const yardZ = (w1Z + w1D / 2 + 2.6 + (w2LocalZ + subL / 2)) / 2
  if (variant === 0) {
    b.loot('crate_military', W / 2 - 4.5, 2, 0.3)
    b.loot('crate_weapon', W / 2 - 4.2, 4.4, -0.2)
    b.loot('plank_crate', W / 2 - 3.6, D / 2 - 10, 0.1)
    b.loot('plank_crate', W / 2 - 3.4, D / 2 - 8, 0.4)
    b.loot('hiking_pack', xMinZone + 2, D / 2 - 8, 0.8)
    b.loot('med_kit', xMinZone + 3.4, D / 2 - 7.4, 0.2)
  } else {
    b.loot('safe_small', W / 2 - 2.6, -5, -Math.PI / 2)
    b.loot('customs_lockbox', W / 2 - 2.4, 0.5, -Math.PI / 2)
    b.loot('crate_military', W / 2 - 5, 7, 0.1)
    b.loot('plank_crate', W / 2 - 4.5, 10, 0.4)
    b.loot('duffel', W / 2 - 2.8, 9.5, 0.7)
    b.loot('med_kit', W / 2 - 2.5, 12, 0)
  }

  b.sign(label, [0, 3.6, D / 2 + 0.25], 0, 9, '#2b2f27', '#e6e0c8')
  // 院内散货、油桶、沙袋掩体（放在东侧院内巷道，不堵门）
  b.prop('world/barrel', W / 2 - 1.8, -8, 0.2)
  b.prop('world/barrel', W / 2 - 1.6, -7, 0.8)
  b.prop('world/sandbag_wall', 9, D / 2 - 2.8, 0)
  void yardZ
}

/** 把子构建器合并进另一个局部构建器（局部坐标系内嵌套拼装） */
function localSink(parent: LocalBuilder): BuildTarget {
  return {
    staticBoxes: parent.staticBoxes,
    props: parent.props,
    signs: parent.signs,
    lampPositions: parent.lamps,
    footprints: parent.footprints,
    placeLoot: (archetypeId, x, y, z, rotY, tag) => parent.loot(archetypeId, x, z, rotY, y, tag),
  }
}

/** 集装箱街区模块：多层集装箱矩阵巷道 + 修箱工棚/板房 + 特色容器控制箱 */
export function compoundContainerBlock(b: LocalBuilder, variant: 0 | 1 | 2, label?: string): void {
  // 局部占地约 36 × 40：4 排集装箱列，留出纵横巷道
  const rows = [-15, -5, 5, 15]
  const cols = [-11.5, 0, 11.5]
  let seed = variant * 17 + 5
  for (let ri = 0; ri < rows.length; ri++) {
    for (let ci = 0; ci < cols.length; ci++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      const r = seed % 10
      // 留 2 个空位形成装卸小广场（位置随 variant 不同，复制时不显得千篇一律）
      const isPlaza =
        (variant === 0 && ri === 1 && ci === 1) ||
        (variant === 1 && ri === 2 && ci === 0) ||
        (variant === 2 && ri === 0 && ci === 2)
      if (isPlaza) {
        if (variant === 1) {
          // 空位上放修箱工棚
          const ws = new LocalBuilder()
          roomWorkshopShed(ws)
          mergeLocalBuilder(ws, localSink(b), cols[ci]!, rows[ri]!, Math.PI / 2)
        } else {
          // 装卸小广场：木箱、油桶、板条箱物资堆
          b.loot('plank_crate', cols[ci]! - 1.6, rows[ri]! - 1, 0.2)
          b.loot('plank_crate', cols[ci]! + 0.4, rows[ri]! - 0.6, -0.3)
          b.loot('crate_military', cols[ci]! + 1.8, rows[ri]! + 1.2, 0.4)
          b.prop('world/barrel', cols[ci]!, rows[ri]! + 2, 0.1)
          b.prop('world/jersey_barrier', cols[ci]! - 3, rows[ri]! + 2.6, Math.PI / 2)
        }
        continue
      }
      const stack = r < 3 ? 1 : r < 8 ? 2 : 3
      pushContainerStack(b, cols[ci]!, rows[ri]!, 0, stack, seed)
    }
  }
  // 巷道里的吊机控制箱与板条箱（interactRange 充足、避开主路）
  b.loot('crane_control_box', -5.2, -10, Math.PI / 2)
  b.loot('crane_control_box', 5.3, 10, -Math.PI / 2)
  b.loot('customs_lockbox', -5.3, 0.5, Math.PI / 2)
  b.loot('duffel', 5.4, -0.6, 0.4)
  b.loot('crate_weapon', -5.4, 12.5, 0.2)
  b.prop('world/sandbag_wall', 0, -10.2, 0)
  b.prop('world/sandbag_wall', -11, 20.4, 0)
  if (label) b.sign(label, [0, 3.2, 20.8], 0, 7.5, '#24363a', '#e3f0e6')
}

/** 港务/办公院落模块：双层办公楼 + 基础平房/便利店 + 门卫岗亭 + 围墙院落 */
export function compoundOfficeCourtyard(b: LocalBuilder, variant: 0 | 1 | 2, label: string, W = 46, D = 44): void {
  b.perimeterWall(0, 0, W, D, 2.7, 0.3, [
    { side: 'south', offset: variant === 2 ? 10 : -6, width: 7.5, height: 3.2 },
    { side: 'west', offset: variant === 1 ? -8 : 0, width: 7, height: 3.2 },
    { side: 'east', offset: variant === 0 ? 8 : -4, width: 6.5, height: 3.2 },
  ])
  // 主楼双层办公楼
  const office = new LocalBuilder()
  roomOfficeBlock(office, { w: 18, d: 12, label: `${label} · 办公楼` })
  mergeLocalBuilder(office, localSink(b), variant === 1 ? 4 : -4, -11, 0)

  if (variant === 0) {
    // 便利店 + 平房宿舍
    const shop = new LocalBuilder()
    roomShopBuilding(shop)
    mergeLocalBuilder(shop, localSink(b), 11, 10, 0)
    const house = new LocalBuilder()
    roomSmallHouse(house, { label: '港务宿舍' })
    mergeLocalBuilder(house, localSink(b), -14, 12, Math.PI / 2)
  } else if (variant === 1) {
    const h1 = new LocalBuilder()
    roomSmallHouse(h1, { label: '港务值班宿舍' })
    mergeLocalBuilder(h1, localSink(b), -13, 11, 0)
    const h2 = new LocalBuilder()
    roomSmallHouse(h2, { label: '报关服务厅', mat: 'trim' })
    mergeLocalBuilder(h2, localSink(b), 11, 12, 0)
  } else {
    // 生活食堂/便利超市 + 仓库平房
    const shop = new LocalBuilder()
    roomShopBuilding(shop, '港区职工食堂超市')
    mergeLocalBuilder(shop, localSink(b), -8, 11, 0)
    const h1 = new LocalBuilder()
    roomSmallHouse(h1, { w: 11, d: 8, label: '港务机修间' })
    mergeLocalBuilder(h1, localSink(b), 13, 11, Math.PI / 2)
  }
  // 门岗亭守大门（避开便利店雨棚立柱与门洞）
  const gh = new LocalBuilder()
  roomGuardhouse(gh)
  mergeLocalBuilder(gh, localSink(b), variant === 2 ? 2.5 : -1.5, D / 2 - 3.6, Math.PI)

  b.sign(label, [-10, 3.5, D / 2 + 0.2], 0, 8, '#1c2733', '#f0d494')
  // 院内停车位报废汽车与掩体
  b.prop('world/car_wreck', -16, -1, 1.57)
  b.prop('world/car_wreck', -16, 4, 1.62)
  b.prop('world/sandbag_wall', -7, 5, 0)
  b.loot('suitcase', 2, 5, 0.2)
  b.loot('drawer_cabinet', -5.5, 4.8, 0)
  b.lamp(0, 4.5, 0)
}

/** 集装箱船货轮（停泊在北侧海面，船体盒 + 船桥 + 烟囱 + 甲板集装箱堆） */
export function buildCargoShip(b: LocalBuilder, opts: { length?: number; beam?: number }): void {
  const L = opts.length ?? 104
  const B = opts.beam ?? 22
  const bridgeX = -L * 0.36
  // 红色水线以下船底（水面 y=-2.4）
  b.box([0, -1.5, 0], [L - 8, 2.6, B - 1.4], 'hullRed')
  // 深蓝主船壳（顶面甲板 y=4.2）
  b.box([0, 1.8, 0], [L - 4, 4.4, B], 'shipHull')
  // 船头阶梯收窄
  b.box([L / 2 - 3.5, 1.8, 0], [5, 4.4, B - 5], 'shipHull')
  b.box([L / 2 - 0.8, 1.8, 0], [2.4, 4.4, B - 11], 'shipHull')
  b.box([-L / 2 + 1.2, 1.8, 0], [2.4, 4.4, B - 3], 'shipHull')
  // 甲板面（略抬高，顶面 4.25，集装箱放在 4.25 上）
  b.box([0, 4.25, 0], [L - 4.4, 0.1, B - 0.4], 'rustSteel')

  // 船尾白色驾驶室楼
  b.box([bridgeX, 9.6, 0], [12, 10.7, B - 2.5], 'shipWhite')
  b.box([bridgeX, 15.6, 0], [11.2, 1.8, B + 1.5], 'shipWhite')
  b.box([bridgeX + 0.2, 15.6, 0], [11.4, 1.1, B + 1.7], 'dark') // 驾驶台深色窗带
  b.box([bridgeX - 7.5, 18, 0], [4, 5.5, 5], 'hullRed') // 烟囱
  b.box([bridgeX - 7.5, 20.9, 0], [4.1, 0.6, 5.1], 'dark')

  // 甲板集装箱阵列（y 基于甲板 4.3，2 层错落）
  let s = Math.round(L)
  for (let x = -L / 2 + 15; x < L / 2 - 9; x += 7.4) {
    for (const zOff of [-6.4, -2.2, 2.2, 6.4]) {
      s = (s * 16807) % 2147483647
      const stack = s % 3 === 0 ? 1 : 2
      for (let lv = 0; lv < stack; lv++) {
        const tint = CONTAINER_TINTS[(s + lv * 3 + Math.round(zOff)) & (CONTAINER_TINTS.length - 1)]!
        b.prop('world/container', x, zOff, 0, 4.3 + lv * 2.6, tint)
      }
    }
  }
}
