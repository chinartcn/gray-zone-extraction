import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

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

  constructor(private manifest: AssetsManifest) {}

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
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue
        m.envMapIntensity = 1.2
        const c = m.color
        const mx = Math.max(c.r, c.g, c.b)
        const name = m.name.toLowerCase()
        const isLens = /lens/.test(name)
        const isDarkKeep = /rubber|tire|bumper|glass|black/.test(name)
        const isPolymer = /poly|grip|stock|plastic/.test(name)
        const isSteel = /steel|rail|anodized|barrel|metal/.test(name)
        if (name.includes('doorplate')) {
          m.metalness = 0.6
          c.setRGB(0.085, 0.09, 0.095)
          m.roughness = 0.38
        } else if (name.includes('steelcase')) {
          m.metalness = 0.5
          c.setRGB(0.034, 0.037, 0.04)
          m.roughness = 0.5
        } else if (isLens) {
          // 瞄具镜片保持青绿透光，保证开镜时能透过镜片观察目标
          m.transparent = true
          m.opacity = 0.22
          m.depthWrite = false
          m.metalness = 0.2
          m.roughness = 0.12
          c.setRGB(0.2, 0.65, 0.56)
        } else if (isDarkKeep) {
          m.metalness = 0.1
          c.setRGB(0.022, 0.024, 0.026)
          m.roughness = 0.75
        } else if (isPolymer) {
          m.metalness = 0.04
          c.setRGB(0.032, 0.033, 0.031)
          m.roughness = 0.58
        } else if (isSteel && mx < 0.06) {
          m.metalness = 0.68
          c.setRGB(0.05, 0.052, 0.056)
          m.roughness = 0.44
        } else if (mx < 0.012) {
          m.metalness = Math.min(0.35, m.metalness)
          c.setRGB(0.05, 0.05, 0.048)
          m.roughness = 0.6
        } else if (mx < 0.035) {
          c.multiplyScalar(2.8)
          m.roughness = Math.max(0.45, Math.min(m.roughness, 0.62))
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
