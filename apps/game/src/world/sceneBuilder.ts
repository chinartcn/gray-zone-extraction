import * as THREE from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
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
  syncRaidVisuals: (state: RaidState, dt: number, timeSec: number, camera?: THREE.Camera) => void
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

/** 静态建筑合并几何体跨局缓存：同一张图只 merge 一次，后续开局零重算、GPU 缓冲复用 */
const mergedStaticCache = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; castShadow: boolean }[]>()

interface CullItem {
  obj: THREE.Object3D
  sphere: THREE.Sphere
  maxDistSq: number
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
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.near = 5
  sun.shadow.camera.far = 220
  const sc = 38
  sun.shadow.camera.left = -sc
  sun.shadow.camera.right = sc
  sun.shadow.camera.top = sc
  sun.shadow.camera.bottom = -sc
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.03
  root.add(sun)
  root.add(sun.target)

  // ── 地面（仅在码头岸线 z = quayEdgeZ 以南；以北全部留给海面） ─────────────
  const quayZ = map.quayEdgeZ
  const groundDepth = 800 - quayZ
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, groundDepth), materials.dirtGround)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.02, quayZ + groundDepth / 2)
  ground.receiveShadow = true
  root.add(ground)

  // 道路已在上游做矩形差集裁切（两两不重叠），同材质合并为 1 个 draw call，杜绝交叉口共面闪烁
  const roadGeos: THREE.BufferGeometry[] = []
  for (const r of map.roadRects) {
    const geo = new THREE.PlaneGeometry(r.w, r.d)
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (r.w / 7), uv.getY(i) * (r.d / 7))
    geo.rotateX(-Math.PI / 2)
    geo.translate(r.cx, 0.01, r.cz)
    roadGeos.push(geo)
  }
  if (roadGeos.length > 0) {
    const mergedRoads = mergeGeometries(roadGeos, false)
    roadGeos.forEach((g) => g.dispose())
    if (mergedRoads) {
      const rm = new THREE.Mesh(mergedRoads, materials.asphalt)
      rm.receiveShadow = true
      root.add(rm)
    }
  }
  // 道路中心虚线（跳过交叉口，抬高到 y=0.024，与路面相隔 1.4cm 不共面）
  if (map.roadMarkings.length > 0) {
    const markGeos = map.roadMarkings.map((m) => {
      const g = new THREE.PlaneGeometry(m.w, m.d)
      g.rotateX(-Math.PI / 2)
      g.translate(m.cx, 0.024, m.cz)
      return g
    })
    const mergedMarks = mergeGeometries(markGeos, false)
    markGeos.forEach((g) => g.dispose())
    if (mergedMarks) {
      const markMat = new THREE.MeshStandardMaterial({ color: 0xd6cca4, roughness: 0.85, metalness: 0.0 })
      const mm = new THREE.Mesh(mergedMarks, markMat)
      mm.receiveShadow = true
      root.add(mm)
    }
  }

  // 北部大海：水面从海平线延伸到码头岸壁脚下（水位 y=-2.4，低于所有陆地地面）
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(2600, 2200),
    new THREE.MeshStandardMaterial({ color: 0x2a525e, roughness: 0.2, metalness: 0.42, envMapIntensity: 0.8 }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(0, -2.4, quayZ - 1100 + 1.5)
  root.add(water)

  // 远景：海对岸/防波堤集装箱吊机剪影（北偏远处）与陆侧远城轮廓（避开北侧海面）
  const skylineMat = new THREE.MeshStandardMaterial({ color: 0x4f5a53, roughness: 0.95 })
  const skylineGeos: THREE.BufferGeometry[] = []
  // 海对岸远景防波堤与港口吊机剪影
  for (let i = 0; i < 22; i++) {
    const bx = -900 + i * 85
    const h = 36 + ((i * 19) % 40)
    const g = new THREE.BoxGeometry(8, h, 8)
    g.translate(bx, h / 2 - 2.4, -980)
    skylineGeos.push(g)
    const boom = new THREE.BoxGeometry(6, 5, 90)
    boom.translate(bx, h - 2, -950)
    skylineGeos.push(boom)
    const leg = new THREE.BoxGeometry(4, h, 4)
    leg.translate(bx - 18, h / 2 - 2.4, -965)
    skylineGeos.push(leg)
  }
  const breakwater = new THREE.BoxGeometry(2200, 5, 22)
  breakwater.translate(0, -1.2, -990)
  skylineGeos.push(breakwater)
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2
    if (Math.sin(ang) < -0.35) continue // 北侧留给海湾与对岸港口剪影，不在海里放城市楼块
    const rad = 640 + ((i * 37) % 240)
    const h = 24 + ((i * 23) % 52)
    const w = 30 + ((i * 13) % 40)
    const g = new THREE.BoxGeometry(w, h, w)
    g.translate(Math.cos(ang) * rad, h / 2 - 2, Math.sin(ang) * rad)
    skylineGeos.push(g)
  }
  const mergedSkyline = mergeGeometries(skylineGeos, false)
  skylineGeos.forEach((g) => g.dispose())
  if (mergedSkyline) root.add(new THREE.Mesh(mergedSkyline, skylineMat))

  // ── 静态建筑体块 ────────────────────────────────────────────────────
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x1d3b3a,
    roughness: 0.32,
    metalness: 0.12,
    emissive: 0x46b8a6,
    emissiveIntensity: 0.62,
  })
  const matByKind = (kind: string): THREE.Material => {
    switch (kind) {
      case 'wood': return materials.wood
      case 'screen': return screenMat
      case 'floor': return materials.floor
      case 'metal': return materials.metal
      case 'blueMetal': return materials.blueMetal
      case 'trim': return materials.trim
      case 'dark': return materials.dark
      case 'redDoor': return materials.redDoor
      case 'greenAccent': return materials.greenAccent
      case 'yellowCrane': return materials.yellowCrane
      case 'rustSteel': return materials.rustSteel
      case 'shipHull': return materials.shipHull
      case 'shipWhite': return materials.shipWhite
      case 'hullRed': return materials.hullRed
      default: return materials.concrete
    }
  }
  const staticCacheKey = `static:${map.staticBoxes.length}:${map.staticBoxes[0]?.size[2] ?? 0}:${map.staticBoxes[map.staticBoxes.length - 1]?.position[0] ?? 0}`
  let staticMerged = mergedStaticCache.get(staticCacheKey)
  if (!staticMerged) {
    const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; castShadow: boolean }>()
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const pos = new THREE.Vector3()
    const scl = new THREE.Vector3(1, 1, 1)
    for (const b of map.staticBoxes) {
      if (b.material === 'invisible') continue // 空气墙只参与物理碰撞，不渲染网格
      const mat = matByKind(b.material)
      const geo = makeMetricBoxGeometry(b.size, b.material === 'floor' ? 3.5 : 4)
      pos.set(b.position[0], b.position[1], b.position[2])
      if (b.quaternion) q.set(b.quaternion[0], b.quaternion[1], b.quaternion[2], b.quaternion[3])
      else q.identity()
      m4.compose(pos, q, scl)
      geo.applyMatrix4(m4)
      let bucket = buckets.get(mat)
      if (!bucket) { bucket = { geos: [], castShadow: false }; buckets.set(mat, bucket) }
      bucket.geos.push(geo)
      if (b.size[0] < 100 && b.size[2] < 100) bucket.castShadow = true
    }
    staticMerged = []
    for (const [mat, bucket] of buckets) {
      const merged = mergeGeometries(bucket.geos, false)
      bucket.geos.forEach((g) => g.dispose())
      if (merged) {
        merged.computeBoundingSphere()
        merged.userData.shared = true
        staticMerged.push({ geometry: merged, material: mat, castShadow: bucket.castShadow })
      }
    }
    mergedStaticCache.set(staticCacheKey, staticMerged)
  }
  for (const item of staticMerged) {
    const mesh = new THREE.Mesh(item.geometry, item.material)
    mesh.castShadow = item.castShadow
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

  // ── 视锥 + 距离剔除列表（每 0.12s 批量更新，不可见对象整组跳过 draw call 与阴影投射） ──
  const cullItems: CullItem[] = []
  const registerCull = (obj: THREE.Object3D, center: [number, number, number], radius: number, maxDist: number): void => {
    cullItems.push({ obj, sphere: new THREE.Sphere(new THREE.Vector3(center[0], center[1], center[2]), radius), maxDistSq: maxDist * maxDist })
  }

  // ── Sculta 道具（集装箱、汽车残骸、水泥墩、沙袋、油桶） ───────────────
  for (const p of map.props) {
    const tintPattern = p.modelKey === 'world/container' ? /paint/i : p.modelKey === 'world/car_wreck' ? /carpaint/i : undefined
    const inst = models.instantiate(p.modelKey, p.tintHex !== undefined ? { tintHex: p.tintHex, ...(tintPattern ? { tintMaterialPattern: tintPattern } : {}) } : undefined)
    inst.position.set(p.position[0], p.position[1], p.position[2])
    inst.rotation.y = p.rotY
    root.add(inst)
    const bb = new THREE.Box3().setFromObject(inst)
    const center = bb.getCenter(new THREE.Vector3())
    const radius = Math.max(1, bb.getBoundingSphere(new THREE.Sphere()).radius)
    registerCull(inst, [center.x, center.y, center.z], radius, 145)
  }

  // ── 中文标牌 ────────────────────────────────────────────────────────
  for (const s of map.signs) {
    const tex = makeSignTexture(s.text, s.width, s.bg, s.fg)
    const h = Math.max(0.55, s.width * 0.19)
    const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.1 })
    signMat.userData.own = true
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(s.width, h),
      signMat,
    )
    sign.position.set(s.position[0], s.position[1], s.position[2])
    sign.rotation.y = s.rotY
    root.add(sign)
    registerCull(sign, s.position, Math.max(1.2, s.width * 0.6), 85)
  }

  // 灯罩合并为 1 个 draw call（不受点光源池可见性影响）
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffe8a8, emissiveIntensity: 1.6 })
  const bulbGeos: THREE.BufferGeometry[] = []
  for (const p of map.lampPositions) {
    const bg = new THREE.BoxGeometry(0.5, 0.08, 0.24)
    bg.translate(p[0], p[1], p[2])
    bulbGeos.push(bg)
  }
  const mergedBulbs = bulbGeos.length ? mergeGeometries(bulbGeos, false) : null
  bulbGeos.forEach((g) => g.dispose())
  if (mergedBulbs) root.add(new THREE.Mesh(mergedBulbs, bulbMat))

  // 固定 4 盏点光源池（数量永远不变 → NUM_POINT_LIGHTS 恒定，绝不触发全场景 shader 重编译）
  // 只移动位置照亮离玩家最近的 4 盏灯，无灯可分配时 intensity = 0
  const LIGHT_POOL_SIZE = 4
  const pointLightPool: THREE.PointLight[] = []
  for (let i = 0; i < LIGHT_POOL_SIZE; i++) {
    const pl = new THREE.PointLight(0xffe4b0, 0, 16, 1.8)
    root.add(pl)
    pointLightPool.push(pl)
  }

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
    registerCull(g, d.position, 4.5, 120)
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
    registerCull(lamp, sw.position, 1.5, 60)
    registerCull(lever, sw.position, 1.5, 60)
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
    glint.position.set(0, c.corpseOfId ? 0.5 : Math.min(0.95, arch.sizeMeters[1] + 0.12), 0)
    g.add(glint)
    lootGlints.set(c.sourceId, glint)

    root.add(g)
    lootGroups.set(c.sourceId, g)
    registerCull(g, c.position, 2.2, 115)
  }

  const frustum = new THREE.Frustum()
  const projScreenMatrix = new THREE.Matrix4()
  let cullTimer = 0
  let lightTimer = 0
  const nearestLamps: { p: [number, number, number]; d: number }[] = []

  const updatePointLights = (px: number, pz: number): void => {
    nearestLamps.length = 0
    for (const lp of map.lampPositions) {
      const d = (lp[0] - px) * (lp[0] - px) + (lp[2] - pz) * (lp[2] - pz)
      if (d > 32 * 32) continue
      nearestLamps.push({ p: lp, d })
    }
    nearestLamps.sort((a, b) => a.d - b.d)
    for (let i = 0; i < pointLightPool.length; i++) {
      const pl = pointLightPool[i]!
      const entry = nearestLamps[i]
      if (entry) {
        pl.position.set(entry.p[0], entry.p[1] - 0.2, entry.p[2])
        pl.intensity = 12
      } else {
        pl.intensity = 0
      }
    }
  }

  const syncRaidVisuals = (state: RaidState, dt: number, timeSec: number, camera?: THREE.Camera): void => {
    const px = state.player.position[0]
    const pz = state.player.position[2]
    for (const c of state.containers) ensureLootView(c)
    for (const c of state.containers) {
      const glint = lootGlints.get(c.sourceId)
      if (glint) {
        const dx = c.position[0] - px
        const dz = c.position[2] - pz
        const hasItems = c.grid.items.length > 0 && (dx * dx + dz * dz) < 50 * 50
        glint.visible = hasItems
        if (hasItems) {
          const pulse = 0.2 + 0.08 * Math.sin(timeSec * 3.5 + c.position[0])
          glint.scale.set(pulse, pulse, pulse)
        }
      }
    }

    // 室内点光源池位置更新（每 0.25s）
    lightTimer -= dt
    if (lightTimer <= 0) {
      lightTimer = 0.25
      updatePointLights(px, pz)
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

    // 视锥 + 距离双重剔除（每 0.12s 批量刷新，避开相机切门/转身瞬间未刷新）
    if (camera) {
      cullTimer -= dt
      if (cullTimer <= 0) {
        cullTimer = 0.12
        camera.updateMatrixWorld()
        projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        frustum.setFromProjectionMatrix(projScreenMatrix)
        const cx = camera.position.x
        const cy = camera.position.y
        const cz = camera.position.z
        for (const it of cullItems) {
          const s = it.sphere
          const dx = s.center.x - cx
          const dy = s.center.y - cy
          const dz = s.center.z - cz
          const nearEnough = (dx * dx + dy * dy + dz * dz) <= it.maxDistSq + s.radius * s.radius
          it.obj.visible = nearEnough && frustum.intersectsSphere(s)
        }
      }
    }

    // 阴影相机跟随玩家（按 texel 步长吸附防止阴影边缘闪烁）
    const p = state.player.position
    const texelSnap = (2 * sc) / 1024 * 2
    const sx = Math.round(p[0] / texelSnap) * texelSnap
    const sz = Math.round(p[2] / texelSnap) * texelSnap
    sun.position.set(sx + 45, p[1] + 70, sz + 30)
    sun.target.position.set(sx, p[1], sz)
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
      // 只回收非共享的 geometry（道具模型几何体与静态合批缓存带 userData.shared=true，跨局保留）
      // 全局共享材质不销毁；标牌独立材质与其 CanvasTexture 单独销毁，杜绝多局显存累积。
      root.removeFromParent()
      scene.remove(sky)
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        if (o.geometry && !o.geometry.userData['shared']) o.geometry.dispose()
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) {
          if (m && m.userData['own']) {
            if (m instanceof THREE.MeshStandardMaterial) m.map?.dispose()
            m.dispose()
          }
        }
      })
    },
  }
}
