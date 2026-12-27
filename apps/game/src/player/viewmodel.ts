import * as THREE from 'three'
import { getItemDef } from '@gray-zone/items'
import type { Combatant } from '@gray-zone/raid'
import type { ModelLibrary } from '../assets/models'

/** 独立的第一人称视模场景：不受墙体穿插影响，拥有独立灯光与 FOV */
export class ViewmodelController {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  private gunPivot = new THREE.Group() // 位置与旋转（ADS 插值/呼吸）
  private gunSway = new THREE.Group() // 后坐与换弹旋转
  private gunHolder = new THREE.Group()
  private armsGroup = new THREE.Group()
  private muzzleFlash = new THREE.Group()
  private flashLight: THREE.PointLight

  private currentModelKey = ''
  private bboxMaxY = 0.08
  private bboxMaxZ = 0.3
  private adsPitchTarget = 0
  private muzzleLocalZ = -0.6
  private readonly gunScale = 0.86

  private kickZ = 0
  private kickPitch = 0
  private flashTimer = 0
  private walkPhase = 0
  adsAlpha = 0
  private swayX = 0
  private swayY = 0

  constructor() {
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.01, 5)
    const hemi = new THREE.HemisphereLight(0xeef4ff, 0x3d3a30, 1.3)
    this.scene.add(hemi)
    const dir = new THREE.DirectionalLight(0xfff0d2, 1.45)
    dir.position.set(1.5, 2.5, 2.0)
    this.scene.add(dir)
    const rim = new THREE.DirectionalLight(0x9cb8e0, 0.6)
    rim.position.set(-2, 1, -2)
    this.scene.add(rim)

    this.scene.add(this.gunPivot)
    this.gunPivot.add(this.gunSway)
    this.gunSway.add(this.gunHolder)
    this.gunHolder.add(this.armsGroup)
    this.gunHolder.add(this.muzzleFlash)

    // 枪口火光（星芒交叉面片）
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    for (let i = 0; i < 3; i++) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.07), flashMat)
      plane.rotation.z = (i * Math.PI) / 3
      plane.position.x = 0.04
      const wrap = new THREE.Group()
      wrap.add(plane)
      wrap.rotation.y = Math.PI / 2
      wrap.rotation.x = (i * Math.PI) / 3
      this.muzzleFlash.add(wrap)
    }
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.18, 8), flashMat)
    core.rotation.x = -Math.PI / 2
    core.position.z = -0.09
    this.muzzleFlash.add(core)
    this.muzzleFlash.visible = false

    this.flashLight = new THREE.PointLight(0xffb84d, 0, 3)
    this.gunHolder.add(this.flashLight)
  }

  onResize(aspect: number): void {
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  onShot(heavy = false): void {
    this.kickZ += heavy ? 0.11 : 0.055
    this.kickPitch += heavy ? 0.14 : 0.055
    this.flashTimer = 0.05
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2
    const s = 0.85 + Math.random() * 0.5
    this.muzzleFlash.scale.set(s, s, s)
  }

  onLookDelta(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00045, -0.04, 0.04)
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00045, -0.04, 0.04)
  }

  private rebuildWeapon(modelKey: string): void {
    this.gunHolder.clear()
    this.gunHolder.add(this.armsGroup)
    this.gunHolder.add(this.muzzleFlash)
    this.gunHolder.add(this.flashLight)
    this.currentModelKey = modelKey
    if (!modelKey || !this.lib?.has(modelKey)) return
    const gun = this.lib.instantiate(modelKey)
    gun.scale.setScalar(this.gunScale)
    const bb = this.lib.getBbox(modelKey)
    if (bb) {
      this.bboxMaxY = bb.max[1] * this.gunScale
      this.bboxMaxZ = bb.max[2]
      this.muzzleLocalZ = bb.min[2] * this.gunScale
      gun.position.x = -(bb.min[0] + bb.max[0]) / 2 * this.gunScale
    }
    this.gunHolder.add(gun)
    this.muzzleFlash.position.set(0, 0.015, this.muzzleLocalZ - 0.02)
    this.flashLight.position.set(0, 0.05, this.muzzleLocalZ - 0.2)

    // 贴合握把与护木的战术手套 + 连续前臂（手套定位后前臂从手腕精确连向屏幕右下）
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x252721, roughness: 0.85, metalness: 0.02 })
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3b4235, roughness: 0.88, metalness: 0.02 })
    const connectLimb = (fromP: THREE.Vector3, toP: THREE.Vector3, rFrom: number, rTo: number, mat: THREE.Material) => {
      const delta = toP.clone().sub(fromP)
      const len = delta.length()
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTo, rFrom, len, 10), mat)
      m.position.copy(fromP).add(toP).multiplyScalar(0.5)
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
      return m
    }
    const addHand = (palm: THREE.Vector3, wrist: THREE.Vector3, forearmEnd: THREE.Vector3) => {
      const handMesh = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.04, 0.048), gloveMat)
      handMesh.position.copy(palm)
      this.gunHolder.add(handMesh)
      const wristBand = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.034), gloveMat)
      wristBand.position.copy(wrist)
      this.gunHolder.add(wristBand)
      this.gunHolder.add(connectLimb(wrist, forearmEnd, 0.02, 0.028, sleeveMat))
    }

    const s = this.gunScale
    const isPistol = modelKey === 'weapon/g17'
    // 握把中段的 GLB 局部坐标（Z-up 源已在导出时转换）
    const gripSpec: Record<string, { gy: number; gz: number; hy: number; hz: number }> = {
      'weapon/mp5': { gy: -0.075, gz: 0.032, hy: -0.038, hz: -0.175 },
      'weapon/m4a1': { gy: -0.068, gz: 0.03, hy: -0.03, hz: -0.23 },
      'weapon/ak74': { gy: -0.068, gz: 0.03, hy: -0.03, hz: -0.175 },
      'weapon/mosin': { gy: -0.022, gz: 0.03, hy: -0.01, hz: -0.2 },
      'weapon/g17': { gy: -0.048, gz: 0.03, hy: -0.052, hz: 0.026 },
    }
    const gs = gripSpec[modelKey] ?? { gy: -0.07, gz: 0.03, hy: -0.03, hz: -0.17 }
    // 右手（握把）：前臂向身体右下方延伸，远端落在视锥外避免近镜粗管遮挡
    addHand(
      new THREE.Vector3(0.006, gs.gy * s, gs.gz * s),
      new THREE.Vector3(0.026, (gs.gy - 0.05) * s, (gs.gz + 0.03) * s),
      new THREE.Vector3(0.24, -0.36, 0.02),
    )
    // 左手（护木下沿托握；手枪为双手叠握）
    const lhPalm = new THREE.Vector3(isPistol ? -0.007 : -0.012, gs.hy * s, gs.hz * s)
    const lhWrist = isPistol
      ? new THREE.Vector3(-0.014, (gs.hy - 0.045) * s, (gs.hz + 0.03) * s)
      : new THREE.Vector3(-0.042, gs.hy * s - 0.05, (gs.hz + 0.045) * s)
    addHand(lhPalm, lhWrist, new THREE.Vector3(-0.26, -0.34, -0.05))
    this.adsPitchTarget = modelKey === 'weapon/mp5' ? 0.1 : modelKey === 'weapon/ak74' ? 0.05 : modelKey === 'weapon/mosin' ? -0.05 : modelKey === 'weapon/g17' ? 0.06 : 0
  }

  private lib: ModelLibrary | null = null
  attachLibrary(lib: ModelLibrary): void {
    this.lib = lib
  }

  attachEnvironment(tex: THREE.Texture): void {
    this.scene.environment = tex
    this.scene.environmentIntensity = 0.22
  }

  update(
    dt: number,
    player: Combatant,
    cameraFovBase: number,
    mainCamera: THREE.PerspectiveCamera,
    timeSec: number,
  ): { worldMuzzlePos: THREE.Vector3; worldMuzzleDir: THREE.Vector3 } {
    const weaponItem = player.loadout[player.activeSlot] ?? player.loadout.primary ?? player.loadout.secondary
    const mk = weaponItem ? getItemDef(weaponItem.itemId).modelKey : ''
    if (mk !== this.currentModelKey) this.rebuildWeapon(mk)

    const adsTarget = player.ads && player.reloadTimerSec <= 0 && !player.medUse ? 1 : 0
    this.adsAlpha += (adsTarget - this.adsAlpha) * Math.min(1, dt * 14)

    // 走路摆动
    const speedRatio = Math.min(1.6, player.speedMps / 3.8)
    this.walkPhase += dt * (4 + player.speedMps * 2.6)
    const bobAmp = speedRatio * (1 - this.adsAlpha * 0.85)
    const bobX = Math.cos(this.walkPhase * 0.5) * 0.012 * bobAmp
    const bobY = Math.abs(Math.sin(this.walkPhase)) * 0.014 * bobAmp
    const breathY = Math.sin(timeSec * 1.7) * 0.0025 * (1 - this.adsAlpha * 0.6)

    // 衰减惯性
    this.kickZ *= Math.exp(-dt * 18)
    this.kickPitch *= Math.exp(-dt * 16)
    this.swayX *= Math.exp(-dt * 9)
    this.swayY *= Math.exp(-dt * 9)

    const hip = new THREE.Vector3(0.165, -0.165, -0.55)
    // 开镜以准星特征点 (0, sy, sz) 精确落在相机光轴 (x=0, y=0) 为准，pivot.z 按枪托尾端离眼净空 clear 计算
    // pitch 为枪身微仰角（gunHolder.rotation.x），把高枪托顶面压到照门视野之外
    const adsSpec: Record<string, { sy: number; sz: number; pitch: number; clear: number }> = {
      'weapon/mp5': { sy: 0.042, sz: -0.245, pitch: 0.1, clear: 0.28 },
      'weapon/m4a1': { sy: 0.076, sz: 0.04, pitch: 0, clear: 0.22 },
      'weapon/ak74': { sy: 0.054, sz: -0.09, pitch: 0.05, clear: 0.26 },
      'weapon/mosin': { sy: 0.046, sz: -0.1, pitch: -0.05, clear: 0.28 },
      'weapon/g17': { sy: 0.056, sz: 0.05, pitch: 0.06, clear: 0.3 },
    }
    const spec = adsSpec[this.currentModelKey] ?? { sy: this.bboxMaxY / this.gunScale * 0.72, sz: -0.2, pitch: 0.05, clear: 0.26 }
    const s = this.gunScale
    const cp = Math.cos(spec.pitch)
    const sp = Math.sin(spec.pitch)
    const rotSightY = cp * spec.sy * s - sp * spec.sz * s
    const rotRearZ = sp * -0.05 * s + cp * this.bboxMaxZ * s
    const ads = new THREE.Vector3(0, -rotSightY, -spec.clear - rotRearZ)
    this.gunHolder.rotation.x = spec.pitch * this.adsAlpha
    const basePos = hip.lerp(ads, this.adsAlpha)

    this.gunPivot.position.set(
      basePos.x + bobX + this.swayX * (1 - this.adsAlpha * 0.7),
      basePos.y + bobY + breathY + this.swayY * (1 - this.adsAlpha * 0.7),
      basePos.z,
    )

    let rx = 0
    let ry = 0
    let rz = 0
    let py = 0
    if (player.reloadTimerSec > 0 && player.reloadTotalSec > 0) {
      const p = 1 - player.reloadTimerSec / player.reloadTotalSec
      const wave = Math.sin(p * Math.PI)
      rx = -0.48 * wave
      rz = 0.52 * wave
      ry = 0.28 * wave
      py = -0.1 * wave
    } else if (player.medUse && player.medUse.totalSec > 0) {
      const p = 1 - player.medUse.remainingSec / player.medUse.totalSec
      const wave = Math.sin(p * Math.PI)
      rx = -0.75 * wave
      py = -0.18 * wave
      this.gunPivot.visible = p < 0.85
    } else {
      this.gunPivot.visible = true
    }

    this.gunSway.position.set(0, py, this.kickZ)
    this.gunSway.rotation.set(rx + this.kickPitch, ry, rz)

    if (this.flashTimer > 0) {
      this.flashTimer -= dt
      this.muzzleFlash.visible = this.flashTimer > 0
      this.flashLight.intensity = 3.2
    } else {
      this.muzzleFlash.visible = false
      this.flashLight.intensity = 0
    }

    mainCamera.fov = cameraFovBase - this.adsAlpha * (weaponItem && getItemDef(weaponItem.itemId).weapon?.calibre === '7.62x54R' ? 36 : 24)
    mainCamera.updateProjectionMatrix()

    this.scene.updateMatrixWorld(true)
    mainCamera.updateMatrixWorld(true)
    const muzzleWorldView = new THREE.Vector3(0, 0.02, this.muzzleLocalZ)
    this.gunHolder.localToWorld(muzzleWorldView)
    // 将视模枪口方向映射回主相机视线，供曳光起点使用
    const camPos = new THREE.Vector3().setFromMatrixPosition(mainCamera.matrixWorld)
    const dir = new THREE.Vector3()
    mainCamera.getWorldDirection(dir)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(mainCamera.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(mainCamera.quaternion)
    const spreadSide = (1 - this.adsAlpha) * 0.16
    const worldMuzzle = camPos.clone().addScaledVector(dir, 0.65).addScaledVector(right, spreadSide).addScaledVector(up, -0.12)
    return { worldMuzzlePos: worldMuzzle, worldMuzzleDir: dir }
  }
}

interface Tracer {
  mesh: THREE.Mesh
  life: number
  maxLife: number
}

interface Particle {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  life: number
}

/** 弹道曳光、弹孔、火花与血雾粒子 */
export class EffectsManager {
  private group = new THREE.Group()
  private tracers: Tracer[] = []
  private particles: Particle[] = []
  private decals: THREE.Mesh[] = []
  private sparkGeo = new THREE.BoxGeometry(0.03, 0.03, 0.03)
  private decalGeo = new THREE.CircleGeometry(0.045, 8)
  private decalMat = new THREE.MeshBasicMaterial({ color: 0x1b1916, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  private tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  private bloodMat = new THREE.MeshBasicMaterial({ color: 0xb31616 })
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffcf70 })

  constructor(scene: THREE.Scene) {
    scene.add(this.group)
  }

  spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const dist = from.distanceTo(to)
    if (dist < 1.2) return
    // 曳光弹短亮条（全长的 28%）从枪口飞向终点
    const dir = to.clone().sub(from).normalize()
    const start = from.clone().addScaledVector(dir, Math.max(0, dist - Math.min(14, dist * 0.45)))
    const end = to.clone()
    const len = start.distanceTo(end)
    const geo = new THREE.CylinderGeometry(0.008, 0.008, len, 4)
    geo.rotateX(Math.PI / 2)
    const mat = this.tracerMat.clone()
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.copy(start).add(end).multiplyScalar(0.5)
    mesh.lookAt(end)
    this.group.add(mesh)
    this.tracers.push({ mesh, life: 0.07, maxLife: 0.07 })
  }

  spawnImpact(point: [number, number, number], normal: [number, number, number], isBlood: boolean): void {
    const p = new THREE.Vector3(point[0], point[1], point[2])
    const n = new THREE.Vector3(normal[0], normal[1], normal[2])
    for (let i = 0; i < (isBlood ? 12 : 7); i++) {
      const m = new THREE.Mesh(this.sparkGeo, isBlood ? this.bloodMat : this.sparkMat)
      const s = isBlood ? 1.4 + Math.random() * 1.6 : 0.8 + Math.random()
      m.scale.setScalar(s)
      m.position.copy(p).addScaledVector(n, 0.03)
      const vel = n.clone().multiplyScalar(1.2 + Math.random() * 2).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.4, (Math.random() - 0.5) * 3))
      this.group.add(m)
      this.particles.push({ mesh: m, vel, life: isBlood ? 0.42 : 0.3 })
    }
    if (!isBlood) {
      const d = new THREE.Mesh(this.decalGeo, this.decalMat)
      d.position.copy(p).addScaledVector(n, 0.012)
      d.lookAt(p.clone().add(n))
      this.group.add(d)
      this.decals.push(d)
      if (this.decals.length > 90) {
        const old = this.decals.shift()!
        old.removeFromParent()
      }
    }
  }

  clear(): void {
    for (const t of this.tracers) t.mesh.removeFromParent()
    for (const p of this.particles) p.mesh.removeFromParent()
    for (const d of this.decals) d.removeFromParent()
    this.tracers = []
    this.particles = []
    this.decals = []
  }

  update(dt: number): void {
    this.tracers = this.tracers.filter((t) => {
      t.life -= dt
      if (t.life <= 0) {
        t.mesh.removeFromParent()
        ;(t.mesh.material as THREE.Material).dispose()
        t.mesh.geometry.dispose()
        return false
      }
      ;(t.mesh.material as THREE.MeshBasicMaterial).opacity = (t.life / t.maxLife) * 0.85
      return true
    })
    this.particles = this.particles.filter((p) => {
      p.life -= dt
      if (p.life <= 0) {
        p.mesh.removeFromParent()
        return false
      }
      p.vel.y -= 9.8 * dt
      p.mesh.position.addScaledVector(p.vel, dt)
      p.mesh.scale.multiplyScalar(0.97)
      return true
    })
  }
}
