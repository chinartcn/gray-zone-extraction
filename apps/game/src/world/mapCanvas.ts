import type { DoorState, ExtractionZoneState, PowerSwitchState } from '@gray-zone/raid'
import type { MapDefinition } from './mapLayout'

export interface MapDrawState {
  playerPos: [number, number, number]
  playerYaw: number
  extractions?: ExtractionZoneState[]
  doors?: DoorState[]
  switches?: PowerSwitchState[]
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
  const dpr = 1
  ctx.save()
  ctx.scale(dpr, dpr)
  ctx.fillStyle = opts.full ? '#151e16' : '#18221a'
  ctx.fillRect(0, 0, W, H)

  const scale = opts.full ? Math.min(W, H) / 208 : H / (opts.metersSpan ?? 95)
  const cx = opts.full ? 0 : state.playerPos[0]
  const cz = opts.full ? 0 : state.playerPos[2]
  const rot = opts.full ? 0 : state.playerYaw

  // 世界坐标 -> 屏幕坐标（旋转使玩家前方朝屏幕上方）
  const project = (wx: number, wz: number): [number, number] => {
    const dx = wx - cx
    const dz = wz - cz
    // 旋转 -yaw 后，世界 -Z（玩家 yaw=0 朝向）对齐屏幕 -Y
    const rx = dx * Math.cos(rot) - dz * Math.sin(rot)
    const rz = dx * Math.sin(rot) + dz * Math.cos(rot)
    return [W / 2 + rx * scale, H / 2 + rz * scale]
  }

  const drawRectWorld = (x0: number, z0: number, x1: number, z1: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    const pts: [number, number][] = [
      project(x0, z0),
      project(x1, z0),
      project(x1, z1),
      project(x0, z1),
    ]
    ctx.moveTo(pts[0]![0], pts[0]![1])
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i]![0], pts[i]![1])
    ctx.closePath()
    ctx.fill()
  }

  // 围墙内部场地底色
  drawRectWorld(-96, -96, 96, 96, '#263426')
  if (opts.full) {
    // 战术坐标网格（每 25m 一格 + 边缘 A-D / 1-8 标注）
    ctx.strokeStyle = 'rgba(180,200,170,0.1)'
    ctx.lineWidth = 1
    ctx.fillStyle = 'rgba(200,214,190,0.45)'
    ctx.font = '10px monospace'
    const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
    for (let g = -100, idx = 0; g <= 100; g += 25, idx++) {
      const p1 = project(g, -100)
      const p2 = project(g, 100)
      const q1 = project(-100, g)
      const q2 = project(100, g)
      ctx.beginPath()
      ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1])
      ctx.moveTo(q1[0], q1[1]); ctx.lineTo(q2[0], q2[1])
      ctx.stroke()
      if (idx < 8 && g < 100) {
        const t1 = project(g + 12.5, -97)
        const t2 = project(-95, g + 12.5)
        ctx.fillText(String(idx + 1), t1[0] - 3, t1[1] + 8)
        ctx.fillText(labels[idx]!, t2[0], t2[1] + 3)
      }
    }
  }
  // 道路
  for (const r of map.roadRects) {
    drawRectWorld(r.cx - r.w / 2, r.cz - r.d / 2, r.cx + r.w / 2, r.cz + r.d / 2, '#4b5349')
  }
  // 建筑与大体块 footprint
  const drawnFoot = new Set<string>()
  for (const b of map.staticBoxes) {
    if (b.size[1] < 1.2 && b.size[0] < 8 && b.size[2] < 8) continue
    if (b.size[0] >= 190 || b.size[2] >= 190) continue
    const topY = b.position[1] + b.size[1] / 2
    if (topY < 2.0) continue
    const key = `${Math.round(b.position[0])},${Math.round(b.position[2])},${Math.round(b.size[0])},${Math.round(b.size[2])}`
    if (drawnFoot.has(key)) continue
    drawnFoot.add(key)
    drawRectWorld(b.position[0] - b.size[0] / 2, b.position[2] - b.size[2] / 2, b.position[0] + b.size[0] / 2, b.position[2] + b.size[2] / 2, b.material === 'redDoor' ? '#b83c32' : '#73866d')
  }
  // 集装箱色块
  for (const p of map.props) {
    if (p.modelKey !== 'world/container') continue
    const c = Math.cos(p.rotY)
    const s = Math.sin(p.rotY)
    const lx = 3.03 * Math.abs(c) + 1.2 * Math.abs(s)
    const lz = 3.03 * Math.abs(s) + 1.2 * Math.abs(c)
    const col = p.tintHex !== undefined ? `#${p.tintHex.toString(16).padStart(6, '0')}` : '#355e63'
    drawRectWorld(p.position[0] - lx, p.position[2] - lz, p.position[0] + lx, p.position[2] + lz, col)
  }

  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(140,165,132,0.65)'
  const corners: [number, number][] = [project(-96, -96), project(96, -96), project(96, 96), project(-96, 96)]
  ctx.beginPath()
  ctx.moveTo(corners[0]![0], corners[0]![1])
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i]![0], corners[i]![1])
  ctx.closePath()
  ctx.stroke()

  // 撤离点
  if (state.extractions) {
    for (const ex of state.extractions) {
      const [sx, sy] = project(ex.position[0], ex.position[2])
      ctx.beginPath()
      ctx.arc(sx, sy, opts.full ? 9 : 6, 0, Math.PI * 2)
      ctx.fillStyle = ex.active ? 'rgba(99,214,139,0.28)' : 'rgba(220,80,80,0.2)'
      ctx.fill()
      ctx.fillStyle = ex.active ? '#63d68b' : '#e06565'
      ctx.beginPath()
      ctx.arc(sx, sy, opts.full ? 4.5 : 3.5, 0, Math.PI * 2)
      ctx.fill()
      if (opts.full && !ex.active) {
        ctx.font = '11px sans-serif'
        ctx.fillStyle = '#ffb0b0'
        ctx.fillText('需先拉电闸', sx + 9, sy + 16)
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
        ctx.fillText(d.unlocked ? '门禁已开' : '红卡门禁', sx + 8, sy + 18)
      }
    }
  }
  if (state.switches) {
    for (const sw of state.switches) {
      const [sx, sy] = project(sw.position[0], sw.position[2])
      ctx.fillStyle = sw.activated ? '#7be39b' : '#f0d060'
      ctx.fillRect(sx - 4, sy - 4, 8, 8)
    }
  }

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

  // 地标名称
  if (opts.full) {
    ctx.font = 'bold 12px "PingFang SC","Microsoft YaHei",sans-serif'
    ctx.textAlign = 'center'
    for (const lm of map.landmarks) {
      const [sx, sy] = project(lm.x, lm.z)
      ctx.fillStyle = 'rgba(0,0,0,0.7)'
      ctx.fillText(lm.name, sx + 1, sy - 13)
      ctx.fillStyle = '#f0e6c8'
      ctx.fillText(lm.name, sx, sy - 14)
    }
    ctx.textAlign = 'left'
    // 指北针
    ctx.fillStyle = '#e3b85c'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillText('N ↑', W - 36, 24)
  }

  // 玩家箭头
  const [px, py] = project(state.playerPos[0], state.playerPos[2])
  ctx.save()
  ctx.translate(px, py)
  if (!opts.full) ctx.rotate(0) // 玩家朝上时箭头恒朝上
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
  // yaw=0 朝北（-Z），顺时针（向右转）yaw 减小 -> 方位角 = -yaw
  let bearing = (-yawRad * 180) / Math.PI
  bearing = ((bearing % 360) + 360) % 360

  const pxPerDeg = W / 100 // 显示 ±50° 视野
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
