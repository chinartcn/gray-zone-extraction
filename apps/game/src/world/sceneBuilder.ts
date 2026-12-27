import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import type { LootContainerInstance, RaidState } from '@gray-zone/raid'
import { getLootArchetype } from '@gray-zone/loot'
import { getMapMeta, type MapArtTheme } from '@gray-zone/maps'
import type { ModelLibrary } from '../assets/models'
import { buildMaterials, makeMetricBoxGeometry, makeSignTexture, type MaterialSet } from '../assets/textures'
import type { MapDefinition } from './mapLayout'

export interface WorldVisuals {
  root: THREE.Group
  materials: MaterialSet
  doorMeshes: Map<string, THREE.Group>
  switchLamps: Map<string, THREE.MeshStandardMaterial>
  extractionRings: Map<string, THREE.Mesh>
  extractionBeams: Map<string, THREE.Mesh>
  lootGroups: Map<string, THREE.Group>
  lootGlints: Map<string, THREE.Object3D>
  sun: THREE.DirectionalLight
  syncRaidVisuals: (state: RaidState, dt: number, timeSec: number) => void
  dispose: () => void
}

function makeGlowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,240,170,0.65)')
  g.addColorStop(1, 'rgba(255,220,100,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export function buildWorldScene(
  scene: THREE.Scene,
  map: MapDefinition,
  models: ModelLibrary,
  art: MapArtTheme = getMapMeta('old_port').art,
): WorldVisuals {
  const root = new THREE.Group()
  root.name = 'world-root'
  scene.add(root)
  const materials = buildMaterials()

  // ── 天空、雾与光照（统一由地图主题令牌驱动） ───────────────────────────
  const sky = new Sky()
  sky.scale.setScalar(4000)
  const u = sky.material.uniforms
  u['turbidity']!.value = art.skyTurbidity
  u['rayleigh']!.value = art.skyRayleigh
  u['mieCoefficient']!.value = 0.006
  u['mieDirectionalG']!.value = 0.78
  const sunDir = new THREE.Vector3().setFromSphericalCoords(
    1,
    (art.sunPolarDeg * Math.PI) / 180,
    (art.sunAzimuthDeg * Math.PI) / 180,
  )
  u['sunPosition']!.value.copy(sunDir)
  root.add(sky)

  scene.fog = new THREE.FogExp2(art.fogColorHex, art.fogDensity)
  scene.background = new THREE.Color(art.fogColorHex)

  const hemi = new THREE.HemisphereLight(art.hemiSkyHex, art.hemiGroundHex, art.hemiIntensity)
  root.add(hemi)

  const sun = new THREE.DirectionalLight(art.sunColorHex, art.sunIntensity)
  sun.position.set(45, 70, 30)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 5
  sun.shadow.camera.far = 220
  const sc = 58
  sun.shadow.camera.left = -sc
  sun.shadow.camera.right = sc
  sun.shadow.camera.top = sc
  sun.shadow.camera.bottom = -sc
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.03
  root.add(sun)
  root.add(sun.target)

  // ── 地面与道路 ──────────────────────────────────────────────────────
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), materials.dirtGround)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.004
  ground.receiveShadow = true
  root.add(ground)

  for (const r of map.roadRects) {
    const geo = new THREE.PlaneGeometry(r.w, r.d)
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (r.w / 7), uv.getY(i) * (r.d / 7))
    const road = new THREE.Mesh(geo, materials.asphalt)
    road.rotation.x = -Math.PI / 2
    road.position.set(r.cx, 0.008, r.cz)
    road.receiveShadow = true
    root.add(road)
  }

  // 围墙外远景：北部水面与远山楼群剪影，提升地平线层次
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 600),
    new THREE.MeshStandardMaterial({ color: 0x2d4a52, roughness: 0.25, metalness: 0.35 }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(0, -0.35, -396)
  root.add(water)
  const skylineMat = new THREE.MeshStandardMaterial({ color: 0x4f5a53, roughness: 0.95 })
  for (let i = 0; i < 34; i++) {
    const ang = (i / 34) * Math.PI * 2
    const rad = 240 + ((i * 37) % 120)
    const h = 18 + ((i * 23) % 45)
    const w = 24 + ((i * 13) % 30)
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), skylineMat)
    b.position.set(Math.cos(ang) * rad, h / 2 - 2, Math.sin(ang) * rad)
    root.add(b)
  }

  // ── 静态建筑体块 ────────────────────────────────────────────────────
  const matByKind = (kind: string): THREE.Material => {
    switch (kind) {
      case 'floor': return materials.floor
      case 'metal': return materials.metal
      case 'blueMetal': return materials.blueMetal
      case 'trim': return materials.trim
      case 'dark': return materials.dark
      case 'redDoor': return materials.redDoor
      case 'greenAccent': return materials.greenAccent
      default: return materials.concrete
    }
  }
  for (const b of map.staticBoxes) {
    const geo = makeMetricBoxGeometry(b.size, b.material === 'floor' ? 3.5 : 4)
    const mesh = new THREE.Mesh(geo, matByKind(b.material))
    mesh.position.set(b.position[0], b.position[1], b.position[2])
    if (b.quaternion) mesh.quaternion.set(b.quaternion[0], b.quaternion[1], b.quaternion[2], b.quaternion[3])
    mesh.castShadow = b.size[0] < 100 && b.size[2] < 100
    mesh.receiveShadow = true
    root.add(mesh)
  }

  // 散落的碎石点缀（InstancedMesh 提高环境细节）
  const rockGeo = new THREE.DodecahedronGeometry(0.12, 0)
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x57534a, roughness: 0.95 })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 380)
  const dummy = new THREE.Object3D()
  let rs = 991
  const rr = () => {
    rs = (rs * 1664525 + 1013904223) >>> 0
    return rs / 4294967296
  }
  for (let i = 0; i < 380; i++) {
    dummy.position.set((rr() - 0.5) * 180, 0.03, (rr() - 0.5) * 180)
    dummy.rotation.set(rr() * 3, rr() * 3, rr() * 3)
    const s = 0.45 + rr() * 1.1
    dummy.scale.set(s, s * 0.5, s)
    dummy.updateMatrix()
    rocks.setMatrixAt(i, dummy.matrix)
  }
  rocks.receiveShadow = true
  root.add(rocks)

  // 地面杂草苔斑直接绘制在地面纹理中，避免低多边形色块破坏写实感

  // ── Sculta 道具（集装箱、汽车残骸、水泥墩、沙袋、油桶） ───────────────
  for (const p of map.props) {
    const tintPattern = p.modelKey === 'world/container' ? /paint/i : p.modelKey === 'world/car_wreck' ? /carpaint/i : undefined
    const inst = models.instantiate(p.modelKey, p.tintHex !== undefined ? { tintHex: p.tintHex, ...(tintPattern ? { tintMaterialPattern: tintPattern } : {}) } : undefined)
    inst.position.set(p.position[0], p.position[1], p.position[2])
    inst.rotation.y = p.rotY
    root.add(inst)
  }

  // ── 中文标牌 ────────────────────────────────────────────────────────
  for (const s of map.signs) {
    const tex = makeSignTexture(s.text, s.width, s.bg, s.fg)
    const h = Math.max(0.55, s.width * 0.19)
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(s.width, h),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.1 }),
    )
    sign.position.set(s.position[0], s.position[1], s.position[2])
    sign.rotation.y = s.rotY
    root.add(sign)
  }

  // 室内灯罩 + 少量点光源（性能友好）
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffe8a8, emissiveIntensity: 1.6 })
  map.lampPositions.forEach((p, idx) => {
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.24), bulbMat)
    bulb.position.set(p[0], p[1], p[2])
    root.add(bulb)
    if (idx % 2 === 0) {
      const pl = new THREE.PointLight(0xffe4b0, 12, 16, 1.8)
      pl.position.set(p[0], p[1] - 0.2, p[2])
      root.add(pl)
    }
  })

  // ── 门禁门体（可动）与电闸拉杆 ──────────────────────────────────────
  const doorMeshes = new Map<string, THREE.Group>()
  for (const d of map.doors) {
    const g = new THREE.Group()
    g.position.set(d.position[0], d.position[1], d.position[2])
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 0.12), materials.redDoor)
    panel.castShadow = true
    panel.receiveShadow = true
    g.add(panel)
    // 门禁读卡器（绿色指示灯）
    const reader = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1e2520, emissive: 0x44ff66, emissiveIntensity: 0.9 }),
    )
    reader.position.set(1.02, 0.05, 0.09)
    g.add(reader)
    root.add(g)
    doorMeshes.set(d.id, g)
  }

  const switchLamps = new Map<string, THREE.MeshStandardMaterial>()
  for (const sw of map.switches) {
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xbb3322, emissive: 0xaa2211, emissiveIntensity: 1.2 })
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lampMat)
    lamp.position.set(sw.position[0] + 0.24, sw.position[1] + 0.4, sw.position[2] + 0.2)
    root.add(lamp)
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.7, roughness: 0.3 }))
    lever.position.set(sw.position[0], sw.position[1], sw.position[2] + 0.22)
    lever.rotation.x = -0.4
    lever.name = `lever-${sw.id}`
    root.add(lever)
    switchLamps.set(sw.id, lampMat)
  }

  // ── 撤离点光环与烟柱 ────────────────────────────────────────────────
  const extractionRings = new Map<string, THREE.Mesh>()
  const extractionBeams = new Map<string, THREE.Mesh>()
  for (const ex of map.extractions) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ex.radius - 0.35, ex.radius, 64),
      new THREE.MeshBasicMaterial({ color: ex.condition.type === 'always' ? 0x63d68b : 0xe06565, side: THREE.DoubleSide, transparent: true, opacity: 0.75, depthWrite: false }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.set(ex.position[0], ex.position[1] + 0.06, ex.position[2])
    root.add(ring)
    extractionRings.set(ex.id, ring)

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 1.1, 38, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    beam.position.set(ex.position[0], ex.position[1] + 19, ex.position[2])
    root.add(beam)
    extractionBeams.set(ex.id, beam)
  }

  // ── 战利品容器可视化（含搜刮微光提示） ──────────────────────────────
  const lootGroups = new Map<string, THREE.Group>()
  const lootGlints = new Map<string, THREE.Object3D>()
  const glowTex = makeGlowTexture()

  const ensureLootView = (c: LootContainerInstance): void => {
    if (lootGroups.has(c.sourceId)) return
    const arch = getLootArchetype(c.archetypeId)
    const g = new THREE.Group()
    const mk = c.corpseOfId ? 'loot/body_bag' : arch.modelKey
    if (models.has(mk)) {
      const m = models.instantiate(mk)
      if (c.corpseOfId) m.scale.set(1.55, 1, 1.6)
      g.add(m)
    } else {
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), materials.wood)
      fallback.position.y = 0.25
      g.add(fallback)
    }
    g.position.set(c.position[0], c.position[1] + 0.015, c.position[2])
    g.rotation.y = c.rotY

    const spriteMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffdf80, transparent: true, opacity: 0.85, depthWrite: false })
    const glint = new THREE.Sprite(spriteMat)
    glint.scale.set(0.28, 0.28, 0.28)
    glint.position.set(0, c.corpseOfId ? 0.5 : 0.95, 0)
    g.add(glint)
    lootGlints.set(c.sourceId, glint)

    root.add(g)
    lootGroups.set(c.sourceId, g)
  }

  const syncRaidVisuals = (state: RaidState, dt: number, timeSec: number): void => {
    for (const c of state.containers) ensureLootView(c)
    for (const c of state.containers) {
      const glint = lootGlints.get(c.sourceId)
      if (glint) {
        const hasItems = c.grid.items.length > 0
        glint.visible = hasItems
        const pulse = 0.2 + 0.08 * Math.sin(timeSec * 3.5 + c.position[0])
        glint.scale.set(pulse, pulse, pulse)
      }
    }

    for (const d of state.doors) {
      const mesh = doorMeshes.get(d.id)
      if (!mesh) continue
      // 解锁后向右侧平滑滑开
      const targetX = d.unlocked ? 1.55 : 0
      mesh.position.x += (d.position[0] + targetX - mesh.position.x) * Math.min(1, dt * 6)
    }

    for (const sw of state.switches) {
      const lampMat = switchLamps.get(sw.id)
      if (lampMat) {
        lampMat.color.setHex(sw.activated ? 0x44dd66 : 0xbb3322)
        lampMat.emissive.setHex(sw.activated ? 0x33ff66 : 0xaa2211)
      }
      const lever = root.getObjectByName(`lever-${sw.id}`)
      if (lever) lever.rotation.x = sw.activated ? 0.55 : -0.4
    }

    for (const z of state.extractions) {
      const ring = extractionRings.get(z.id)
      const beam = extractionBeams.get(z.id)
      const col = z.active ? 0x63d68b : 0xe06565
      if (ring) (ring.material as THREE.MeshBasicMaterial).color.setHex(col)
      if (beam) {
        ;(beam.material as THREE.MeshBasicMaterial).color.setHex(z.active ? 0x7dffb0 : 0xff5555)
        ;(beam.material as THREE.MeshBasicMaterial).opacity = z.active ? 0.12 + Math.sin(timeSec * 2) * 0.03 : 0.035
      }
    }

    // 阴影相机跟随玩家，保证近处阴影清晰
    const p = state.player.position
    sun.position.set(p[0] + 45, p[1] + 70, p[2] + 30)
    sun.target.position.set(p[0], p[1], p[2])
    sun.target.updateMatrixWorld()
  }

  return {
    root,
    materials,
    doorMeshes,
    switchLamps,
    extractionRings,
    extractionBeams,
    lootGroups,
    lootGlints,
    sun,
    syncRaidVisuals,
    dispose: () => {
      // root 内包含 sky、灯光与全部静态/道具节点；道具 geometry 与 ModelLibrary 模板共享，
      // 材质为全局单例，均不能在此销毁，否则下一局重新上传 GPU 甚至渲染异常。
      root.removeFromParent()
      scene.remove(sky)
    },
  }
}
