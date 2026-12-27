import * as THREE from 'three'
import type { Combatant } from '@gray-zone/raid'
import { getItemDef } from '@gray-zone/items'
import type { ModelLibrary } from '../assets/models'

const SKIN_COLOR = 0xb08d6f

/**
 * 第三人称 AI 人物视图：关节可动小人 + Sculta 武器/头盔/背心/背包挂接。
 * 朝向约定：yaw=0 面向 -Z（与 raid 核心 directionFromYawPitch 完全一致）。
 */
export class CharacterView {
  readonly root = new THREE.Group()
  private bodyPivot = new THREE.Group() // 用于倒地
  private torsoPivot = new THREE.Group()
  private legL = new THREE.Group()
  private legR = new THREE.Group()
  private armL = new THREE.Group()
  private armR = new THREE.Group()
  private gunMount = new THREE.Group()
  private headGroup = new THREE.Group()

  private helmetMount = new THREE.Group()
  private vestMount = new THREE.Group()
  private packMount = new THREE.Group()

  private bodyMats: THREE.MeshStandardMaterial[] = []
  private flashTimer = 0
  private walkPhase = 0
  private deathAnim = 0
  private currentGunKey = ''
  private equippedSig = ''

  constructor(private models: ModelLibrary, private isElite: boolean) {
    this.buildBody()
    this.root.add(this.bodyPivot)
  }

  private makeMat(color: number, rough = 0.78, metal = 0.05): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })
    this.bodyMats.push(m)
    return m
  }

  private box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }

  private buildBody(): void {
    const cloth = this.makeMat(this.isElite ? 0x3b4238 : 0x5b5643)
    const pants = this.makeMat(this.isElite ? 0x2f352e : 0x4a483b)
    const boot = this.makeMat(0x23211e)
    const skin = this.makeMat(SKIN_COLOR, 0.65)
    const vest = this.makeMat(this.isElite ? 0x2b302a : 0x484d37)

    this.bodyPivot.position.set(0, 0, 0)
    this.torsoPivot.position.set(0, 0.9, 0)
    this.bodyPivot.add(this.torsoPivot)

    // 躯干、腰部与战术背心
    this.torsoPivot.add(this.box(0.42, 0.54, 0.23, cloth, 0, 0.28, 0))
    this.torsoPivot.add(this.box(0.4, 0.12, 0.24, pants, 0, 0.02, 0))
    this.torsoPivot.add(this.box(0.45, 0.42, 0.27, vest, 0, 0.29, 0))

    // 头与面部/面罩
    this.headGroup.position.set(0, 0.6, 0)
    this.torsoPivot.add(this.headGroup)
    this.headGroup.add(this.box(0.22, 0.24, 0.23, skin, 0, 0.12, 0))
    const maskMat = this.makeMat(0x2a2d28)
    this.headGroup.add(this.box(0.23, 0.1, 0.05, maskMat, 0, 0.06, -0.11))
    const goggleMat = this.makeMat(0x1b2226, 0.2, 0.5)
    this.headGroup.add(this.box(0.19, 0.05, 0.04, goggleMat, 0, 0.16, -0.115))
    this.headGroup.add(this.helmetMount)
    this.helmetMount.position.set(0, 0.08, 0)
    this.vestMount.position.set(0, 0.02, 0)
    this.torsoPivot.add(this.vestMount)
    this.packMount.position.set(0, 0.07, 0)
    this.torsoPivot.add(this.packMount)

    // 双腿（髋部铰链 y=0.86）
    for (const [grp, side] of [
      [this.legL, -1],
      [this.legR, 1],
    ] as const) {
      grp.position.set(side * 0.13, -0.04, 0)
      grp.add(this.box(0.17, 0.76, 0.19, pants, 0, -0.38, 0))
      grp.add(this.box(0.18, 0.14, 0.27, boot, 0, -0.79, -0.03))
      this.torsoPivot.add(grp)
    }

    // 双臂（肩部铰链 y=0.5），右手持枪前伸
    for (const [grp, side] of [
      [this.armL, -1],
      [this.armR, 1],
    ] as const) {
      grp.position.set(side * 0.29, 0.5, 0)
      grp.add(this.box(0.13, 0.5, 0.14, cloth, 0, -0.22, 0))
      this.torsoPivot.add(grp)
    }
    this.armR.rotation.x = 1.25
    this.armR.rotation.z = 0.15
    this.armL.rotation.x = 1.35
    this.armL.rotation.z = -0.45

    // 枪挂点（放在胸前偏右，枪口 -Z）
    this.gunMount.position.set(0.17, 1.3, -0.28)
    this.bodyPivot.add(this.gunMount)
  }

  private syncEquipment(bot: Combatant): void {
    const activeWeapon = bot.loadout[bot.activeSlot] ?? bot.loadout.primary ?? bot.loadout.secondary
    const modelKey = activeWeapon ? getModelKeySafe(activeWeapon.itemId) : ''
    const sig = JSON.stringify([
      modelKey,
      bot.loadout.helmet?.itemId ?? '',
      bot.loadout.armor?.itemId ?? '',
      bot.loadout.backpack?.itemId ?? '',
    ])
    if (sig === this.equippedSig) return
    this.equippedSig = sig
    this.currentGunKey = modelKey

    this.gunMount.clear()
    if (modelKey && this.models.has(modelKey)) {
      const gun = this.models.instantiate(modelKey)
      this.gunMount.add(gun)
      // 左手托护木位置微调
      this.gunMount.position.set(0.17, 1.3, -0.24)
    }

    this.helmetMount.clear()
    if (bot.loadout.helmet && this.models.has(getModelKeySafe(bot.loadout.helmet.itemId))) {
      this.helmetMount.add(this.models.instantiate(getModelKeySafe(bot.loadout.helmet.itemId)))
    }

    this.vestMount.clear()
    if (bot.loadout.armor && this.models.has(getModelKeySafe(bot.loadout.armor.itemId))) {
      const vest = this.models.instantiate(getModelKeySafe(bot.loadout.armor.itemId))
      vest.scale.set(1.05, 1.0, 1.4)
      vest.position.set(0, 0.03, 0)
      this.vestMount.add(vest)
    }

    this.packMount.clear()
    if (bot.loadout.backpack) {
      const mk = getModelKeySafe(bot.loadout.backpack.itemId)
      if (this.models.has(mk)) {
        const pack = this.models.instantiate(mk)
        const bb = this.models.getBbox(mk)
        const minZ = bb ? bb.min[2] : -0.12
        pack.position.set(0, 0.04, 0.15 - minZ)
        this.packMount.add(pack)
      }
    }
  }

  flashHit(): void {
    this.flashTimer = 0.14
  }

  update(dt: number, bot: Combatant, timeSec: number): void {
    this.syncEquipment(bot)
    this.root.position.set(bot.position[0], bot.position[1], bot.position[2])
    this.root.rotation.y = bot.yaw

    for (const m of this.bodyMats) m.emissive.setRGB(this.flashTimer > 0 ? 0.55 : 0, 0, 0)
    if (this.flashTimer > 0) this.flashTimer -= dt

    if (!bot.health.alive) {
      this.deathAnim = Math.min(1, this.deathAnim + dt * 2.6)
      // 向后仰面倒地，不挡拾取
      this.bodyPivot.rotation.x = (this.deathAnim * Math.PI) / 2
      this.bodyPivot.position.y = 0.12 * this.deathAnim
      return
    }

    this.bodyPivot.rotation.x = 0
    this.bodyPivot.position.y = 0
    const speedFactor = Math.min(1.4, bot.speedMps / 2.6)
    this.walkPhase += dt * (4 + bot.speedMps * 3.2)
    const swing = bot.speedMps > 0.15 ? Math.sin(this.walkPhase) * 0.55 * speedFactor : 0
    this.legL.rotation.x = swing
    this.legR.rotation.x = -swing
    // 呼吸与瞄准俯仰
    this.torsoPivot.rotation.x = -bot.pitch * 0.45 + (bot.speedMps < 0.15 ? Math.sin(timeSec * 1.8) * 0.015 : 0)
    this.gunMount.rotation.x = bot.pitch * 0.55
    void this.currentGunKey
  }

  dispose(): void {
    for (const m of this.bodyMats) m.dispose()
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry && !o.geometry.userData['shared']) o.geometry.dispose()
    })
    this.root.removeFromParent()
  }
}

function getModelKeySafe(itemId: string): string {
  try {
    return getItemDef(itemId).modelKey
  } catch {
    return ''
  }
}
