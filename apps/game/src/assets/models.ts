import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { getMapMeta, type MapArtTheme } from '@gray-zone/maps'

export interface ModelManifestEntry {
  url: string
  bbox: { min: [number, number, number]; max: [number, number, number] }
  triangles: number
  vertices: number
  sizeBytes: number
  colliderHullCount: number
}

export interface AssetsManifest {
  version: number
  models: Record<string, ModelManifestEntry>
}

const URL_PREFIX = './'

/**
 * 视觉模型库：直接加载 Sculta 导出的 Y-up GLB。
 * 硬约束：Z-up -> Y-up 已在 Sculta GLB 导出时完成一次，此处绝不叠加 -90° X 旋转。
 */
export class ModelLibrary {
  private templates = new Map<string, THREE.Group>()
  private bboxMap = new Map<string, { min: [number, number, number]; max: [number, number, number] }>()

  constructor(private manifest: AssetsManifest, private theme: MapArtTheme = getMapMeta('old_port').art) {}

  async loadAll(onProgress?: (done: number, total: number) => void): Promise<void> {
    const loader = new GLTFLoader()
    const keys = Object.keys(this.manifest.models)
    let done = 0
    const concurrency = 8
    let cursor = 0
    const workers = Array.from({ length: concurrency }, async () => {
      while (cursor < keys.length) {
        const key = keys[cursor++]!
        const entry = this.manifest.models[key]!
        const gltf = await loader.loadAsync(URL_PREFIX + entry.url.replace(/^\.\//, ''))
        const root = gltf.scene
        this.prepareMaterials(root)
        root.updateMatrixWorld(true)
        this.templates.set(key, root)
        this.bboxMap.set(key, entry.bbox)
        done++
        onProgress?.(done, keys.length)
      }
    })
    await Promise.all(workers)
  }

  private prepareMaterials(root: THREE.Object3D): void {
    // 材质分类正则与线性色全部取自 @gray-zone/maps 主题令牌（禁止硬编码材质色）
    const m = this.theme.materialMatchers
    const rx = {
      doorplate: new RegExp(m.doorplate, 'i'),
      steelcase: new RegExp(m.steelcase, 'i'),
      lens: new RegExp(m.lens, 'i'),
      darkKeep: new RegExp(m.darkKeep, 'i'),
      polymer: new RegExp(m.polymer, 'i'),
      steel: new RegExp(m.steel, 'i'),
    }
    const setRgb = (c: THREE.Color, rgb: readonly [number, number, number]) => c.setRGB(rgb[0], rgb[1], rgb[2])
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.geometry.userData.shared = true
      obj.castShadow = true
      obj.receiveShadow = true
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue
        mat.envMapIntensity = this.theme.materialEnvIntensity
        const c = mat.color
        const mx = Math.max(c.r, c.g, c.b)
        const name = mat.name
        if (rx.doorplate.test(name)) {
          mat.metalness = 0.6
          setRgb(c, this.theme.materialDoorplateLinear)
          mat.roughness = 0.38
        } else if (rx.steelcase.test(name)) {
          mat.metalness = 0.5
          c.setRGB(this.theme.materialDoorplateLinear[0] * 0.4, this.theme.materialDoorplateLinear[1] * 0.41, this.theme.materialDoorplateLinear[2] * 0.42)
          mat.roughness = 0.5
        } else if (rx.lens.test(name)) {
          // 瞄具镜片保持青绿透光，保证开镜时能透过镜片观察目标
          mat.transparent = true
          mat.opacity = 0.22
          mat.depthWrite = false
          mat.metalness = 0.2
          mat.roughness = 0.12
          setRgb(c, this.theme.materialLensLinear)
        } else if (rx.darkKeep.test(name)) {
          mat.metalness = 0.1
          setRgb(c, this.theme.materialDarkLinear)
          mat.roughness = 0.75
        } else if (rx.polymer.test(name)) {
          mat.metalness = 0.04
          setRgb(c, this.theme.materialPolymerLinear)
          mat.roughness = 0.58
        } else if (rx.steel.test(name) && mx < 0.06) {
          mat.metalness = 0.68
          setRgb(c, this.theme.materialSteelLinear)
          mat.roughness = 0.44
        } else if (mx < 0.012) {
          mat.metalness = Math.min(0.35, mat.metalness)
          setRgb(c, this.theme.materialSteelLinear)
          mat.roughness = 0.6
        } else if (mx < 0.035) {
          c.multiplyScalar(2.8)
          mat.roughness = Math.max(0.45, Math.min(mat.roughness, 0.62))
        } else if (mx < 0.1) {
          c.multiplyScalar(2.4)
        }
      }
    })
  }

  has(modelKey: string): boolean {
    return this.templates.has(modelKey)
  }

  getTemplate(modelKey: string): THREE.Group {
    const t = this.templates.get(modelKey)
    if (!t) throw new Error(`模型未加载: ${modelKey}`)
    return t
  }

  getBbox(modelKey: string): { min: [number, number, number]; max: [number, number, number] } | undefined {
    return this.bboxMap.get(modelKey)
  }

  /** 克隆模型实例；可选按材质名/整体染色（例如集装箱、车漆、背心） */
  instantiate(modelKey: string, opts?: { tintHex?: number; tintMaterialPattern?: RegExp; brighten?: number }): THREE.Group {
    const src = this.getTemplate(modelKey)
    const clone = src.clone(true)
    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      const nextMats = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m
        const isTarget = opts?.tintMaterialPattern ? opts.tintMaterialPattern.test(m.name) : true
        const needsClone = (opts?.tintHex !== undefined && isTarget) || opts?.brighten !== undefined
        if (!needsClone) return m
        const cm = m.clone()
        if (opts?.tintHex !== undefined && isTarget) {
          cm.color.setHex(opts.tintHex)
        }
        if (opts?.brighten) cm.color.multiplyScalar(opts.brighten)
        return cm
      })
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0]!
    })
    return clone
  }

  allModelKeys(): string[] {
    return [...this.templates.keys()]
  }
}

export async function fetchManifest(): Promise<AssetsManifest> {
  const res = await fetch('./assets/generated/assets-manifest.json')
  if (!res.ok) throw new Error(`无法加载资产清单: HTTP ${res.status}`)
  return (await res.json()) as AssetsManifest
}

export async function fetchColliderHulls(): Promise<Record<string, { hulls: number[][] }>> {
  const res = await fetch('./assets/generated/data/colliders.json')
  if (!res.ok) throw new Error(`无法加载碰撞凸包 JSON: HTTP ${res.status}`)
  return (await res.json()) as Record<string, { hulls: number[][] }>
}
