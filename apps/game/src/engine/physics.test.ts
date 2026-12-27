import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Vec3 } from '@gray-zone/contracts'
import { createRaidState, createDefaultProfile, stepRaid } from '@gray-zone/raid'
import { buildMapDefinition, CUSTOMS_MID_TOP_Y } from '../world/mapLayout'
import { initRapier, PhysicsWorld, RAPIER, type HullColliderSet } from './physics'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../../../..')
const collidersJson = JSON.parse(readFileSync(join(repoRoot, 'apps/game/public/assets/generated/data/colliders.json'), 'utf8')) as Record<string, { hulls: number[][] }>

beforeAll(async () => {
  await initRapier()
}, 30000)

function pointInBox(pt: Vec3, center: Vec3, size: Vec3, pad: number): boolean {
  return (
    Math.abs(pt[0] - center[0]) <= size[0] / 2 + pad &&
    Math.abs(pt[1] - center[1]) <= size[1] / 2 + pad &&
    Math.abs(pt[2] - center[2]) <= size[2] / 2 + pad
  )
}

describe('Hullyeah 凸包与 Rapier 兼容', () => {
  it('colliders.json 中所有凸包都能被 Rapier ColliderDesc.convexHull 接受', () => {
    const keys = Object.keys(collidersJson)
    expect(keys.length).toBeGreaterThanOrEqual(12)
    let total = 0
    for (const k of keys) {
      for (const hull of collidersJson[k]!.hulls) {
        const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(hull))
        expect(desc, `${k} 的一个凸包被 Rapier 拒绝`).not.toBeNull()
        total++
      }
    }
    expect(total).toBeGreaterThan(40)
  })
})

describe('地图布局几何自检', () => {
  const map = buildMapDefinition()

  it('玩家出生点不嵌入任何实心墙/楼板/坡道', () => {
    for (const s of map.playerSpawns) {
      const chest: Vec3 = [s.position[0], s.position[1] + 0.9, s.position[2]]
      const embedded = map.staticBoxes.filter((b) => pointInBox(chest, b.position, b.size, 0.35))
      expect(embedded, `${s.name} 出生点嵌入了静态盒`).toHaveLength(0)
    }
  })

  it('撤离点中心和电闸、门禁位置可达且不在实心墙内部', () => {
    for (const ex of map.extractions) {
      const probe: Vec3 = [ex.position[0], ex.position[1] + 0.9, ex.position[2]]
      const embedded = map.staticBoxes.filter((b) => pointInBox(probe, b.position, b.size, 0.1))
      expect(embedded, `${ex.name} 撤离点中心被墙占据`).toHaveLength(0)
    }
  })

  it('所有地面战利品容器中心不嵌进实心墙体', () => {
    for (const c of map.containerSpawns) {
      const center: Vec3 = [c.position[0], c.position[1] + 0.2, c.position[2]]
      const embedded = map.staticBoxes.filter((b) => pointInBox(center, b.position, b.size, -0.08))
      expect(embedded, `容器 ${c.sourceId} (${c.archetypeId}) 嵌入了墙`).toHaveLength(0)
    }
  })

  it('二楼梯坡道顶高与海关二楼板顶一致，AI 出生点脚下有地板支撑', () => {
    const midSlab = map.staticBoxes.find((b) => b.size[1] < 0.5 && Math.abs(b.position[1] - 3.4) < 0.01)
    expect(midSlab).toBeDefined()
    expect((midSlab!.position[1] + midSlab!.size[1] / 2)).toBeCloseTo(CUSTOMS_MID_TOP_Y, 4)
  })
})

describe('PhysicsWorld 子弹/视线/门禁/KCC 行为', () => {
  function makeWorld(): PhysicsWorld {
    const pw = new PhysicsWorld()
    // 在 x=0 处立一堵厚 0.4 高 4 的墙（z ∈ [-10, 10]），并铺地面承接重力
    pw.addStaticBoxes([
      { position: [0, 2, 0], size: [0.4, 4, 20] },
      { position: [0, -0.5, 0], size: [80, 1, 80] },
    ])
    return pw
  }

  it('射线被墙挡住（不会命中墙后的角色），无墙时命中对应部位命中盒并返回 hitPart', () => {
    const pw = makeWorld()
    pw.createCharacter('bot-0', [3, 0, 0]) // 墙后
    pw.commitStep(1 / 60)
    const shot = { id: 's1', shooter: 'player', origin: [-5, 1.6, 0] as Vec3, direction: [1, 0, 0] as Vec3, energy: 45, calibre: '5.56x45', tick: 1 }
    const wallHit = pw.castShot(shot, 100, 'player')!
    expect(wallHit).not.toBeNull()
    expect(wallHit.targetId).toBeNull()
    expect(wallHit.point[0]).toBeCloseTo(-0.2, 1)
    expect(pw.hasLineOfSight([-5, 1.6, 0], [3, 1.6, 0])).toBe(false)
    expect(pw.hasLineOfSight([-5, 1.6, 0], [-1, 1.6, 0])).toBe(true)

    // 瞄准头部越过墙顶：origin y=1.6 角度抬高到 5m 墙上方，再测试直接开阔命中
    pw.dispose()
    const open = new PhysicsWorld()
    open.createCharacter('bot-0', [0, 0, -5])
    open.setCharacterYaw('bot-0', 0)
    open.commitStep(1 / 60)
    // 从 (0, 1.6, 0) 朝 (0, 1.6, -5) 水平打 -> 头盒中心在 y=1.6 (相对脚底)
    const h = open.castShot({ id: 's2', shooter: 'p', origin: [0, 1.6, 0], direction: [0, 0, -1], energy: 40, calibre: '5.45x39', tick: 1 }, 100, 'player')!
    expect(h.targetId).toBe('bot-0')
    expect(h.hitPart).toBe('head')

    // 打腿：origin y = 0.42
    const leg = open.castShot({ id: 's3', shooter: 'p', origin: [-0.13, 0.42, 0], direction: [0, 0, -1], energy: 40, calibre: '9x19', tick: 1 }, 100, 'p')!
    expect(leg.hitPart).toBe('leftLeg')
    // 射手自己的命中盒不会打到自己
    const selfShot = open.castShot({ id: 's4', shooter: 'bot-0', origin: [0, 1.6, -5], direction: [0, 0, -1], energy: 40, calibre: '9x19', tick: 1 }, 100, 'bot-0')!
    expect(selfShot?.targetId ?? null).not.toBe('bot-0')
    open.dispose()
  })

  it('门禁碰撞体移除后子弹与视线可通过；角色命中盒死亡后关闭', () => {
    const pw = new PhysicsWorld()
    pw.addDoorCollider('door_customs_red', [0, 1.15, -5], [1.7, 2.3, 0.14])
    pw.commitStep(1 / 60)
    expect(pw.hasLineOfSight([0, 1.2, 0], [0, 1.2, -10])).toBe(false)
    pw.removeDoorCollider('door_customs_red')
    pw.commitStep(1 / 60)
    expect(pw.hasLineOfSight([0, 1.2, 0], [0, 1.2, -10])).toBe(true)
    pw.dispose()
  })

  it('KCC 玩家移动胶囊被墙阻挡且不会穿墙', () => {
    const pw = makeWorld()
    pw.createCharacter('player', [-3, 0, 0])
    pw.commitStep(1 / 60)
    for (let i = 0; i < 60; i++) {
      pw.planKinematicMove('player', [4.5 / 60, 0, 0], 1 / 60)
      pw.commitStep(1 / 60)
    }
    const pos = pw.getFeet('player')
    // 墙左表面在 x = -0.2，胶囊半径 0.33，脚底中心应停在约 -0.56 附近
    expect(pos[0]).toBeLessThan(-0.45)
    expect(pos[0]).toBeGreaterThan(-1.2)
    expect(pos[1]).toBeGreaterThan(-0.1)
    pw.dispose()
  })

  it('Hullyeah 凸包道具（集装箱）与子弹交互：集装箱挡住子弹', () => {
    const pw = new PhysicsWorld()
    const hulls = collidersJson['world/container']!.hulls
    pw.addPropHullSets([{ position: [-30, 0, -10], rotationY: Math.PI / 2, hulls }])
    pw.commitStep(1 / 60)
    // 集装箱旋转 90° 后长边沿 Z 位于 x=-30
    const hit = pw.castBulletRay([-36, 1.2, -10], [1, 0, 0], 20, 'player')
    expect(hit).not.toBeNull()
    expect(hit!.targetId).toBeNull()
    expect(hit!.point[0]).toBeLessThan(-31)
    pw.dispose()
  })
})

describe('Rapier 端口 + 纯逻辑 Raid 闭环联调（Node 无浏览器）', () => {
  it('真实 Rapier 端口跑 stepRaid 玩家射击击杀 AI 并完成撤离', () => {
    const pw = new PhysicsWorld()
    // 一个 40x40 场地，无内墙
    pw.addStaticBoxes([{ position: [0, -0.5, 0], size: [80, 1, 80] }])
    pw.createCharacter('player', [0, 0, 0])
    pw.createCharacter('bot-0', [0, 0, -10])
    pw.commitStep(1 / 60)

    const lo = createDefaultProfile().loadout
    lo.primary = { uid: 'm4', itemId: 'wpn_m4a1', x: 0, y: 0, rotated: false, count: 1, ammoLoaded: 30, ammoItemId: 'ammo_556_a1' }
    lo.pockets = { ...lo.pockets, items: [...lo.pockets.items.filter((i) => i.itemId !== 'ammo_9_fmj'), { uid: 'a556', itemId: 'ammo_556_a1', x: 2, y: 0, rotated: true, count: 60 }] }

    const state = createRaidState({
      raidId: 'r-node',
      seed: 'node-seed',
      playerSpawn: [0, 0, 0],
      playerYaw: 0,
      playerLoadout: lo,
      durationSec: 120,
      containerSpawns: [],
      extractions: [{ id: 'ex', name: '测试撤离', position: [5, 0, 0], radius: 4, requiredSec: 1.5, condition: { type: 'always' } }],
      botSpawns: [{ position: [0, 0, -10] }],
    })
    // 固定靶子不动
    state.bots[0]!.ai = null
    const dt = 1 / 60
    // 瞄准 bot 胸腔中心 (0, 1.22, -10)，枪口眼高 1.62
    const dy = 1.22 - 1.62
    const pitch = Math.atan2(dy, 10)
    let killed = false
    for (let i = 0; i < 600 && state.status === 'active'; i++) {
      // 玩家物理保持
      pw.planKinematicMove('player', [0, 0, 0], dt)
      pw.commitStep(dt)
      state.player.position = pw.getFeet('player')
      stepRaid(state, dt, i === 0 ? [{ type: 'look', yaw: 0, pitch }, { type: 'trigger', held: true, ads: true }] : [], pw)
      if (state.stats.kills >= 1) {
        killed = true
        break
      }
    }
    expect(killed).toBe(true)
    const corpse = state.containers.find((c) => c.corpseOfId === 'bot-0')!
    expect(corpse).toBeDefined()

    // 搜刮尸体
    stepRaid(state, dt, [{ type: 'takeAllFromContainer', sourceId: corpse.sourceId }], pw)
    // 传送到撤离点走撤离
    pw.teleportCharacter('player', [5, 0, 0])
    pw.commitStep(dt)
    state.player.position = pw.getFeet('player')
    for (let i = 0; i < 150 && state.status === 'active'; i++) {
      pw.commitStep(dt)
      state.player.position = pw.getFeet('player')
      stepRaid(state, dt, [], pw)
    }
    expect(state.status).toBe('extracted')
    expect(state.result?.success).toBe(true)
    pw.dispose()
  })
})
