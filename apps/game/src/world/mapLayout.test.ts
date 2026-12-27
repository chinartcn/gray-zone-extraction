import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { getLootArchetype } from '@gray-zone/loot'
import { buildMapDefinition } from './mapLayout'
import { initRapier, PhysicsWorld, RAPIER } from '../engine/physics'

const collidersJson = JSON.parse(
  readFileSync(join(process.cwd(), 'public/assets/generated/data/colliders.json'), 'utf8'),
) as Record<string, { hulls: number[][] }>

beforeAll(async () => {
  await initRapier()
}, 30000)

function makeFullWorld() {
  const map = buildMapDefinition()
  const pw = new PhysicsWorld()
  pw.addStaticBoxes(map.staticBoxes.map((b) => ({
    position: b.position,
    size: b.size,
    ...(b.quaternion ? { quaternion: b.quaternion } : {}),
  })))
  const hullSets: { position: [number, number, number]; rotationY: number; hulls: number[][] }[] = []
  for (const p of map.props) {
    const e = collidersJson[p.modelKey]
    if (e?.hulls.length) hullSets.push({ position: p.position, rotationY: p.rotY, hulls: e.hulls })
  }
  for (const cs of map.containerSpawns) {
    const mk = getLootArchetype(cs.archetypeId).modelKey
    const e = collidersJson[mk]
    if (e?.hulls.length) hullSets.push({ position: cs.position as [number, number, number], rotationY: cs.rotY ?? 0, hulls: e.hulls })
  }
  pw.addPropHullSets(hullSets)
  pw.commitStep(1 / 60)
  return { map, pw }
}

describe('旧港区重构：道路裁切与模块拼装自检', () => {
  it('roadRects 两两重叠面积为 0，交叉口不再共面重叠', () => {
    const map = buildMapDefinition()
    for (let i = 0; i < map.roadRects.length; i++) {
      for (let j = i + 1; j < map.roadRects.length; j++) {
        const a = map.roadRects[i]!
        const b = map.roadRects[j]!
        const ox = Math.min(a.cx + a.w / 2, b.cx + b.w / 2) - Math.max(a.cx - a.w / 2, b.cx - b.w / 2)
        const oz = Math.min(a.cz + a.d / 2, b.cz + b.d / 2) - Math.max(a.cz - a.d / 2, b.cz - b.d / 2)
        expect(Math.max(0, ox) * Math.max(0, oz), `道路 ${i} 与 ${j} 存在重叠面积`).toBeLessThan(1e-6)
      }
    }
    // 道路中心虚线不得落入非所属道路的交叉口（抽样检查标线两两不重叠即可，且标线不与其它标线重叠）
    for (let i = 0; i < map.roadMarkings.length; i++) {
      for (let j = i + 1; j < map.roadMarkings.length; j++) {
        const a = map.roadMarkings[i]!
        const b = map.roadMarkings[j]!
        const ox = Math.min(a.cx + a.w / 2, b.cx + b.w / 2) - Math.max(a.cx - a.w / 2, b.cx - b.w / 2)
        const oz = Math.min(a.cz + a.d / 2, b.cz + b.d / 2) - Math.max(a.cz - a.d / 2, b.cz - b.d / 2)
        expect(Math.max(0, ox) * Math.max(0, oz)).toBeLessThan(1e-6)
      }
    }
  })

  it('集装箱区密集度与港口特色容器/固定稀缺点齐全', () => {
    const map = buildMapDefinition()
    const containers = map.props.filter((p) => p.modelKey === 'world/container')
    expect(containers.length).toBeGreaterThan(180)
    const archCounts = new Map<string, number>()
    for (const c of map.containerSpawns) archCounts.set(c.archetypeId, (archCounts.get(c.archetypeId) ?? 0) + 1)
    expect(archCounts.get('sea_container_loot') ?? 0).toBeGreaterThanOrEqual(10)
    expect(archCounts.get('customs_lockbox') ?? 0).toBeGreaterThanOrEqual(8)
    expect(archCounts.get('crane_control_box') ?? 0).toBeGreaterThanOrEqual(6)
    expect(archCounts.get('quarantine_safe')).toBe(1)
    expect(map.props.filter((p) => p.modelKey === 'world/car_wreck').length).toBeGreaterThan(20)
  })

  it('AI 出生点躯干不嵌入任何静态盒/道具凸包/容器凸包', () => {
    const { map, pw } = makeFullWorld()
    try {
      const world = pw.world
      for (const [i, s] of map.botSpawns.entries()) {
        const hits: number[] = []
        world.intersectionsWithShape(
          { x: s.position[0], y: s.position[1] + 0.9, z: s.position[2] },
          { x: 0, y: 0, z: 0, w: 1 },
          new RAPIER.Ball(0.42),
          (col) => {
            const shape = col.shape
            if (shape.type === RAPIER.ShapeType.Cuboid && (shape as RAPIER.Cuboid).halfExtents.x > 100) return true
            hits.push(col.handle)
            return true
          },
          RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        )
        expect(hits, `AI 出生点 #${i} (${s.position}) 与碰撞体重叠`).toHaveLength(0)
      }
    } finally {
      pw.dispose()
    }
  })

  it('公路延伸出围墙后由空气墙收口：南、北海岸线、西、东四面均无法越界', () => {
    const { pw } = makeFullWorld()
    try {
      const runWalk = (id: string, start: [number, number, number], dir: [number, number, number]) => {
        pw.createCharacter(id, start)
        pw.commitStep(1 / 60)
        for (let i = 0; i < 180; i++) {
          pw.planKinematicMove(id, [dir[0] * 0.12, 0, dir[2] * 0.12], 1 / 60)
          pw.commitStep(1 / 60)
        }
        return pw.getFeet(id)
      }
      // 南公路延伸段（在 z=146 南墙外）向南推进 21.6m，应被空气墙挡在 z<211
      const southPos = runWalk('p_s', [-28, 0.05, 190], [0, 0, 1])
      expect(southPos[2]).toBeLessThan(211)
      expect(southPos[2]).toBeGreaterThan(205) // 确实延伸走出了围墙 z=146 很远
      // 北码头岸线向北推进，不能落入大海
      const northPos = runWalk('p_n', [0, 0.05, -110], [0, 0, -1])
      expect(northPos[2]).toBeGreaterThan(-116)
      expect(northPos[1]).toBeGreaterThan(-0.2)
      // 西公路延伸段向西推进
      const westPos = runWalk('p_w', [-180, 0.05, -4], [-1, 0, 0])
      expect(westPos[0]).toBeGreaterThan(-193)
      expect(westPos[0]).toBeLessThan(-189) // 延伸段确实可走到 -189 以外
      // 东公路延伸段向东推进
      const eastPos = runWalk('p_e', [180, 0.05, -4], [1, 0, 0])
      expect(eastPos[0]).toBeLessThan(193)
      expect(eastPos[0]).toBeGreaterThan(189)
    } finally {
      pw.dispose()
    }
  })

  it('所有长搜类容器（海运集装箱/隔离保险箱/大保险/红保险）南侧 1.6m 落脚点真实可达且可搜', () => {
    const { map, pw } = makeFullWorld()
    try {
      let seq = 0
      for (const cs of map.containerSpawns) {
        if (!['sea_container_loot', 'quarantine_safe', 'safe_large', 'red_safe'].includes(cs.archetypeId)) continue
        const id = `probe-${seq++}`
        pw.createCharacter(id, [cs.position[0], cs.position[1] + 0.25, cs.position[2] + 1.6])
        for (let i = 0; i < 20; i++) {
          pw.planKinematicMove(id, [0, 0, 0], 1 / 60)
          pw.commitStep(1 / 60)
        }
        const p = pw.getFeet(id)
        const dist = Math.hypot(p[0] - cs.position[0], p[1] - cs.position[1], p[2] - cs.position[2])
        const range = getLootArchetype(cs.archetypeId).interactRange
        expect(dist, `${cs.sourceId} 落脚点距离容器 ${dist.toFixed(2)}m 超出交互距离`).toBeLessThan(range - 0.3)
        expect(Math.abs(p[1] - cs.position[1])).toBeLessThan(0.6)
        pw.removeCharacter(id)
      }
    } finally {
      pw.dispose()
    }
  })

  it('室内家具（桌椅/电脑/货架/书柜/床）不与墙体、地板、坡道、道具或彼此穿插', () => {
    const { map, pw } = makeFullWorld()
    try {
      const world = pw.world
      const furn = map.staticBoxes.filter((b) => b.tag === 'furniture' && b.material !== 'screen')
      // 收集家具自身静态碰撞体的 handle 以便在查询时排除（同一位置尺寸即自身）
      const selfHandles = new Set<number>()
      world.forEachCollider((col) => {
        const tr = col.translation()
        for (const b of furn) {
          if (Math.hypot(tr.x - b.position[0], tr.y - b.position[1], tr.z - b.position[2]) < 1e-4) selfHandles.add(col.handle)
        }
      })
      const overlaps: string[] = []
      for (const b of furn) {
        const shape = new RAPIER.Cuboid(b.size[0] / 2 - 0.012, b.size[1] / 2 - 0.012, b.size[2] / 2 - 0.012)
        world.intersectionsWithShape(
          { x: b.position[0], y: b.position[1], z: b.position[2] },
          { x: 0, y: 0, z: 0, w: 1 },
          shape,
          (col) => {
            if (selfHandles.has(col.handle)) return true
            overlaps.push(`家具 ${b.material} (${b.position.map((n) => n.toFixed(2)).join(',')}) 尺寸 ${b.size.join('x')} 与碰撞体 #${col.handle} 重叠`)
            return overlaps.length < 30
          },
          RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        )
      }
      expect(overlaps).toHaveLength(0)
    } finally {
      pw.dispose()
    }
  })

  it('摆放在桌面/货架顶的容器不陷入家具，且玩家在地面附近可按距离提示搜刮', () => {
    const { map, pw } = makeFullWorld()
    try {
      const elevated = map.containerSpawns.filter((cs) => cs.sourceId.startsWith('onfurn-'))
      expect(elevated.length).toBeGreaterThanOrEqual(15)
      let seq = 0
      for (const cs of elevated) {
        const arch = getLootArchetype(cs.archetypeId)

        // KCC 玩家胶囊找地面立足点（不站上桌面/架顶），水平 <2.3m 且脚底低于容器底
        let ok = false
        outer: for (const r of [1.2, 1.6, 2.0]) {
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2
            const id = `elv-${seq++}`
            pw.createCharacter(id, [cs.position[0] + Math.sin(a) * r, cs.position[1] - 0.2, cs.position[2] + Math.cos(a) * r])
            for (let i = 0; i < 14; i++) {
              pw.planKinematicMove(id, [0, 0, 0], 1 / 60)
              pw.commitStep(1 / 60)
            }
            const p = pw.getFeet(id)
            pw.removeCharacter(id)
            const horiz = Math.hypot(p[0] - cs.position[0], p[2] - cs.position[2])
            if (horiz < 2.3 && p[1] < cs.position[1] - 0.2 && Math.hypot(horiz, cs.position[1] - p[1]) < arch.interactRange) {
              ok = true
              break outer
            }
          }
        }
        expect(ok, `桌面/架顶容器 ${cs.sourceId} (${cs.archetypeId}) 找不到可搜刮立足点`).toBe(true)
      }
    } finally {
      pw.dispose()
    }
  })

  it('露天刷新的物资位于建筑外、不占道路、与容器不重叠，且 KCC 落脚点可搜', () => {
    const { map, pw } = makeFullWorld()
    try {
      const openLoot = map.containerSpawns.filter((cs) => cs.sourceId.startsWith('open-'))
      expect(openLoot.length).toBeGreaterThanOrEqual(100)
      let seq = 0
      for (const cs of openLoot) {
        for (const f of map.footprints) {
          const inside = Math.abs(cs.position[0] - f.cx) < f.w / 2 && Math.abs(cs.position[2] - f.cz) < f.d / 2
          expect(inside, `露天容器 ${cs.sourceId} 落入建筑轮廓`).toBe(false)
        }
        for (const r of map.roadRects) {
          const onRoad = Math.abs(cs.position[0] - r.cx) < r.w / 2 && Math.abs(cs.position[2] - r.cz) < r.d / 2
          expect(onRoad, `露天容器 ${cs.sourceId} 压占柏油道路`).toBe(false)
        }
        const arch = getLootArchetype(cs.archetypeId)
        let ok = false
        outer: for (const r of [1.2, 1.5, 1.8]) {
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2
            const id = `open-${seq++}`
            pw.createCharacter(id, [cs.position[0] + Math.sin(a) * r, cs.position[1] + 0.2, cs.position[2] + Math.cos(a) * r])
            for (let i = 0; i < 12; i++) {
              pw.planKinematicMove(id, [0, 0, 0], 1 / 60)
              pw.commitStep(1 / 60)
            }
            const p = pw.getFeet(id)
            pw.removeCharacter(id)
            const dist = Math.hypot(p[0] - cs.position[0], p[1] - cs.position[1], p[2] - cs.position[2])
            if (dist < arch.interactRange - 0.2 && Math.abs(p[1] - cs.position[1]) < 0.5) { ok = true; break outer }
          }
        }
        expect(ok, `露天容器 ${cs.sourceId} 无可用落脚点`).toBe(true)
      }
    } finally {
      pw.dispose()
    }
  })
})
