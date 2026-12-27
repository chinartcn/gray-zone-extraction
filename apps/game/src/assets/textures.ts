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
  yellowCrane: THREE.MeshStandardMaterial
  rustSteel: THREE.MeshStandardMaterial
  shipHull: THREE.MeshStandardMaterial
  shipWhite: THREE.MeshStandardMaterial
  hullRed: THREE.MeshStandardMaterial
}

/** 已解码完成的 PBR 纹理缓存（按文件名复用，跨战局共享，不重复网络下载） */
const textureCache = new Map<string, THREE.Texture>()
let sharedMaterials: MaterialSet | null = null

function configureTex(t: THREE.Texture, srgb: boolean, repeat = 1): THREE.Texture {
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return t
}

function loadTex(loader: THREE.TextureLoader, file: string, srgb: boolean, repeat = 1): THREE.Texture {
  const hit = textureCache.get(file)
  if (hit) return hit
  const t = loader.load(BASE + file)
  configureTex(t, srgb, repeat)
  textureCache.set(file, t)
  return t
}

/** 全部需要预加载的 PBR 贴图相对 URL（含 './' 前缀，供 SW 预热缓存使用） */
export function allPbrTextureUrls(): string[] {
  const out: string[] = []
  for (const s of Object.values(SETS)) {
    out.push(`${BASE}${s.albedo}`, `${BASE}${s.normal}`, `${BASE}${s.rough}`)
  }
  return [...new Set(out)]
}

/**
 * Boot 阶段预加载并 GPU 上传全部地面/墙体 PBR 贴图，保证进战局时贴图 100% 就绪，
 * 避免贴图未加载完成时出现黑块/环境金属反光。
 */
export async function preloadPbrTextures(
  renderer: THREE.WebGLRenderer,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const files = [...new Set(Object.values(SETS).flatMap((s) => [s.albedo, s.normal, s.rough]))]
  const loader = new THREE.TextureLoader()
  let done = 0
  await Promise.all(files.map(async (file) => {
    try {
      const t = await loader.loadAsync(BASE + file)
      const isAlbedo = file.includes('_albedo_')
      configureTex(t, isAlbedo)
      textureCache.set(file, t)
      renderer.initTexture(t)
    } catch (err) {
      console.warn('PBR 贴图预加载失败:', file, err)
    }
    done++
    onProgress?.(done, files.length)
  }))
}

export function buildMaterials(): MaterialSet {
  if (sharedMaterials) return sharedMaterials
  const loader = new THREE.TextureLoader()
  const makePbr = (key: keyof typeof SETS, color = 0xffffff, roughMul = 1, metalness = 0, envInt = 0.32) => {
    const s = SETS[key]!
    return new THREE.MeshStandardMaterial({
      map: loadTex(loader, s.albedo, true),
      normalMap: loadTex(loader, s.normal, false),
      roughnessMap: loadTex(loader, s.rough, false),
      color,
      roughness: roughMul,
      metalness,
      envMapIntensity: envInt,
      normalScale: new THREE.Vector2(0.85, 0.85),
    })
  }

  const dirtTex = makeGroundCanvasTexture()
  dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping
  dirtTex.repeat.set(42, 42)
  dirtTex.colorSpace = THREE.SRGBColorSpace
  dirtTex.anisotropy = 8

  const concrete = makePbr('concreteWall', 0xd8d4c8, 1.0, 0.0, 0.3)
  const floor = makePbr('concreteFloor', 0xbcbab2, 1.0, 0.0, 0.3)
  const dirtGround = new THREE.MeshStandardMaterial({
    map: dirtTex, roughness: 0.98, metalness: 0.0, envMapIntensity: 0.25,
    normalMap: loadTex(loader, SETS.concreteFloor!.normal, false), normalScale: new THREE.Vector2(0.35, 0.35),
  })
  sharedMaterials = {
    concrete,
    floor,
    metal: makePbr('blueMetal', 0xb8c0c2, 0.88, 0.28, 0.55),
    blueMetal: makePbr('blueMetal', 0x9fb6c4, 0.88, 0.28, 0.55),
    wood: makePbr('wood', 0xd8ccb8, 0.95, 0.0, 0.3),
    asphalt: makePbr('asphalt', 0x8e8f8c, 1.0, 0.0, 0.25),
    trim: makePbr('concreteWall', 0x8b9286, 1.0, 0.0, 0.3),
    dark: new THREE.MeshStandardMaterial({ color: 0x3b3f3a, roughness: 0.9, metalness: 0.08, envMapIntensity: 0.35 }),
    redDoor: new THREE.MeshStandardMaterial({ color: 0x8c2622, roughness: 0.68, metalness: 0.15, envMapIntensity: 0.4 }),
    greenAccent: new THREE.MeshStandardMaterial({ color: 0x3d7a46, roughness: 0.65, metalness: 0.1, emissive: 0x0d2a12, envMapIntensity: 0.35 }),
    yellowCrane: new THREE.MeshStandardMaterial({ color: 0xd9a52c, roughness: 0.55, metalness: 0.38, envMapIntensity: 0.6 }),
    rustSteel: new THREE.MeshStandardMaterial({ color: 0x8a4b30, roughness: 0.78, metalness: 0.35, envMapIntensity: 0.4 }),
    shipHull: new THREE.MeshStandardMaterial({ color: 0x263a4a, roughness: 0.62, metalness: 0.42, envMapIntensity: 0.5 }),
    shipWhite: new THREE.MeshStandardMaterial({ color: 0xd9ded8, roughness: 0.7, metalness: 0.12, envMapIntensity: 0.4 }),
    hullRed: new THREE.MeshStandardMaterial({ color: 0x842d24, roughness: 0.75, metalness: 0.25, envMapIntensity: 0.35 }),
    dirtGround,
  }
  return sharedMaterials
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
