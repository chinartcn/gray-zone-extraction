import type { DoorState, ExtractionZoneState, PowerSwitchState } from '@gray-zone/raid'
import { OLD_PORT_ZONES } from '@gray-zone/maps'
import type { MapDefinition } from './mapLayout'

export interface MapDrawState {
  playerPos: [number, number, number]
  playerYaw: number
  extractions?: ExtractionZoneState[]
  doors?: DoorState[]
  switches?: PowerSwitchState[]
}

function hexWithAlpha(hex: string, alpha: number): string {
  const v = hex.replace('#', '')
  const n = parseInt(v.length === 3 ? v.split('').map((c) => c + c).join('') : v, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** 绘制地图（minimap: 玩家朝向朝上旋转；全屏图: 北朝上 -Z 为北） */
export function drawMapCanvas(
  canvas: HTMLCanvasElement,
  map: MapDefinition,
  state: MapDrawState,
  opts: { full: boolean; metersSpan?: number },
): void {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  const H = canvas.height
  ctx.save()
  ctx.fillStyle = opts.full ? '#101d24' : '#12222b'
  ctx.fillRect(0, 0, W, H)

  const vb = map.mapViewBounds
  const scale = opts.full
    ? Math.min(W / (vb.maxX - vb.minX), H / (vb.maxZ - vb.minZ))
    : H / (opts.metersSpan ?? 130)
  const cx = opts.full ? (vb.minX + vb.maxX) / 2 : state.playerPos[0]
  const cz = opts.full ? (vb.minZ + vb.maxZ) / 2 : state.playerPos[2]
  const rot = opts.full ? 0 : state.playerYaw

  const project = (wx: number, wz: number): [number, number] => {
    const dx = wx - cx
    const dz = wz - cz
    const rx = dx * Math.cos(rot) - dz * Math.sin(rot)
    const rz = dx * Math.sin(rot) + dz * Math.cos(rot)
    return [W / 2 + rx * scale, H / 2 + rz * scale]
  }

  const drawRectWorld = (x0: number, z0: number, x1: number, z1: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    const pts: [number, number][] = [project(x0, z0), project(x1, z0), project(x1, z1), project(x0, z1)]
    ctx.moveTo(pts[0]![0], pts[0]![1])
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i]![0], pts[i]![1])
    ctx.closePath()
    ctx.fill()
  }

  const quayZ = map.quayEdgeZ
  // 陆域与海域
  drawRectWorld(-900, quayZ, 900, 900, '#243028')
  drawRectWorld(-900, -900, 900, quayZ, '#1d4252')
  // 港区内混凝土场底色
  drawRectWorld(-146, quayZ, 146, 146, '#2d3b31')

  // 分区色块（半透明叠层，标明集装箱区/旧仓库区/旧港区总部）
  for (const zr of OLD_PORT_ZONES) {
    drawRectWorld(zr.x - zr.w / 2, zr.z - zr.d / 2, zr.x + zr.w / 2, zr.z + zr.d / 2, hexWithAlpha(zr.color, opts.full ? 0.2 : 0.13))
  }

  if (opts.full) {
    ctx.strokeStyle = 'rgba(190,215,205,0.1)'
    ctx.lineWidth = 1
    ctx.fillStyle = 'rgba(210,225,214,0.5)'
    ctx.font = '10px monospace'
    const letters = ['A', 'B', 'C', 'D', 'E', 'F']
    for (let gx = -150, i = 0; gx <= 150; gx += 50, i++) {
      const p1 = project(gx, -120)
      const p2 = project(gx, 210)
      ctx.beginPath()
      ctx.moveTo(p1[0], p1[1])
      ctx.lineTo(p2[0], p2[1])
      ctx.stroke()
      const t = project(gx + 2, -120)
      ctx.fillText(letters[i] ?? '', t[0], t[1] - 4)
    }
    for (let gz = -100, i = 0; gz <= 200; gz += 50, i++) {
      const p1 = project(-190, gz)
      const p2 = project(190, gz)
      ctx.beginPath()
      ctx.moveTo(p1[0], p1[1])
      ctx.lineTo(p2[0], p2[1])
      ctx.stroke()
      const t = project(-193, gz + 2)
      ctx.fillText(String(i + 1), t[0] - 12, t[1])
    }
  }

  // 道路
  for (const r of map.roadRects) {
    drawRectWorld(r.cx - r.w / 2, r.cz - r.d / 2, r.cx + r.w / 2, r.cz + r.d / 2, '#565f56')
  }

  // 围墙线段（过滤出长薄墙段，画成细线，不再把墙段涂成大绿块）
  ctx.strokeStyle = 'rgba(180,198,175,0.75)'
  ctx.lineWidth = opts.full ? 2 : 1.5
  for (const b of map.staticBoxes) {
    if (b.material === 'invisible' || b.material === 'floor' || b.material === 'yellowCrane') continue
    if (b.quaternion) continue
    const topY = b.position[1] + b.size[1] / 2
    const h = b.size[1]
    if (topY < 2.2 || h < 2.0 || h > 7.5) continue
    const alongX = b.size[0] > b.size[2]
    const len = alongX ? b.size[0] : b.size[2]
    const thick = alongX ? b.size[2] : b.size[0]
    if (len < 4 || thick > 1.3) continue
    const p1 = alongX ? project(b.position[0] - len / 2, b.position[2]) : project(b.position[0], b.position[2] - len / 2)
    const p2 = alongX ? project(b.position[0] + len / 2, b.position[2]) : project(b.position[0], b.position[2] + len / 2)
    ctx.beginPath()
    ctx.moveTo(p1[0], p1[1])
    ctx.lineTo(p2[0], p2[1])
    ctx.stroke()
  }

  // 建筑屋顶轮廓块（合并绘制，轮廓清晰）
  for (const f of map.footprints) {
    drawRectWorld(f.cx - f.w / 2, f.cz - f.d / 2, f.cx + f.w / 2, f.cz + f.d / 2, '#788d72')
  }

  // 集装箱色块（合并同位置多层堆垛只画一次顶面）
  const seenCont = new Set<string>()
  for (const p of map.props) {
    if (p.modelKey !== 'world/container') continue
    if (p.position[1] > 0.5) continue // 只画地面层集装箱，叠高的第二层同位跳过
    const key = `${Math.round(p.position[0] * 2)},${Math.round(p.position[2] * 2)},${Math.round(p.rotY * 10)}`
    if (seenCont.has(key)) continue
    seenCont.add(key)
    const c = Math.cos(p.rotY)
    const s = Math.sin(p.rotY)
    const lx = 3.03 * Math.abs(c) + 1.22 * Math.abs(s)
    const lz = 3.03 * Math.abs(s) + 1.22 * Math.abs(c)
    const col = p.tintHex !== undefined ? `#${p.tintHex.toString(16).padStart(6, '0')}` : '#355e63'
    drawRectWorld(p.position[0] - lx, p.position[2] - lz, p.position[0] + lx, p.position[2] + lz, col)
  }

  // 海岸线亮边
  {
    const p1 = project(-700, quayZ)
    const p2 = project(700, quayZ)
    ctx.strokeStyle = '#7fd6e8'
    ctx.lineWidth = opts.full ? 3 : 2.5
    ctx.beginPath()
    ctx.moveTo(p1[0], p1[1])
    ctx.lineTo(p2[0], p2[1])
    ctx.stroke()
  }

  if (opts.full) {
    // 海域与分区名称标注
    ctx.textAlign = 'center'
    ctx.font = 'bold 15px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.fillStyle = 'rgba(170,224,240,0.8)'
    const seaP = project(0, quayZ - 12)
    ctx.fillText('雾 港 海 湾', seaP[0], seaP[1])
    for (const zr of OLD_PORT_ZONES) {
      const zp = project(zr.x, zr.z)
      ctx.font = 'bold 20px "PingFang SC","Microsoft YaHei",sans-serif'
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.fillText(zr.name, zp[0] + 1, zp[1] - 48 + 1)
      ctx.fillStyle = hexWithAlpha(zr.color, 0.95)
      ctx.fillStyle = 'rgba(255,244,205,0.78)'
      ctx.fillText(zr.name, zp[0], zp[1] - 48)
    }
    ctx.textAlign = 'left'
  }

  // 撤离点
  if (state.extractions) {
    for (const ex of state.extractions) {
      const [sx, sy] = project(ex.position[0], ex.position[2])
      ctx.beginPath()
      ctx.arc(sx, sy, opts.full ? 10 : 6, 0, Math.PI * 2)
      ctx.fillStyle = ex.active ? 'rgba(99,214,139,0.28)' : 'rgba(220,80,80,0.2)'
      ctx.fill()
      ctx.fillStyle = ex.active ? '#63d68b' : '#e06565'
      ctx.beginPath()
      ctx.arc(sx, sy, opts.full ? 4.5 : 3.5, 0, Math.PI * 2)
      ctx.fill()
      if (opts.full) {
        ctx.font = '12px sans-serif'
        ctx.fillStyle = ex.active ? '#a8f5c3' : '#ffb0b0'
        ctx.fillText(ex.name + (ex.active ? '' : '（需电闸）'), sx + 12, sy - 8)
      }
    }
  }

  // 门禁与电闸
  if (state.doors) {
    for (const d of state.doors) {
      const [sx, sy] = project(d.position[0], d.position[2])
      ctx.fillStyle = d.unlocked ? '#7be39b' : '#e05252'
      ctx.fillRect(sx - 4, sy - 4, 8, 8)
      if (opts.full) {
        ctx.fillStyle = d.unlocked ? '#9ff0b6' : '#ffbcbc'
        ctx.font = '11px sans-serif'
        ctx.fillText(d.unlocked ? '门禁已开' : '红卡门禁', sx + 8, sy + 16)
      }
    }
  }
  if (state.switches) {
    for (const sw of state.switches) {
      const [sx, sy] = project(sw.position[0], sw.position[2])
      ctx.fillStyle = sw.activated ? '#7be39b' : '#f0d060'
      ctx.fillRect(sx - 4, sy - 4, 8, 8)
      if (opts.full) {
        ctx.font = '11px sans-serif'
        ctx.fillStyle = sw.activated ? '#9ff0b6' : '#f0d060'
        ctx.fillText(sw.activated ? '电闸已合闸' : '配电房电闸', sx + 8, sy + 14)
      }
    }
  }

  // 地标名称
  if (!opts.full) {
    ctx.font = 'bold 10px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.textAlign = 'center'
    for (const lm of map.landmarks) {
      const [sx, sy] = project(lm.x, lm.z)
      if (sx < 20 || sx > W - 20 || sy < 16 || sy > H - 10) continue
      ctx.fillStyle = 'rgba(0,0,0,0.8)'
      ctx.fillText(lm.name, sx + 1, sy - 7)
      ctx.fillStyle = '#e8e4cc'
      ctx.fillText(lm.name, sx, sy - 8)
    }
    ctx.textAlign = 'left'
  }

  if (opts.full) {
    ctx.font = 'bold 11px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.textAlign = 'center'
    for (const lm of map.landmarks) {
      // 与撤离点/电闸同址的地标不重复标字（撤离点标签已带名称）
      const nearMarker =
        (state.extractions ?? []).some((e) => Math.hypot(e.position[0] - lm.x, e.position[2] - lm.z) < 12) ||
        (state.switches ?? []).some((s) => Math.hypot(s.position[0] - lm.x, s.position[2] - lm.z) < 12)
      if (nearMarker) continue
      const [sx, sy] = project(lm.x, lm.z)
      ctx.fillStyle = 'rgba(0,0,0,0.75)'
      ctx.fillText(lm.name, sx + 1, sy + 13)
      ctx.fillStyle = '#f0e6c8'
      ctx.fillText(lm.name, sx, sy + 12)
    }
    ctx.textAlign = 'left'
    ctx.fillStyle = '#e3b85c'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillText('N ↑', W - 36, 24)
  }

  // 玩家箭头
  const [px, py] = project(state.playerPos[0], state.playerPos[2])
  ctx.save()
  ctx.translate(px, py)
  if (!opts.full) ctx.rotate(0)
  else ctx.rotate(-state.playerYaw)
  ctx.fillStyle = '#ffd66b'
  ctx.strokeStyle = '#141a12'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, -8)
  ctx.lineTo(6, 7)
  ctx.lineTo(0, 3.5)
  ctx.lineTo(-6, 7)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // 视野扇形
  ctx.save()
  ctx.globalAlpha = 0.12
  ctx.fillStyle = '#ffe38a'
  ctx.beginPath()
  ctx.moveTo(px, py)
  ctx.arc(px, py, opts.full ? 60 : 50, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.restore()
}

/** 罗盘条绘制 */
export function drawCompassCanvas(canvas: HTMLCanvasElement, yawRad: number): void {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  const H = canvas.height
  ctx.clearRect(0, 0, W, H)
  let bearing = (-yawRad * 180) / Math.PI
  bearing = ((bearing % 360) + 360) % 360

  const pxPerDeg = W / 100
  ctx.font = 'bold 12px sans-serif'
  ctx.textAlign = 'center'
  for (let deg = -60; deg <= 420; deg += 5) {
    const rel = deg - bearing
    if (Math.abs(rel) > 52) continue
    const x = W / 2 + rel * pxPerDeg
    const normDeg = ((deg % 360) + 360) % 360
    const isCard = normDeg % 45 === 0
    ctx.strokeStyle = isCard ? '#e8d9ad' : 'rgba(200,215,190,0.45)'
    ctx.lineWidth = isCard ? 2 : 1
    ctx.beginPath()
    ctx.moveTo(x, H)
    ctx.lineTo(x, isCard ? H - 13 : H - 7)
    ctx.stroke()
    if (isCard) {
      const names: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }
      ctx.fillStyle = normDeg === 0 ? '#f07b6b' : '#f0e4bf'
      ctx.fillText(names[normDeg] ?? String(normDeg), x, 12)
    }
  }
  ctx.fillStyle = '#e3b85c'
  ctx.beginPath()
  ctx.moveTo(W / 2, 0)
  ctx.lineTo(W / 2 - 5, 6)
  ctx.lineTo(W / 2 + 5, 6)
  ctx.closePath()
  ctx.fill()
}
