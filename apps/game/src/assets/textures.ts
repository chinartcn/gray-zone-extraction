import * as THREE from 'three'

export interface PbrSet {
  albedo: string
  normal: string
  rough: string
}

const BASE = './assets/cc0/'

const SETS: Record<string, PbrSet> = {
  concreteWall: {
    albedo: 'concrete_wall_007_albedo_1k.jpg',
    normal: 'concrete_wall_007_normal_1k.jpg',
    rough: 'concrete_wall_007_roughness_1k.jpg',
  },
  concreteFloor: {
    albedo: 'concrete_floor_worn_001_albedo_1k.jpg',
    normal: 'concrete_floor_worn_001_normal_1k.jpg',
    rough: 'concrete_floor_worn_001_roughness_1k.jpg',
  },
  asphalt: {
    albedo: 'asphalt_02_albedo_1k.jpg',
    normal: 'asphalt_02_normal_1k.jpg',
    rough: 'asphalt_02_roughness_1k.jpg',
  },
  blueMetal: {
    albedo: 'blue_metal_plate_albedo_1k.jpg',
    normal: 'blue_metal_plate_normal_1k.jpg',
    rough: 'blue_metal_plate_roughness_1k.jpg',
  },
  wood: {
    albedo: 'wood_planks_grey_albedo_1k.jpg',
    normal: 'wood_planks_grey_normal_1k.jpg',
    rough: 'wood_planks_grey_roughness_1k.jpg',
  },
}

export interface MaterialSet {
  concrete: THREE.MeshStandardMaterial
  floor: THREE.MeshStandardMaterial
  metal: THREE.MeshStandardMaterial
  blueMetal: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  trim: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial
  redDoor: THREE.MeshStandardMaterial
  greenAccent: THREE.MeshStandardMaterial
  asphalt: THREE.MeshStandardMaterial
  dirtGround: THREE.MeshStandardMaterial
}

function loadTex(loader: THREE.TextureLoader, file: string, srgb: boolean, repeat = 1): THREE.Texture {
  const t = loader.load(BASE + file)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function buildMaterials(): MaterialSet {
  const loader = new THREE.TextureLoader()
  const makePbr = (key: keyof typeof SETS, color = 0xffffff, roughMul = 1) => {
    const s = SETS[key]!
    return new THREE.MeshStandardMaterial({
      map: loadTex(loader, s.albedo, true),
      normalMap: loadTex(loader, s.normal, false),
      roughnessMap: loadTex(loader, s.rough, false),
      color,
      roughness: roughMul,
      metalness: 0.02,
      normalScale: new THREE.Vector2(0.85, 0.85),
    })
  }

  const dirtTex = makeGroundCanvasTexture()
  dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping
  dirtTex.repeat.set(42, 42)
  dirtTex.colorSpace = THREE.SRGBColorSpace
  dirtTex.anisotropy = 8

  const concrete = makePbr('concreteWall', 0xd8d4c8)
  const floor = makePbr('concreteFloor', 0xbcbab2)
  return {
    concrete,
    floor,
    metal: makePbr('blueMetal', 0xb8c0c2, 0.75),
    blueMetal: makePbr('blueMetal', 0x9fb6c4, 0.8),
    wood: makePbr('wood', 0xd8ccb8),
    asphalt: makePbr('asphalt', 0x8e8f8c, 0.95),
    trim: makePbr('concreteWall', 0x8b9286),
    dark: new THREE.MeshStandardMaterial({ color: 0x3b3f3a, roughness: 0.85, metalness: 0.15 }),
    redDoor: new THREE.MeshStandardMaterial({ color: 0x8c2622, roughness: 0.5, metalness: 0.45 }),
    greenAccent: new THREE.MeshStandardMaterial({ color: 0x3d7a46, roughness: 0.55, metalness: 0.3, emissive: 0x0d2a12 }),
    dirtGround: new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.96, metalness: 0.0, normalMap: loadTex(loader, SETS.concreteFloor!.normal, false), normalScale: new THREE.Vector2(0.35, 0.35) }),
  }
}

/** 地面泥土/草地斑驳 Canvas 纹理（叠加 CC0 normal 细节） */
function makeGroundCanvasTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#4d4c39'
  ctx.fillRect(0, 0, 512, 512)
  let s = 1337
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512
    const y = rand() * 512
    const r = 6 + rand() * 34
    const palette = ['#465032', '#55603b', '#3f4930', '#59563f']
    ctx.fillStyle = palette[Math.floor(rand() * palette.length)]!
    ctx.globalAlpha = 0.07 + rand() * 0.12
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 9000; i++) {
    const x = rand() * 512
    const y = rand() * 512
    const r = 0.8 + rand() * 3.2
    const palette = ['#585740', '#3f4230', '#5d5a44', '#353528', '#6a634b']
    ctx.fillStyle = palette[Math.floor(rand() * palette.length)]!
    ctx.globalAlpha = 0.25 + rand() * 0.3
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  return new THREE.CanvasTexture(c)
}

/**
 * 为长方体几何按世界米数缩放 UV，使共享材质在不同尺寸墙/楼板上纹理密度一致。
 */
export function makeMetricBoxGeometry(size: [number, number, number], tileMeters = 4): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2])
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i))
    const ny = Math.abs(norm.getY(i))
    let u: number
    let v: number
    if (ny > 0.5) {
      u = pos.getX(i) / tileMeters
      v = pos.getZ(i) / tileMeters
    } else if (nx > 0.5) {
      u = pos.getZ(i) / tileMeters
      v = pos.getY(i) / tileMeters
    } else {
      u = pos.getX(i) / tileMeters
      v = pos.getY(i) / tileMeters
    }
    uv.setXY(i, u, v)
  }
  uv.needsUpdate = true
  return geo
}

/** 中文标牌 Canvas 纹理 */
export function makeSignTexture(text: string, widthM: number, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  const w = 1024
  const h = Math.max(128, Math.round((w * 1.0) / Math.max(3, widthM * 0.75)))
  c.width = w
  c.height = Math.min(320, h)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.strokeStyle = fg
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 8
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20)
  ctx.globalAlpha = 1
  ctx.fillStyle = fg
  ctx.font = `bold ${Math.round(c.height * 0.52)}px "PingFang SC", "Microsoft YaHei", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, c.width / 2, c.height / 2 + 2, c.width - 50)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
