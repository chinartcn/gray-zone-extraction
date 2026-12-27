import RAPIER from '@dimforge/rapier3d-compat'
import type { Shot, Shot as ContractShot, Vec3 } from '@gray-zone/contracts'
import type { RaidWorldPort, ShotHitResult } from '@gray-zone/raid'

export { RAPIER }

let rapierReady: Promise<unknown> | null = null
export function initRapier(): Promise<unknown> {
  if (!rapierReady) rapierReady = RAPIER.init()
  return rapierReady
}

// 碰撞分组（16 位 membership | 16 位 filter）
export const G_STATIC = 0b0001 // 静态世界：墙、地面、道具、门
export const G_CHAR = 0b0010 // 角色移动胶囊（只与静态世界碰撞）
export const G_HITBOX = 0b0100 // 角色部位命中传感器（只被子弹射线打）
export const G_RAY = 0b1000 // 射线本身

function groups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff)
}

export const GROUPS_STATIC = groups(G_STATIC, 0xffff)
export const GROUPS_CHAR = groups(G_CHAR, G_STATIC)
export const GROUPS_HITBOX = groups(G_HITBOX, G_RAY)
/** 射线过滤器：只打静态世界与部位命中盒，忽略角色移动胶囊 */
export const GROUPS_RAY = groups(G_RAY, G_STATIC | G_HITBOX)

export interface StaticBoxDesc {
  position: Vec3 // 中心点
  size: Vec3 // 全尺寸
  quaternion?: [number, number, number, number] // 可选旋转 (x,y,z,w)
  tag?: string
}

export interface HullColliderSet {
  position: Vec3
  rotationY: number
  hulls: number[][]
  fallbackSize?: Vec3
}

interface CharacterBody {
  id: string
  body: RAPIER.RigidBody
  moveCollider: RAPIER.Collider
  hitboxColliders: RAPIER.Collider[]
  hitboxHalfHeight: number // 用于死亡后隐藏/缩回命中盒
  alive: boolean
  vy: number
}

export const BODY_HITBOX_LAYOUT: { part: string; centerY: number; hx: number; hy: number; hz: number }[] = [
  { part: 'head', centerY: 1.6, hx: 0.13, hy: 0.13, hz: 0.13 },
  { part: 'thorax', centerY: 1.22, hx: 0.22, hy: 0.2, hz: 0.15 },
  { part: 'stomach', centerY: 0.88, hx: 0.2, hy: 0.15, hz: 0.14 },
  { part: 'leftArm', centerY: 1.15, hx: 0.08, hy: 0.24, hz: 0.08 },
  { part: 'rightArm', centerY: 1.15, hx: 0.08, hy: 0.24, hz: 0.08 },
  { part: 'leftLeg', centerY: 0.42, hx: 0.09, hy: 0.32, hz: 0.09 },
  { part: 'rightLeg', centerY: 0.42, hx: 0.09, hy: 0.32, hz: 0.09 },
]
// 左右臂/腿的水平偏移（x 局部偏移）
const PART_OFFSET_X: Record<string, number> = {
  head: 0,
  thorax: 0,
  stomach: 0,
  leftArm: -0.29,
  rightArm: 0.29,
  leftLeg: -0.13,
  rightLeg: 0.13,
}

export class PhysicsWorld implements RaidWorldPort {
  readonly world: RAPIER.World
  private kcc: RAPIER.KinematicCharacterController
  private botKcc: RAPIER.KinematicCharacterController
  private characters = new Map<string, CharacterBody>()
  private handleInfo = new Map<number, { combatantId: string; part?: string; kind: 'move' | 'hitbox' | 'static' }>()
  private doorColliders = new Map<string, RAPIER.Collider>()
  private staticBodies: RAPIER.RigidBody[] = []

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    this.world.timestep = 1 / 60
    this.kcc = this.world.createCharacterController(0.03)
    this.kcc.enableAutostep(0.45, 0.2, true)
    this.kcc.enableSnapToGround(0.5)
    this.kcc.setMaxSlopeClimbAngle((52 * Math.PI) / 180)
    this.kcc.setMinSlopeSlideAngle((62 * Math.PI) / 180)
    this.kcc.setApplyImpulsesToDynamicBodies(false)
    this.kcc.setCharacterMass(0)

    this.botKcc = this.world.createCharacterController(0.03)
    this.botKcc.enableAutostep(0.45, 0.2, true)
    this.botKcc.enableSnapToGround(0.5)
    this.botKcc.setMaxSlopeClimbAngle((52 * Math.PI) / 180)
    this.botKcc.setMinSlopeSlideAngle((62 * Math.PI) / 180)
    this.botKcc.setApplyImpulsesToDynamicBodies(false)
    this.botKcc.setCharacterMass(0)
  }

  addStaticBoxes(boxes: StaticBoxDesc[]): void {
    for (const b of boxes) {
      const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(b.position[0], b.position[1], b.position[2])
      if (b.quaternion) desc.setRotation({ x: b.quaternion[0], y: b.quaternion[1], z: b.quaternion[2], w: b.quaternion[3] })
      const body = this.world.createRigidBody(desc)
      this.staticBodies.push(body)
      const colDesc = RAPIER.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2)
        .setCollisionGroups(GROUPS_STATIC)
        .setFriction(0.85)
      const col = this.world.createCollider(colDesc, body)
      this.handleInfo.set(col.handle, { combatantId: '__world', kind: 'static' })
    }
  }

  addPropHullSets(sets: HullColliderSet[]): void {
    for (const s of sets) {
      const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(s.position[0], s.position[1], s.position[2])
      const half = s.rotationY / 2
      desc.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
      const body = this.world.createRigidBody(desc)
      this.staticBodies.push(body)
      let added = 0
      for (const hull of s.hulls) {
        const cd = RAPIER.ColliderDesc.convexHull(new Float32Array(hull))
        if (!cd) continue
        cd.setCollisionGroups(GROUPS_STATIC).setFriction(0.8)
        const col = this.world.createCollider(cd, body)
        this.handleInfo.set(col.handle, { combatantId: '__world', kind: 'static' })
        added++
      }
      if (added === 0) {
        const size = s.fallbackSize ?? [1, 1, 1]
        const cd = RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setTranslation(0, size[1] / 2, 0)
          .setCollisionGroups(GROUPS_STATIC)
        const col = this.world.createCollider(cd, body)
        this.handleInfo.set(col.handle, { combatantId: '__world', kind: 'static' })
      }
    }
  }

  /** 注册一扇可开关的门（带碰撞体），解锁后移除碰撞体 */
  addDoorCollider(doorId: string, position: Vec3, size: Vec3): void {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(position[0], position[1], position[2])
    const body = this.world.createRigidBody(bodyDesc)
    const col = this.world.createCollider(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setCollisionGroups(GROUPS_STATIC), body)
    this.doorColliders.set(doorId, col)
  }

  removeDoorCollider(doorId: string): void {
    const col = this.doorColliders.get(doorId)
    if (col) {
      this.handleInfo.delete(col.handle)
      const body = col.parent()
      this.world.removeCollider(col, true)
      if (body) this.world.removeRigidBody(body)
      this.doorColliders.delete(doorId)
    }
  }

  /** 为玩家或 AI 创建移动胶囊与 7 个部位命中盒 */
  createCharacter(id: string, position: Vec3, crouchOffset = 0): void {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(position[0], position[1] + 0.85, position[2])
    const body = this.world.createRigidBody(bodyDesc)
    const moveCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.52, 0.33).setCollisionGroups(GROUPS_CHAR).setFriction(0),
      body,
    )
    this.handleInfo.set(moveCollider.handle, { combatantId: id, kind: 'move' })

    const hitboxColliders: RAPIER.Collider[] = []
    for (const b of BODY_HITBOX_LAYOUT) {
      const ox = PART_OFFSET_X[b.part] ?? 0
      const desc = RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz)
        .setTranslation(ox, b.centerY - 0.85, 0)
        .setSensor(true)
        .setCollisionGroups(GROUPS_HITBOX)
      const col = this.world.createCollider(desc, body)
      this.handleInfo.set(col.handle, { combatantId: id, part: b.part, kind: 'hitbox' })
      hitboxColliders.push(col)
    }
    this.characters.set(id, { id, body, moveCollider, hitboxColliders, hitboxHalfHeight: 0.85, alive: true, vy: 0 })
    void crouchOffset
  }

  removeCharacter(id: string): void {
    const ch = this.characters.get(id)
    if (!ch) return
    this.world.removeRigidBody(ch.body)
    for (const c of [ch.moveCollider, ...ch.hitboxColliders]) this.handleInfo.delete(c.handle)
    this.characters.delete(id)
  }

  getCharacterFeetPosition(id: string): Vec3 {
    const ch = this.characters.get(id)!
    const t = ch.body.translation()
    return [t.x, t.y - 0.85, t.z]
  }

  setCharacterAlive(id: string, alive: boolean): void {
    const ch = this.characters.get(id)
    if (!ch) return
    ch.alive = alive
    for (const col of ch.hitboxColliders) col.setEnabled(alive)
  }

  /** 直接传送角色（传送后立即生效到刚体与碰撞体，随后 step 更新 broadphase） */
  teleportCharacter(id: string, feetPos: Vec3): void {
    const ch = this.characters.get(id)
    if (!ch) return
    ch.vy = 0
    const p = { x: feetPos[0], y: feetPos[1] + 0.85, z: feetPos[2] }
    ch.body.setTranslation(p, false)
    ch.body.setNextKinematicTranslation(p)
    ch.moveCollider.setTranslation(p)
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** 用 KCC 计算位移并登记 setNextKinematicTranslation（待 commitStep 统一提交） */
  planKinematicMove(id: string, horizontalDelta: Vec3, dtSec: number, jumpVel?: number): void {
    const ch = this.characters.get(id)
    if (!ch || !ch.alive) return
    const cur = ch.body.translation()
    let vy = ch.vy
    if (jumpVel !== undefined && jumpVel > 0) vy = jumpVel
    else vy -= 18.0 * dtSec
    ch.vy = vy

    const desired = { x: horizontalDelta[0], y: vy * dtSec, z: horizontalDelta[2] }
    const controller = id === 'player' ? this.kcc : this.botKcc
    controller.computeColliderMovement(ch.moveCollider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS_CHAR)
    const m = controller.computedMovement()
    const next = { x: cur.x + m.x, y: cur.y + m.y, z: cur.z + m.z }
    ch.body.setNextKinematicTranslation(next)
    if (controller.computedGrounded() && ch.vy < 0) ch.vy = 0
  }

  /** 提交本固定步所有运动学位移并刷新 broad-phase（之后射线/LOS 立即读到最新位置） */
  commitStep(dtSec: number): void {
    this.world.timestep = dtSec
    this.world.step()
  }

  /** 玩家脚底位置查询（在 commitStep 后调用） */
  getFeet(id: string): Vec3 {
    return this.getCharacterFeetPosition(id)
  }

  isGrounded(id: string): boolean {
    const ch = this.characters.get(id)
    if (!ch) return false
    const controller = id === 'player' ? this.kcc : this.botKcc
    void controller
    return ch.vy === 0
  }

  /** 移动角色朝向（让命中盒跟随 yaw 旋转） */
  setCharacterYaw(id: string, yaw: number): void {
    const ch = this.characters.get(id)
    if (!ch) return
    const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
    ch.body.setRotation(q, false)
    ch.body.setNextKinematicRotation(q)
  }

  /**
   * 子弹射线：命中静态世界返回 targetId=null；命中部位传感器返回 combatantId + hitPart。
   * 忽略 kind==='move' 的移动胶囊与 ignoreTargetId 自身的所有碰撞体。
   */
  castBulletRay(
    origin: Vec3,
    direction: Vec3,
    maxDist: number,
    ignoreTargetId: string,
  ): { point: Vec3; distance: number; normal: Vec3; targetId: string | null; hitPart?: string } | null {
    const len = Math.hypot(direction[0], direction[1], direction[2]) || 1
    const dir = { x: direction[0] / len, y: direction[1] / len, z: direction[2] / len }
    const ray = new RAPIER.Ray({ x: origin[0], y: origin[1], z: origin[2] }, dir)
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDist,
      true,
      undefined,
      GROUPS_RAY,
      undefined,
      undefined,
      (col) => {
        const info = this.handleInfo.get(col.handle)
        if (!info) return true
        if (info.combatantId === ignoreTargetId) return false
        if (info.kind === 'move') return false
        if (col.isSensor() && info.kind !== 'hitbox') return false
        return true
      },
    )
    if (!hit) return null
    const toi = hit.timeOfImpact
    const info = this.handleInfo.get(hit.collider.handle)
    const isChar = info?.kind === 'hitbox'
    const pt: Vec3 = [origin[0] + dir.x * toi, origin[1] + dir.y * toi, origin[2] + dir.z * toi]
    return {
      point: pt,
      distance: toi,
      normal: [hit.normal.x, hit.normal.y, hit.normal.z],
      targetId: isChar ? info.combatantId : null,
      ...(isChar && info.part ? { hitPart: info.part } : {}),
    }
  }

  /** 视线检查：只被静态世界（墙、楼板、道具、门）遮挡，角色身体不挡视线 */
  hasLineOfSight(fromEye: Vec3, toEye: Vec3): boolean {
    const dx = toEye[0] - fromEye[0]
    const dy = toEye[1] - fromEye[1]
    const dz = toEye[2] - fromEye[2]
    const dist = Math.hypot(dx, dy, dz)
    if (dist < 0.08) return true
    const ray = new RAPIER.Ray({ x: fromEye[0], y: fromEye[1], z: fromEye[2] }, { x: dx / dist, y: dy / dist, z: dz / dist })
    const hit = this.world.castRay(
      ray,
      dist - 0.06,
      true,
      undefined,
      groups(G_RAY, G_STATIC),
      undefined,
      undefined,
      (col) => {
        const info = this.handleInfo.get(col.handle)
        return !info || info.kind === 'static'
      },
    )
    return hit === null
  }

  /** 供 Raid 核心 stepBotAi 调用的角色碰撞位移（KCC 滑动 + 地面吸附） */
  moveCharacter(id: string, _from: Vec3, to: Vec3): Vec3 {
    const ch = this.characters.get(id)
    if (!ch || !ch.alive) return to
    const cur = ch.body.translation()
    const controller = id === 'player' ? this.kcc : this.botKcc
    ch.vy = Math.max(-22, ch.vy - 18 * this.world.timestep)
    const dx = to[0] - cur.x
    const dz = to[2] - cur.z
    controller.computeColliderMovement(ch.moveCollider, { x: dx, y: ch.vy * this.world.timestep, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS_CHAR)
    const m = controller.computedMovement()
    const next = { x: cur.x + m.x, y: cur.y + m.y, z: cur.z + m.z }
    if (controller.computedGrounded() && ch.vy < 0) ch.vy = 0
    ch.body.setTranslation(next, false)
    ch.body.setNextKinematicTranslation(next)
    return [next.x, next.y - 0.85, next.z]
  }

  // ─── RaidWorldPort 接口实现 ─────────────────────────────────────────────

  castShot(shot: ContractShot, maxDist: number, ignoreTargetId: string): ShotHitResult | null {
    const res = this.castBulletRay(shot.origin, shot.direction, maxDist, ignoreTargetId)
    if (!res) return null
    return {
      point: res.point,
      distance: res.distance,
      targetId: res.targetId,
      ...(res.hitPart ? { hitPart: res.hitPart } : {}),
    }
  }

  dispose(): void {
    this.world.free()
    this.characters.clear()
    this.handleInfo.clear()
    this.doorColliders.clear()
  }
}
