import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { ModelLibrary } from './models'

/** 藏身处装备 3D 检视台 */
export class PreviewStage {
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 620 / 380, 0.01, 50)
  private holder = new THREE.Group()
  private currentKey = ''
  private envTex: THREE.Texture

  constructor(private models: ModelLibrary) {
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'preview-canvas'
    this.canvas.width = 620
    this.canvas.height = 380
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(620, 380, false)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.25
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.scene.environment = this.envTex
    this.scene.environmentIntensity = 0.4
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x444036, 1.4))
    const dl = new THREE.DirectionalLight(0xfff1d6, 1.9)
    dl.position.set(2, 4, 3)
    this.scene.add(dl)
    this.scene.add(this.holder)
  }

  show(modelKey: string, label: string): void {
    const labelEl = document.querySelector('#preview-label')
    if (labelEl) labelEl.textContent = `${label} · 3D 检视`
    if (modelKey === this.currentKey && this.holder.children.length > 0) return
    this.currentKey = modelKey
    this.holder.clear()
    this.holder.rotation.y = 0.95
    if (!this.models.has(modelKey)) return
    const m = this.models.instantiate(modelKey)
    const bb = new THREE.Box3().setFromObject(m)
    const size = bb.getSize(new THREE.Vector3())
    const center = bb.getCenter(new THREE.Vector3())
    m.position.sub(center)
    const holder = new THREE.Group()
    holder.add(m)
    this.holder.add(holder)
    holder.updateMatrixWorld(true)

    const halfFovV = (this.camera.fov * Math.PI) / 360
    const halfFovH = Math.atan(Math.tan(halfFovV) * (620 / 380))
    const projW = size.x * Math.cos(this.holder.rotation.y) + size.z * Math.sin(this.holder.rotation.y)
    const projH = size.y * 1.15 + size.z * 0.22
    const dist = Math.max((projH * 0.5) / Math.tan(halfFovV), (projW * 0.5) / Math.tan(halfFovH)) * 1.18
    this.camera.position.set(0, dist * 0.28, dist)
    this.camera.lookAt(0, 0, 0)
  }

  private spinTime = 0
  render(dt: number): void {
    this.spinTime += dt
    this.holder.rotation.y = 1.12 + Math.sin(this.spinTime * 0.55) * 0.42
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.renderer.dispose()
  }
}
