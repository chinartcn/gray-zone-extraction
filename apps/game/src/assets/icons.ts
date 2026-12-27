import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { getItemDef } from '@gray-zone/items'
import type { ModelLibrary } from './models'

/**
 * 用一台独立的离屏 WebGLRenderer 把每个 modelKey 渲染成 PNG 图标（缓存 dataURL）。
 * 完成后立即销毁渲染器，避免占用浏览器 WebGL 上下文配额。
 */
export async function generateModelIcons(models: ModelLibrary, modelKeys: Iterable<string>, onProgress?: (n: number, total: number) => void): Promise<Map<string, string>> {
  const keys = [...new Set(modelKeys)].filter((k) => models.has(k))
  const result = new Map<string, string>()
  const W = 220
  const H = 130
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(W, H, false)
  renderer.setPixelRatio(1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  pmrem.dispose()
  scene.environment = envTex
  scene.environmentIntensity = 0.3
  const hemi = new THREE.HemisphereLight(0xf4f7ff, 0x4a4538, 1.15)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xfff3d8, 1.7)
  key.position.set(3, 5, 4)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x9dc0ff, 0.85)
  rim.position.set(-4, 2, -3)
  scene.add(rim)

  const camera = new THREE.PerspectiveCamera(28, W / H, 0.01, 50)
  const holder = new THREE.Group()
  scene.add(holder)

  let done = 0
  for (const k of keys) {
    holder.clear()
    const inst = models.instantiate(k)
    const box = new THREE.Box3().setFromObject(inst)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    // 侧前方 3/4 视角：枪身沿画面水平展开，占据图标宽度
    inst.position.sub(center)
    const wrapper = new THREE.Group()
    wrapper.add(inst)
    const isLong = size.z > 0.35
    wrapper.rotation.y = isLong ? -1.18 : -0.65
    wrapper.rotation.x = isLong ? 0.24 : 0.32
    scene.add(wrapper)
    wrapper.updateMatrixWorld(true)

    // 用相机局部空间精确求宽高投影，按横纵双 FOV 紧凑拟合
    const rbox = new THREE.Box3().setFromObject(wrapper)
    const rc = rbox.getCenter(new THREE.Vector3())
    wrapper.position.sub(rc)
    wrapper.updateMatrixWorld(true)
    const b2 = new THREE.Box3().setFromObject(wrapper)
    const projW = b2.max.x - b2.min.x
    const projH = b2.max.y - b2.min.y

    const halfFovV = (camera.fov * Math.PI) / 360
    const halfFovH = Math.atan(Math.tan(halfFovV) * (W / H))
    const distV = (projH * 0.5) / Math.tan(halfFovV)
    const distH = (projW * 0.5) / Math.tan(halfFovH)
    const dist = Math.max(distV, distH) * 1.18
    camera.position.set(0, 0, dist)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()

    renderer.render(scene, camera)
    try {
      result.set(k, renderer.domElement.toDataURL('image/png'))
    } catch {
      // ignore single failure
    }
    scene.remove(wrapper)
    done++
    onProgress?.(done, keys.length)
  }

  envTex.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
  return result
}

const fallbackCache = new Map<string, string>()

/** 兜底内联 SVG 图标（某 modelKey 缺 GLB 时使用） */
export function fallbackIconSvg(itemId: string): string {
  if (fallbackCache.has(itemId)) return fallbackCache.get(itemId)!
  let svg = ''
  try {
    const def = getItemDef(itemId)
    const colors: Record<string, string> = {
      weapon: '#7f99ad',
      ammo: '#d1a647',
      armor: '#6f8c58',
      helmet: '#82967a',
      backpack: '#9b7b4d',
      meds: '#d65c5c',
      valuable: '#e6c560',
      key: '#e04c4c',
    }
    const c = colors[def.category] ?? '#9aa'
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 40"><rect x="8" y="12" width="48" height="16" rx="3" fill="${c}" opacity="0.85"/><rect x="18" y="8" width="14" height="24" rx="2" fill="${c}"/></svg>`
  } catch {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 40"><rect x="10" y="8" width="44" height="24" fill="#888"/></svg>`
  }
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  fallbackCache.set(itemId, url)
  return url
}
