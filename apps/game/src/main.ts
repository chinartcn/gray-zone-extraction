import './styles.css'
import './ui/grid/grid.css'
import './ui/meta/meta.css'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { dist3, norm3, sub3, type Vec3 } from '@gray-zone/contracts'
import { effectiveSpreadRad, hasBleeding, movementSpeedFactor, totalHpRatio } from '@gray-zone/combat'
import { getItemDef, ITEM_CATALOG } from '@gray-zone/items'
import { countInLoadout, loadoutWeight } from '@gray-zone/inventory'
import { getLootArchetype } from '@gray-zone/loot'
import { getMapMeta, type MapArtTheme } from '@gray-zone/maps'
import {
  applyRaidToProfile,
  armorSpeedPenalty,
  createDefaultProfile,
  createRaidState,
  DEFAULT_SPAWN_PROTECTION_SEC,
  getContainerDisplayName,
  profileToSnapshot,
  snapshotToProfile,
  stepRaid,
  type ProfileData,
  type RaidCommand,
  type RaidEvent,
  type RaidSettlementSummary,
  type RaidState,
} from '@gray-zone/raid'
import { fetchColliderHulls, fetchManifest, ModelLibrary } from './assets/models'
import { fallbackIconSvg, generateModelIcons } from './assets/icons'
import { initRapier, PhysicsWorld, type HullColliderSet } from './engine/physics'
import { SoundEngine } from './engine/audio'
import { pickSmartMed } from './engine/loadoutOps'
import { buildMapDefinition, type MapDefinition } from './world/mapLayout'
import { buildWorldScene, type WorldVisuals } from './world/sceneBuilder'
import { allPbrTextureUrls, preloadPbrTextures } from './assets/textures'
import { setupLocalAssetCache } from './swCache'
import { CharacterView } from './world/characterView'
import { EffectsManager, ViewmodelController } from './player/viewmodel'
import { RaidHud } from './ui/hud'
import { ModalManager } from './ui/modals'
import { HideoutScreen } from './ui/hideout'
import { showSummaryModal } from './ui/summary'
import { loadMeta, syncMetaWithProfile } from './ui/meta/metaStore'
import { quickMedMap, setIconProvider } from './ui/format'
import { toastHtml } from './ui/components'
import { TouchControls, type TouchAction } from './ui/touchControls'
import { MedWheel } from './ui/medWheel'
import { MobileLandscapeGuard } from './ui/orientation'
import { compactKeyLabel, getSettings, keyLabel, keyOf, KEYBIND_ACTIONS, onSettingsChange, type KeyAction } from './ui/settingsStore'

const SAVE_KEY = 'gray-zone.save.v1'
const FIXED_DT = 1 / 60
const RAID_DURATION_SEC = 25 * 60

declare global {
  interface Window {
    __GRAY_ZONE__?: GrayZoneDebugApi
  }
}

export interface GrayZoneDebugApi {
  ready: boolean
  getState: () => RaidState | null
  getProfile: () => ProfileData
  getPerfInfo: () => { calls: number; triangles: number; programs: number; dpr: number; geometries: number }
  startRaid: (spawnIndex?: number, seed?: string) => void
  teleport: (x: number, y: number, z: number) => void
  lookAt: (x: number, y: number, z: number) => void
  look: (yaw: number, pitch: number) => void
  command: (cmd: RaidCommand) => RaidEvent[]
  stepTicks: (n: number, cmdsOnFirst?: RaidCommand[]) => void
  trigger: (held: boolean, ads?: boolean) => void
  openNearestLoot: (sourceId?: string) => boolean
  startSearch: (sourceId: string) => RaidEvent[]
  cancelSearch: () => void
  closeModal: () => void
  takeAllInOpen: () => void
  listContainers: () => { sourceId: string; position: Vec3; itemCount: number; archetypeId: string }[]
  listBots: () => { id: string; position: Vec3; alive: boolean; name: string }[]
  listExtractions: () => { id: string; name: string; active: boolean; playerInside: boolean; countdownSec: number; position: Vec3 }[]
  setAds: (ads: boolean) => void
  lineOfSight: (from: Vec3, to: Vec3) => boolean
  summaryOpen: () => boolean
  setTouchMode: (enabled: boolean) => void
  setTimeOfDaySpeed?: never
}

class GrayZoneApp {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 900)
  private envTex: THREE.Texture
  private models!: ModelLibrary
  private colliderHulls: Record<string, { hulls: number[][] }> = {}
  private iconMap = new Map<string, string>()
  private map: MapDefinition = buildMapDefinition()
  private art: MapArtTheme = getMapMeta('old_port').art
  private sound = new SoundEngine()
  private vm = new ViewmodelController()
  private effects!: EffectsManager

  private hideout!: HideoutScreen
  private modals!: ModalManager
  private hud: RaidHud | null = null
  private summaryData: { summary: RaidSettlementSummary; elapsedSec: number } | null = null

  private worldVisuals: WorldVisuals | null = null
  private pw: PhysicsWorld | null = null
  private state: RaidState | null = null
  private botViews = new Map<string, CharacterView>()
  private removedDoors = new Set<string>()
  private settled = false
  private profile!: ProfileData

  // 玩家控制器本地状态
  private yaw = 0
  private pitch = 0
  private crouching = false
  private keys = new Set<string>()
  private bindByCode = new Map<string, KeyAction>()
  private keyFireDown = false
  private keyAdsDown = false
  private mouseDown = false
  private rightMouseDown = false
  private queuedCommands: RaidCommand[] = []
  private eyeOffsetY = 1.62
  private footstepTimer = 0
  private lastFrameTime = performance.now()
  private accumulator = 0
  private timeSec = 0
  private currentPrompt: { kind: 'loot' | 'door' | 'switch'; id: string; text: string } | null = null
  private toastContainer: HTMLElement
  private touch: TouchControls | null = null
  private medWheel: MedWheel | null = null
  private touchMove = { x: 0, y: 0 }
  private touchForced: boolean | null = null
  private touchAds = false
  private landscapeGuard!: MobileLandscapeGuard

  private isTouchDevice(): boolean {
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 900
  }

  private isTouchEnabled(): boolean {
    return this.touchForced ?? this.isTouchDevice()
  }

  constructor(private canvas: HTMLCanvasElement, private uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.curDpr = Math.min(window.devicePixelRatio || 1, this.isTouchEnabled() ? 1.25 : 1.5)
    this.maxDpr = this.curDpr
    this.renderer.setPixelRatio(this.curDpr)
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = this.art.exposure
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.autoClear = false

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.scene.environment = this.envTex
    this.scene.environmentIntensity = this.art.envIntensity

    this.camera.rotation.order = 'YXZ'

    // 将地图主题色同步给 UI 层（组件与地图预览共用）
    this.uiRoot.style.setProperty('--gz-accent', this.art.accentCss)
    this.uiRoot.style.setProperty('--gz-map-bg', this.art.minimapBg)

    this.toastContainer = document.createElement('div')
    this.toastContainer.className = 'toast-stack'
    this.uiRoot.appendChild(this.toastContainer)

    this.rebuildBindings()
    this.applyDisplaySettings()
    onSettingsChange(() => {
      this.rebuildBindings()
      this.applyDisplaySettings()
    })

    window.addEventListener('resize', () => this.onResize())
    this.onResize()
    this.bindInputs()
  }

  private rebuildBindings(): void {
    this.bindByCode.clear()
    for (const a of KEYBIND_ACTIONS) this.bindByCode.set(keyOf(a), a)
  }

  private applyDisplaySettings(): void {
    const s = getSettings()
    const base = Math.min(window.devicePixelRatio || 1, this.isTouchEnabled() ? 1.25 : 1.5)
    this.maxDpr = Math.max(0.75, Math.round(base * s.renderScale * 100) / 100)
    if (this.curDpr > this.maxDpr) {
      this.curDpr = this.maxDpr
      this.renderer.setPixelRatio(this.curDpr)
    }
    this.sound.setVolume(s.volume)
  }

  private setBoot(text: string, pct: number): void {
    const el = document.getElementById('boot-status')
    if (el) el.textContent = text
    const fill = document.getElementById('boot-bar-fill')
    if (fill) fill.style.width = `${pct}%`
  }

  async init(): Promise<void> {
    this.setBoot('正在初始化 Rapier WASM 物理世界…', 12)
    await initRapier()
    this.setBoot('正在读取资产清单与 Hullyeah 碰撞凸包…', 20)
    const manifest = await fetchManifest()
    this.colliderHulls = await fetchColliderHulls()
    this.models = new ModelLibrary(manifest, this.art)
    this.vm.attachLibrary(this.models)
    this.vm.attachEnvironment(this.envTex)
    // 并行预加载全部 GLB 模型与地面/墙体 PBR 贴图，贴图上传 GPU 后才允许进战局
    const modelCount = Object.keys(manifest.models).length
    let modelDone = 0
    let texDone = 0
    const texTotal = allPbrTextureUrls().length
    const reportAssetProgress = () => {
      const total = modelCount + texTotal
      const done = modelDone + texDone
      this.setBoot(`正在预加载模型与地表/墙体材质 ${modelDone}/${modelCount} · 贴图 ${texDone}/${texTotal}…`, 20 + (done / total) * 46)
    }
    await Promise.all([
      this.models.loadAll((done) => { modelDone = done; reportAssetProgress() }),
      preloadPbrTextures(this.renderer, (done) => { texDone = done; reportAssetProgress() }),
    ])

    this.setBoot('正在为全部物品渲染 3D 图标…', 70)
    const keys = new Set<string>()
    for (const def of Object.values(ITEM_CATALOG)) keys.add(def.modelKey)
    for (const mk of Object.keys(manifest.models)) keys.add(mk)
    this.iconMap = await generateModelIcons(this.models, keys)
    setIconProvider((itemId) => {
      try {
        return this.iconMap.get(getItemDef(itemId).modelKey)
      } catch {
        return undefined
      }
    }, fallbackIconSvg)

    this.setBoot('正在加载档案与藏身处…', 92)
    this.profile = this.loadProfile()
    this.modals = new ModalManager(this.uiRoot, {
      getState: () => this.state,
      map: this.map,
      runCommands: (cmds) => this.runCommandsNow(cmds),
      applyLoadout: (lo) => {
        if (this.state) this.state.player.loadout = lo
      },
      notify: (t, bad) => this.notify(t, bad),
      onCloseModal: () => {
        // 关闭弹窗立即恢复触屏层（不等待下一渲染帧，弱机/SwiftShader 下也不会闪空）
        this.touch?.syncVisible()
      },
      onLootFeedback: () => this.sound.loot(),
    })

    this.hideout = new HideoutScreen(this.uiRoot, {
      getProfile: () => this.profile,      setProfile: (p) => {
        this.profile = p
        this.saveProfile()
      },
      onStartRaid: (idx) => this.startRaid(idx),
      onResetSave: () => {
        localStorage.removeItem(SAVE_KEY)
        this.profile = createDefaultProfile()
        this.saveProfile()
        this.notify('存档已重置，初始物资已发放')
        this.hideout.render()
      },
      notify: (m, b) => this.notify(m, b),
      spawns: this.map.playerSpawns.map((s) => ({ name: s.name, position: s.position })),
    })

    this.landscapeGuard = new MobileLandscapeGuard({
      isTouchEnabled: () => this.isTouchEnabled(),
      onBlockedChange: (blocked) => {
        if (blocked) {
          this.clearInput()
          this.touch?.reset()
        }
        this.touch?.syncVisible()
      },
    })

    this.touch = new TouchControls(this.uiRoot, {
      shouldShow: () => this.isTouchEnabled() && !this.landscapeGuard.isBlocking && !!this.state && this.state.status === 'active' && !this.summaryData && !this.modals.isOpen,
      move: (x, y) => { this.touchMove.x = x; this.touchMove.y = y },
      look: (dx, dy) => {
        if (!this.state || this.modals.isOpen || this.summaryData) return
        const sens = 0.0038 * getSettings().touchSensitivity * (this.state.player.ads ? 0.55 : 1)
        this.yaw -= dx * sens
        this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch - dy * sens))
        this.vm.onLookDelta(dx, dy)
      },
      action: (a, down) => this.onTouchAction(a, down),
      medWheel: (phase, x, y) => this.onTouchMedWheel(phase, x, y),
      interactReady: () => Boolean(this.currentPrompt || this.state?.searchTask),
      crouchActive: () => this.crouching,
    })

    this.medWheel = new MedWheel(this.uiRoot, {
      getState: () => this.state,
      useMed: (itemUid, name) => {
        if (!this.state || this.state.status !== 'active' || this.summaryData) return
        this.queuedCommands.push({ type: 'useMed', itemUid })
        this.sound.medUse()
        this.notify(`使用 ${name}`)
      },
    })

    this.setBoot('准备就绪', 100)
    document.getElementById('boot-screen')?.remove()
    // 注册 Service Worker 本地缓存：二次打开/刷新直接从本地缓存读取模型、贴图与 JS/CSS，不再重下
    setupLocalAssetCache(() => [
      ...allPbrTextureUrls(),
      ...Object.values(manifest.models).map((m) => `./${m.url.replace(/^\.\//, '')}`),
      './assets/generated/assets-manifest.json',
      './assets/generated/data/colliders.json',
    ])
    this.hideout.show()

    this.lastFrameTime = performance.now()
    requestAnimationFrame((t) => this.loop(t))
    this.installDebugApi()
  }

  // ─── 存档 ─────────────────────────────────────────────────────────────
  private loadProfile(): ProfileData {
    try {
      const raw = localStorage.getItem(SAVE_KEY)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        const p = snapshotToProfile(parsed)
        if (p) return p
      }
    } catch {
      // 损坏存档回退默认
    }
    const fresh = createDefaultProfile()
    localStorage.setItem(SAVE_KEY, JSON.stringify(profileToSnapshot(fresh, 'gray-zone-default')))
    return fresh
  }

  private saveProfile(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(profileToSnapshot(this.profile, `profile-${Date.now()}`)))
    } catch (err) {
      console.warn('保存档案失败', err)
    }
  }

  private notify(text: string, bad = false): void {
    const el = document.createElement('div')
    el.innerHTML = toastHtml(text, bad)
    const toast = el.firstElementChild!
    this.toastContainer.appendChild(toast)
    while (this.toastContainer.children.length > 5) this.toastContainer.firstElementChild?.remove()
    setTimeout(() => toast.remove(), 3200)
  }

  // ─── 战局生命周期 ──────────────────────────────────────────────────────
  startRaid(spawnIndex = 0, seed?: string): void {
    this.cleanupRaid()
    const spawn = this.map.playerSpawns[spawnIndex] ?? this.map.playerSpawns[0]!
    const raidSeed = seed ?? `raid-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`
    const raidId = `r-${Date.now().toString(36)}`

    const state = createRaidState({
      raidId,
      seed: raidSeed,
      playerSpawn: [...spawn.position],
      playerYaw: spawn.yaw,
      playerLoadout: JSON.parse(JSON.stringify(this.profile.loadout)),
      durationSec: RAID_DURATION_SEC,
      spawnProtectionSec: DEFAULT_SPAWN_PROTECTION_SEC,
      containerSpawns: this.map.containerSpawns,
      extractions: this.map.extractions,
      switches: this.map.switches,
      doors: this.map.doors,
      botSpawns: this.map.botSpawns,
    })
    this.state = state
    this.yaw = spawn.yaw
    this.pitch = 0
    this.crouching = false
    this.eyeOffsetY = 1.62
    this.settled = false
    this.summaryData = null
    this.removedDoors.clear()

    // 物理世界
    const pw = new PhysicsWorld()
    this.pw = pw
    pw.addStaticBoxes(this.map.staticBoxes.map((b) => ({ position: b.position, size: b.size, ...(b.quaternion ? { quaternion: b.quaternion } : {}) })))

    // 道具凸包碰撞（Hullyeah decompose 结果）
    const hullSets: HullColliderSet[] = []
    for (const p of this.map.props) {
      const entry = this.colliderHulls[p.modelKey]
      if (entry && entry.hulls.length > 0) {
        hullSets.push({ position: p.position, rotationY: p.rotY, hulls: entry.hulls })
      }
    }
    // 战利品容器凸包碰撞
    for (const cs of this.map.containerSpawns) {
      const arch = getLootArchetype(cs.archetypeId)
      const entry = this.colliderHulls[arch.modelKey]
      if (entry && entry.hulls.length > 0) {
        hullSets.push({ position: cs.position, rotationY: cs.rotY ?? 0, hulls: entry.hulls })
      }
    }
    pw.addPropHullSets(hullSets)

    for (const d of this.map.doors) {
      pw.addDoorCollider(d.id, d.position, this.map.doorColliderSizes[d.id] ?? [1.7, 2.3, 0.14])
    }

    pw.createCharacter('player', spawn.position)
    for (const bot of state.bots) pw.createCharacter(bot.id, bot.position)
    pw.commitStep(FIXED_DT)
    state.player.position = pw.getFeet('player')

    // 场景
    this.scene.background = null
    this.worldVisuals = buildWorldScene(this.scene, this.map, this.models, this.art)
    // 预编译本战局所有材质着色器，避免开局移动/转身时首次编译卡顿
    this.renderer.compile(this.scene, this.camera)
    this.botCullTimer = 0
    for (const bot of state.bots) {
      const view = new CharacterView(this.models, bot.ai?.faction === 'raider')
      this.scene.add(view.root)
      view.update(FIXED_DT, bot, 0)
      this.botViews.set(bot.id, view)
    }
    this.effects = new EffectsManager(this.scene)
    this.hud = new RaidHud(this.uiRoot, this.map)
    this.hud.onExtractBeep = () => this.sound.extractBeep(1)
    this.hud.onSwitchSlot = (slot) => {
      if (!this.modals.isOpen) this.queuedCommands.push({ type: 'switchSlot', slot })
    }
    this.hud.onOpenSettings = () => this.toggleSettingsModal()
    this.modals.close()

    this.hideout.hide()
    this.clearInput()
    if (this.isTouchEnabled()) void this.landscapeGuard.requestLandscapeLock(false)
    this.notify(`已部署至【${spawn.name}】，${DEFAULT_SPAWN_PROTECTION_SEC}秒出生保护（开火提前结束）`)
  }

  private cleanupRaid(): void {
    if (this.modals) this.modals.close()
    for (const v of this.botViews.values()) v.dispose()
    this.botViews.clear()
    if (this.worldVisuals) {
      this.worldVisuals.dispose()
      this.worldVisuals = null
    }
    if (this.effects) {
      this.effects.clear()
    }
    if (this.pw) {
      this.pw.dispose()
      this.pw = null
    }
    if (this.hud) {
      this.hud.destroy()
      this.hud = null
    }
    document.querySelector('[data-testid="summary-screen"]')?.remove()
    this.scene.background = new THREE.Color(0x8d978b)
    this.scene.fog = null
  }

  private returnToHideout(): void {
    this.cleanupRaid()
    this.state = null
    this.hideout.show()
  }

  private runCommandsNow(cmds: RaidCommand[]): RaidEvent[] {
    if (!this.state || !this.pw || this.state.status !== 'active') return []
    const evs = stepRaid(this.state, 0.0001, cmds, this.pw)
    this.handleEvents(evs)
    return evs
  }

  // ─── 输入处理 ─────────────────────────────────────────────────────────
  private toggleSettingsModal(): void {
    if (this.modals.currentKind === 'settings') {
      this.modals.close()
    } else if (!this.modals.isOpen) {
      this.releaseTrigger()
      if (document.pointerLockElement === this.canvas) document.exitPointerLock()
      this.modals.openSettings()
    }
    this.touch?.syncVisible()
  }

  private clearInput(): void {
    this.keys.clear()
    this.keyFireDown = false
    this.keyAdsDown = false
    this.mouseDown = false
    this.rightMouseDown = false
    this.touchAds = false
    this.touch?.setAdsState(false)
    this.medWheel?.close(false)
  }

  private onTouchMedWheel(phase: 'start' | 'move' | 'end' | 'cancel', x: number, y: number): void {
    if (!this.medWheel) return
    if (phase === 'cancel') {
      this.medWheel.close(false)
      return
    }
    if (!this.state || this.state.status !== 'active' || this.summaryData) {
      this.medWheel.close(false)
      return
    }
    if (phase === 'start') {
      this.releaseTrigger()
      if (!this.medWheel.open(x, y, 'touch')) this.notify('身上没有可用药品', true)
    } else if (phase === 'move') {
      this.medWheel.updatePointer(x, y)
    } else if (phase === 'end') {
      this.medWheel.close(true)
    }
  }

  private bindInputs(): void {
    document.addEventListener('pointerlockerror', (e) => {
      e.preventDefault()
    })

    this.canvas.addEventListener('mousedown', (e) => {
      this.sound.unlock()
      if (!this.state || this.state.status !== 'active' || this.modals.isOpen || this.summaryData) return
      if (e.button === 0 && keyOf('fire') === 'MouseLeft') {
        this.mouseDown = true
        if (document.pointerLockElement !== this.canvas) this.requestLockSafe()
      } else if (e.button === 2 && keyOf('ads') === 'MouseRight') {
        this.rightMouseDown = true
      }
    })
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false
      if (e.button === 2) this.rightMouseDown = false
    })
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault())

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas || !this.state || this.modals.isOpen || this.summaryData) return
      const sens = 0.0021 * getSettings().mouseSensitivity * (this.state.player.ads ? 0.55 : 1)
      this.yaw -= e.movementX * sens
      this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch - e.movementY * sens))
      this.vm.onLookDelta(e.movementX, e.movementY)
    })

    window.addEventListener('keydown', (e) => {
      if (e.code === keyOf('inventory')) e.preventDefault()
      if (!this.state || this.state.status !== 'active' || this.summaryData) return
      const act = this.bindByCode.get(e.code)
      if (e.repeat && e.code !== 'Space') {
        this.keys.add(e.code)
        return
      }
      this.keys.add(e.code)
      if (act === 'fire') this.keyFireDown = true
      if (act === 'ads') this.keyAdsDown = true

      if (e.code === 'Escape') {
        if (this.modals.isOpen) this.modals.close()
        return
      }
      if (act === 'settings') {
        this.toggleSettingsModal()
        return
      }
      if (this.modals.isOpen) {
        if (act === 'inventory' && this.modals.currentKind === 'inventory') this.modals.close()
        else if (act === 'map' && this.modals.currentKind === 'map') this.modals.close()
        else if (act === 'interact' && this.modals.currentKind === 'loot') this.modals.close()
        return
      }
      switch (act) {
        case 'medWheel':
          this.releaseTrigger()
          if (!this.medWheel?.isOpen && !this.medWheel?.open(window.innerWidth / 2, window.innerHeight / 2, 'key')) {
            this.notify('身上没有可用药品', true)
          }
          return
        case 'reload': this.queuedCommands.push({ type: 'reload' }); return
        case 'slot1': this.queuedCommands.push({ type: 'switchSlot', slot: 'primary' }); return
        case 'slot2': this.queuedCommands.push({ type: 'switchSlot', slot: 'secondary' }); return
        case 'crouch': this.crouching = !this.crouching; return
        case 'med4': case 'med5': case 'med6': case 'med7': {
          const qm = quickMedMap(this.state.player.loadout)[compactKeyLabel(keyOf(act))]
          if (qm) {
            this.queuedCommands.push({ type: 'useMed', itemUid: qm.uid })
            this.sound.medUse()
          } else this.notify('身上没有对应类型的药品', true)
          return
        }
        case 'interact': this.interact(); return
      }
    })

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code)
      const act = this.bindByCode.get(e.code)
      if (act === 'medWheel') this.medWheel?.close(true)
      if (act === 'fire') this.keyFireDown = false
      if (act === 'ads') this.keyAdsDown = false
    })
    window.addEventListener('mousemove', (e) => {
      if (this.medWheel?.isOpen) this.medWheel.moveByDelta(e.movementX || 0, e.movementY || 0)
    })
    window.addEventListener('blur', () => {
      this.medWheel?.close(false)
      this.clearInput()
      this.releaseTrigger()
    })
  }

  private requestLockSafe(): void {
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined
      if (r && typeof r.catch === 'function') r.catch(() => undefined)
    } catch {
      // 无头浏览器/权限拒绝时使用方向键转向兜底
    }
  }

  private releaseTrigger(): void {
    this.mouseDown = false
    this.queuedCommands.push({ type: 'trigger', held: false, ads: false })
  }

  private onTouchAction(a: TouchAction, down: boolean): void {
    if (!this.state || this.state.status !== 'active' || this.summaryData) return
    this.sound.unlock()
    if (this.modals.isOpen && (a === 'fire' || a === 'ads')) return
    switch (a) {
      case 'fire': this.mouseDown = down; break
      case 'ads': this.touchAds = down; break
      case 'sprint':
      case 'jump': {
        const code = a === 'sprint' ? 'ShiftLeft' : 'Space'
        if (down) this.keys.add(code)
        else this.keys.delete(code)
        break
      }
      case 'crouch': if (down) this.crouching = !this.crouching; break
      case 'reload': if (down) this.queuedCommands.push({ type: 'reload' }); break
      case 'interact': if (down) { if (this.modals.isOpen) this.modals.close(); else this.interact() }; break
      case 'swap': {
        if (!down) break
        const next = this.state.player.activeSlot === 'primary' ? 'secondary' : 'primary'
        this.queuedCommands.push({ type: 'switchSlot', slot: next })
        break
      }
      case 'inventory':
      case 'map': {
        if (!down) break
        const kind = a === 'inventory' ? 'inventory' : 'map'
        if (this.modals.currentKind === kind) this.modals.close()
        else (kind === 'inventory' ? this.modals.openInventory() : this.modals.openMap())
        this.releaseTrigger()
        break
      }
      case 'med': {
        if (!down) break
        const p = this.state.player
        const blackLimb = Object.values(p.health.parts).some((part) => part.hp <= 0)
        const pick = pickSmartMed(p.loadout, { bleeding: hasBleeding(p.health), hpRatio: totalHpRatio(p.health), blackLimb })
        if (pick) {
          this.queuedCommands.push({ type: 'useMed', itemUid: pick.uid })
          this.sound.medUse()
          this.notify(`使用 ${pick.name}`)
        } else this.notify('身上没有可用药品', true)
        break
      }
    }
    this.touch?.syncVisible()
  }

  /** 按容器原型发起初搜：长搜走 searchTask 计时，快搜/已搜完直接弹出搜刮窗 */
  private beginLootSearch(sourceId: string): void {
    const evs = this.runCommandsNow([{ type: 'startSearch', sourceId }])
    if (evs.some((e) => e.type === 'searchStarted' || (e.type === 'searchFinished' && e.sourceId === sourceId))) {
      this.releaseTrigger()
      this.sound.uiClick()
    } else if (evs.some((e) => e.type === 'notice' && e.text.includes('锁死'))) {
      this.sound.locked()
    }
  }

  private interact(): void {
    if (!this.state || !this.pw || this.state.status !== 'active' || !this.state.player.health.alive) return
    const st = this.state
    if (this.modals.currentKind === 'loot') {
      this.modals.close()
      return
    }
    if (this.modals.isOpen) this.modals.close()
    if (st.searchTask) {
      this.runCommandsNow([{ type: 'cancelSearch' }])
      return
    }
    const target = this.currentPrompt
    if (!target) {
      // 宽松兜底：找最近容器（方便窄视角或准星略偏时按 F）
      let best: { id: string; d: number } | null = null
      for (const c of st.containers) {
        const d = Math.hypot(c.position[0] - st.player.position[0], c.position[2] - st.player.position[2])
        if (d < 2.8 && Math.abs(c.position[1] - st.player.position[1]) < 2.2 && (!best || d < best.d)) best = { id: c.sourceId, d }
      }
      if (best) this.beginLootSearch(best.id)
      return
    }
    if (target.kind === 'loot') {
      this.beginLootSearch(target.id)
    } else if (target.kind === 'door') {
      this.runCommandsNow([{ type: 'unlockDoor', doorId: target.id }])
    } else {
      this.runCommandsNow([{ type: 'activateSwitch', switchId: target.id }])
    }
  }

  // ─── 固定步推进 ────────────────────────────────────────────────────────
  private fixedTick(extraCmds: RaidCommand[] = []): void {
    const st = this.state
    const pw = this.pw
    if (!st || !pw || st.status !== 'active') return
    const player = st.player

    // 方向键视角兜底（无 PointerLock 环境也可操作）
    const arrowTurn = (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0)
    const arrowPitch = (this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('ArrowDown') ? 1 : 0)
    this.yaw -= arrowTurn * 2.0 * FIXED_DT
    this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch + arrowPitch * 1.5 * FIXED_DT))

    const modalOpen = this.modals.isOpen
    const clampAxis = (v: number) => Math.max(-1, Math.min(1, v))
    const forwardAxis = modalOpen ? 0 : clampAxis((this.keys.has(keyOf('forward')) ? 1 : 0) - (this.keys.has(keyOf('back')) ? 1 : 0) + this.touchMove.y)
    const rightAxis = modalOpen ? 0 : clampAxis((this.keys.has(keyOf('right')) ? 1 : 0) - (this.keys.has(keyOf('left')) ? 1 : 0) + this.touchMove.x)
    const crouchNow = this.crouching || this.keys.has('ControlLeft')
    const wantSprint = !modalOpen && this.keys.has(keyOf('sprint')) && forwardAxis > 0.1 && !this.rightMouseDown && !this.keyAdsDown && !this.touchAds && player.stamina > 2

    const speedFactor = movementSpeedFactor(player.health, st.elapsedSec, armorSpeedPenalty(player), loadoutWeight(player.loadout), player.stamina / 100)
    let speed = 3.65 * speedFactor
    if (wantSprint) speed *= 1.58
    if (crouchNow) speed *= 0.48
    if (player.reloadTimerSec > 0 || player.medUse) speed *= 0.78

    const fx = -Math.sin(this.yaw)
    const fz = -Math.cos(this.yaw)
    const rx = Math.cos(this.yaw)
    const rz = -Math.sin(this.yaw)
    let dx = fx * forwardAxis + rx * rightAxis
    let dz = fz * forwardAxis + rz * rightAxis
    const mag = Math.hypot(dx, dz)
    if (mag > 1e-5) {
      dx = (dx / mag) * speed * FIXED_DT
      dz = (dz / mag) * speed * FIXED_DT
    }

    const prevFeet = pw.getFeet('player')
    const jumpVel = !modalOpen && this.keys.has(keyOf('jump')) && pw.isGrounded('player') ? 6.3 : undefined
    player.sprintIntent = wantSprint
    pw.planKinematicMove('player', [dx, 0, dz], FIXED_DT, jumpVel)
    pw.setCharacterYaw('player', this.yaw)
    for (const bot of st.bots) pw.setCharacterYaw(bot.id, bot.yaw)
    pw.commitStep(FIXED_DT)
    const newFeet = pw.getFeet('player')
    player.position = newFeet

    // 脚步声
    const movedSpeed = Math.hypot(newFeet[0] - prevFeet[0], newFeet[2] - prevFeet[2]) / FIXED_DT
    player.speedMps = movedSpeed
    if (movedSpeed > 0.5 && player.health.alive) {
      this.footstepTimer -= FIXED_DT * (wantSprint ? 1.5 : 1)
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.42
        this.sound.footstep(wantSprint ? 0.22 : 0.13)
      }
    }

    // 组装本 tick 命令
    const cmds: RaidCommand[] = [{ type: 'look', yaw: this.yaw, pitch: this.pitch }]
    const trig = !modalOpen && (this.mouseDown || this.keyFireDown || this.debugTrigger)
    cmds.push({ type: 'trigger', held: trig, ads: this.rightMouseDown || this.keyAdsDown || this.touchAds || this.debugAds })
    if (extraCmds.length > 0) cmds.push(...extraCmds)
    if (this.queuedCommands.length > 0) {
      cmds.push(...this.queuedCommands)
      this.queuedCommands = []
    }

    const events = stepRaid(st, FIXED_DT, cmds, pw)
    this.handleEvents(events)

    // 门解锁后同步移除碰撞体
    for (const d of st.doors) {
      if (d.unlocked && !this.removedDoors.has(d.id)) {
        pw.removeDoorCollider(d.id)
        this.removedDoors.add(d.id)
      }
    }

    // 调试传送后位置回写
    if (this.teleportDirty) {
      player.position = pw.getFeet('player')
      this.teleportDirty = false
    }
  }

  private debugTrigger = false
  private debugAds = false
  private teleportDirty = false

  private handleEvents(events: RaidEvent[]): void {
    const st = this.state
    const pw = this.pw
    if (!st || !pw) return
    for (const e of events) {
      switch (e.type) {
        case 'shot': {
          const heavy = e.shot.calibre === '7.62x54R'
          const isPlayer = e.shooterId === 'player'
          const dist = Math.hypot(e.shot.origin[0] - st.player.position[0], e.shot.origin[2] - st.player.position[2])
          this.sound.shot(dist, isPlayer, heavy || e.shot.calibre === '7.62x39')
          const traceEnd = pw.castBulletRay(e.shot.origin, e.shot.direction, 350, e.shooterId)
          let from: THREE.Vector3
          if (isPlayer) {
            from = this.lastMuzzleWorld.clone()
          } else {
            from = new THREE.Vector3(e.shot.origin[0], e.shot.origin[1] - 0.14, e.shot.origin[2])
          }
          const endPt = traceEnd ? new THREE.Vector3(...traceEnd.point) : new THREE.Vector3(e.shot.origin[0] + e.shot.direction[0] * 120, e.shot.origin[1] + e.shot.direction[1] * 120, e.shot.origin[2] + e.shot.direction[2] * 120)
          this.effects.spawnTracer(from, endPt)
          if (isPlayer) {
            const wItem = st.player.loadout[st.player.activeSlot]
            const recoil = wItem ? getItemDef(wItem.itemId).weapon?.recoil ?? 40 : 30
            this.vm.onShot(heavy)
            const kick = (recoil / 45) * (st.player.ads ? 0.0048 : 0.0085)
            this.pitch = Math.min(1.48, this.pitch + kick)
          }
          break
        }
        case 'bulletImpact': {
          if (e.targetId) {
            // 血液在命中角色处
            this.effects.spawnImpact(e.point, [0, 1, 0], true)
          }
          break
        }
        case 'damaged': {
          if (e.targetId !== 'player') {
            this.botViews.get(e.targetId)?.flashHit()
            if (e.sourceId === 'player') {
              this.sound.hitmarker(!e.healthAfter.alive, e.penetrated)
              this.hud?.triggerHitmarker(!e.healthAfter.alive, e.penetrated)
            }
          }
          break
        }
        case 'playerDamagedDirection': {
          this.sound.playerHurt()
          this.hud?.triggerDamage(e.from, st.player.position, this.yaw)
          break
        }
        case 'killed': {
          pw.setCharacterAlive(e.victimId, false)
          if (e.killerId === 'player') this.notify(`击毙 ${e.victimName}（${getItemDef(e.weaponId).name}）`)
          break
        }
        case 'reloadStart':
          if (e.combatantId === 'player') this.sound.reload()
          break
        case 'lootToast':
          this.notify(e.text)
          this.sound.loot()
          if (this.modals.isOpen) this.modals.refresh()
          break
        case 'searchStarted':
          this.sound.searchStart()
          if (e.noiseRadius >= 14) this.notify(`搜刮声响较大（${e.noiseRadius}m），附近敌人可能赶来查看`)
          break
        case 'searchNoise':
          this.sound.searchNoise(e.radius)
          break
        case 'searchFinished':
          this.sound.searchFinish()
          this.notify(`${e.name} 搜刮完成`)
          if (!this.modals.isOpen) this.modals.openLoot(e.sourceId)
          break
        case 'searchCancelled':
          this.sound.searchCancel()
          this.notify(e.reason, true)
          break
        case 'doorUnlocked':
          this.sound.doorUnlock()
          this.notify(`${e.name} 已解锁`)
          break
        case 'switchActivated':
          this.sound.switchOn()
          this.notify(`${e.name} 已启动，地下掩体撤离点开放！`)
          break
        case 'medFinish':
          if (e.combatantId === 'player' && this.state) {
            this.sound.medDone()
            this.notify(e.message)
          }
          break
        case 'notice':
          this.notify(e.text, true)
          if (e.text.includes('锁死')) this.sound.locked()
          break
        case 'raidEnded':
          this.settleRaid(e.result.success)
          break
        default:
          break
      }
    }
    // 若状态已结束但未收到 raidEnded 事件（如命令外置零）兜底结算
    if (st.status !== 'active' && !this.settled) this.settleRaid(st.status === 'extracted')
  }

  private settleRaid(success: boolean): void {
    const st = this.state
    if (!st || this.settled) return
    this.settled = true
    this.releaseTrigger()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.modals.close()

    const { profile, summary } = applyRaidToProfile(this.profile, st)
    this.profile = profile
    this.saveProfile()
    if (success) this.sound.extractWin()
    else this.sound.death()

    const synced = syncMetaWithProfile(loadMeta(), profile, {
      success,
      lootValue: summary.extractedLootValue,
      damageDealt: summary.damageDealt,
      kills: summary.kills,
      redCard: success && summary.result.carriedOut.includes('key_customs'),
    })
    if (synced.newMedals.length) this.notify(`解锁新勋章：${synced.newMedals.join('、')}`)

    this.summaryData = { summary, elapsedSec: st.elapsedSec }
    showSummaryModal(
      this.uiRoot,
      summary,
      st.elapsedSec,
      summary.result.carriedOut,
      summary.result.lost,
      () => {
        this.summaryData = null
        this.returnToHideout()
      },
      { meta: synced.state, newMedals: synced.newMedals },
    )
  }

  private lastMuzzleWorld = new THREE.Vector3()
  private camFwdTmp = new THREE.Vector3()
  private targetRayTimer = 0
  private lastTargetYaw = 99
  private lastTargetPitch = 99
  private cachedLookBotId: string | null = null
  private dprAccum = 0
  private dprFrames = 0
  private curDpr = 1
  private worldCalls = 0
  private worldTriangles = 0
  private maxDpr = 1
  private botCullTimer = 0

  // ─── 渲染循环 ─────────────────────────────────────────────────────────
  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t))
    const dt = Math.min(0.1, Math.max(0.0005, (now - this.lastFrameTime) / 1000))
    this.lastFrameTime = now
    this.timeSec += dt

    if (!this.state) {
      this.touch?.syncVisible()
      // 藏身处背景渲染：柔和环境 + 检视台独立渲染，主画布只清背景
      this.renderer.clear()
      return
    }
    this.touch?.syncVisible()
    if (this.modals.isOpen || this.summaryData || this.landscapeGuard.isBlocking || this.state.status !== 'active') {
      this.medWheel?.close(false)
    }
    // 竖屏横屏引导遮罩期间冻结战局，避免玩家旋转手机时被 AI 攻击
    if (this.landscapeGuard.isBlocking) {
      this.accumulator = 0
      this.renderFrame(dt)
      return
    }

    this.accumulator += dt
    let steps = 0
    while (this.accumulator >= FIXED_DT && steps < 6) {
      this.fixedTick()
      this.accumulator -= FIXED_DT
      steps++
    }
    this.renderFrame(dt)
  }

  private renderFrame(dt: number): void {
    const st = this.state
    const pw = this.pw
    if (!st || !pw || !this.worldVisuals) return

    const p = st.player
    const targetEyeY = this.crouching || this.keys.has('ControlLeft') ? 1.06 : 1.62
    this.eyeOffsetY += (targetEyeY - this.eyeOffsetY) * Math.min(1, dt * 12)
    this.camera.position.set(p.position[0], p.position[1] + this.eyeOffsetY, p.position[2])
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')

    // 角色更新：远距离直接隐藏（交战中 AI 有效视距 56m，110m 外无需渲染）；
    // 视野背后且非近身的角色降频同步位置（每 0.3s），不再每帧做装备同步与骨骼矩阵运算
    this.camera.updateMatrixWorld()
    this.camera.getWorldDirection(this.camFwdTmp)
    this.botCullTimer -= dt
    const botLowFreqTick = this.botCullTimer <= 0
    if (botLowFreqTick) this.botCullTimer = 0.3
    const eyeX = this.camera.position.x, eyeY = this.camera.position.y, eyeZ = this.camera.position.z
    for (const bot of st.bots) {
      const view = this.botViews.get(bot.id)
      if (!view) continue
      const tx = bot.position[0] - eyeX, ty = bot.position[1] + 1 - eyeY, tz = bot.position[2] - eyeZ
      const distSq = tx * tx + ty * ty + tz * tz
      if (distSq > 110 * 110) { view.root.visible = false; continue }
      view.root.visible = true
      const dist = Math.sqrt(distSq) || 1
      const facing = (tx * this.camFwdTmp.x + ty * this.camFwdTmp.y + tz * this.camFwdTmp.z) / dist
      if (facing < 0.05 && distSq > 24 * 24) {
        if (botLowFreqTick) view.update(dt, bot, this.timeSec)
        continue
      }
      view.update(dt, bot, this.timeSec)
    }

    const modalBlocking = this.modals.isOpen || this.summaryData !== null
    const wItem = p.loadout[p.activeSlot] ?? p.loadout.primary ?? p.loadout.secondary
    const wStats = wItem ? getItemDef(wItem.itemId).weapon : undefined
    const spreadRad = wStats ? effectiveSpreadRad(wStats, { ads: p.ads, speedMps: p.speedMps, crouch: this.crouching, heat: p.recoilHeat, armPenalty: 0 }) : 0.01

    if (!modalBlocking && st.status === 'active') {
      const out = this.vm.update(dt, p, 75, this.camera, this.timeSec)
      this.lastMuzzleWorld.copy(out.worldMuzzlePos)
    }
    this.effects.update(dt)
    this.worldVisuals.syncRaidVisuals(st, dt, this.timeSec, this.camera)

    // 渲染两 pass：主世界 + 第一人称视模
    this.renderer.clear()
    this.renderer.render(this.scene, this.camera)
    this.worldCalls = this.renderer.info.render.calls
    this.worldTriangles = this.renderer.info.render.triangles
    if (!modalBlocking && st.status === 'active') {
      this.renderer.clearDepth()
      this.renderer.render(this.vm.scene, this.vm.camera)
    }

    // 准星目标信息 & 交互提示
    const viewDir = new THREE.Vector3()
    this.camera.getWorldDirection(viewDir)
    const eyePos: Vec3 = [this.camera.position.x, this.camera.position.y, this.camera.position.z]
    // 准星射线检测降频（~15Hz 或视角转动超过 0.03rad 才发射物理射线），避免每帧全场景射线遍历
    this.targetRayTimer -= dt
    if (this.targetRayTimer <= 0 || Math.abs(this.yaw - this.lastTargetYaw) > 0.03 || Math.abs(this.pitch - this.lastTargetPitch) > 0.03) {
      this.targetRayTimer = 0.066
      this.lastTargetYaw = this.yaw
      this.lastTargetPitch = this.pitch
      const lookHit = pw.castBulletRay(eyePos, [viewDir.x, viewDir.y, viewDir.z], 70, 'player')
      this.cachedLookBotId = lookHit?.targetId ?? null
    }
    let targetInfo: { name: string; hpRatio: number } | null = null
    if (this.cachedLookBotId) {
      const bot = st.bots.find((b) => b.id === this.cachedLookBotId && b.health.alive)
      if (bot) targetInfo = { name: bot.name, hpRatio: totalHpRatio(bot.health) }
    }

    // 自适应分辨率（动态 DPR）：持续低帧率时降采样保帧率，流畅后逐步回升
    this.dprAccum += dt
    this.dprFrames++
    if (this.dprAccum >= 1.5) {
      const fps = this.dprFrames / this.dprAccum
      if (fps < 42 && this.curDpr > 0.75) {
        this.curDpr = Math.max(0.75, Math.round((this.curDpr - 0.15) * 100) / 100)
        this.renderer.setPixelRatio(this.curDpr)
      } else if (fps > 57 && this.curDpr < this.maxDpr) {
        this.curDpr = Math.min(this.maxDpr, Math.round((this.curDpr + 0.1) * 100) / 100)
        this.renderer.setPixelRatio(this.curDpr)
      }
      this.dprAccum = 0
      this.dprFrames = 0
    }

    this.currentPrompt = modalBlocking ? null : this.findPrompt(eyePos, [viewDir.x, viewDir.y, viewDir.z])
    const hp = (p.health.parts.head.hp + p.health.parts.thorax.hp + p.health.parts.stomach.hp)
    void hp
    const searchTask = st.searchTask
    const searchContainer = searchTask ? st.containers.find((c) => c.sourceId === searchTask.sourceId) : undefined
    const searchArch = searchContainer ? getLootArchetype(searchContainer.archetypeId) : undefined
    this.hud?.update(dt, st, {
      spreadPx: Math.tan(spreadRad) * (window.innerHeight * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360) + 4,
      ads: p.ads,
      prompt: this.currentPrompt ? { key: keyLabel('interact'), text: this.currentPrompt.text } : null,
      targetInfo,
      pointerLocked: this.touch?.visible ? true : document.pointerLockElement === this.canvas,
      interactionLocked: modalBlocking,
      search: searchTask
        ? {
            name: searchContainer ? getContainerDisplayName(searchContainer) : '容器',
            remainingSec: searchTask.remainingSec,
            totalSec: searchTask.totalSec,
            noiseRadius: searchArch?.noiseRadius ?? 0,
          }
        : null,
    })
  }

  private findPrompt(eyePos: Vec3, viewDir: Vec3): { kind: 'loot' | 'door' | 'switch'; id: string; text: string } | null {
    const st = this.state!
    const p = st.player.position

    let bestDoorOrSwitch: { kind: 'door' | 'switch'; id: string; text: string; dist: number } | null = null
    for (const sw of st.switches) {
      if (sw.activated) continue
      const d = Math.hypot(sw.position[0] - p[0], sw.position[2] - p[2])
      if (d <= 3.4 && (!bestDoorOrSwitch || d < bestDoorOrSwitch.dist)) {
        bestDoorOrSwitch = { kind: 'switch', id: sw.id, text: `拉下电闸 · ${sw.name}`, dist: d }
      }
    }
    for (const d of st.doors) {
      if (d.unlocked) continue
      const dist = Math.hypot(d.position[0] - p[0], d.position[2] - p[2])
      if (dist <= 3.4 && (!bestDoorOrSwitch || dist < bestDoorOrSwitch.dist)) {
        bestDoorOrSwitch = { kind: 'door', id: d.id, text: `刷卡开启 ${d.name}`, dist }
      }
    }

    let best: { c: (typeof st.containers)[number]; score: number; dot: number; horiz: number } | null = null
    for (const c of st.containers) {
      const dx = c.position[0] - p[0]
      const dy = c.position[1] + 0.3 - (p[1] + 1.62)
      const dz = c.position[2] - p[2]
      const horiz = Math.hypot(dx, dz)
      if (horiz > 2.9 || Math.abs(c.position[1] - p[1]) > 2.2) continue
      const toTarget = norm3([dx, dy, dz])
      const dot = viewDir[0] * toTarget[0] + viewDir[1] * toTarget[1] + viewDir[2] * toTarget[2]
      if (dot < 0.25 && horiz > 1.6) continue
      const score = horiz - dot * 0.9
      if (!best || score < best.score) best = { c, score, dot, horiz }
    }
    // 近距离正对准星的容器优先于 3.4m 内的门/电闸，避免站在箱边被门挡住无法搜刮
    const lootWins = best && (best.dot >= 0.5 || best.horiz < 1.6 || !bestDoorOrSwitch)
    if (bestDoorOrSwitch && !lootWins) {
      const { kind, id, text } = bestDoorOrSwitch
      return { kind, id, text }
    }
    if (best) {
      const arch = getLootArchetype(best.c.archetypeId)
      const label = best.c.corpseOfId ? '阵亡者遗体' : arch.name
      const n = best.c.grid.items.length
      const keyId = best.c.lockedByKeyId ?? arch.lockedByKeyId
      const lockTag = keyId && countInLoadout(st.player.loadout, keyId) === 0 ? ` · 需 ${getItemDef(keyId).name}` : ''
      const searchTag = !best.c.searchDone && arch.searchSec >= 5 ? ` · 长搜 ${arch.searchSec}s` : ''
      void eyePos
      return { kind: 'loot', id: best.c.sourceId, text: `搜刮 ${label}${searchTag}${lockTag}${n > 0 ? `（${n} 项物品）` : '（已空）'}` }
    }
    return null
  }

  private onResize(): void {
    this.landscapeGuard?.refresh()
    this.camera.aspect = window.innerWidth / window.innerHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.vm.onResize(window.innerWidth / window.innerHeight)
    this.touch?.syncVisible()
  }

  // ─── 自动化与调试接口 ─────────────────────────────────────────────────
  private installDebugApi(): void {
    const api: GrayZoneDebugApi = {
      ready: true,
      getState: () => this.state,
      getProfile: () => this.profile,
      getPerfInfo: () => ({
        calls: this.worldCalls,
        triangles: this.worldTriangles,
        programs: this.renderer.info.programs?.length ?? 0,
        dpr: this.curDpr,
        geometries: this.renderer.info.memory.geometries,
      }),      startRaid: (spawnIndex = 0, seed?: string) => this.startRaid(spawnIndex, seed),
      teleport: (x, y, z) => {
        if (!this.pw || !this.state) return
        this.pw.teleportCharacter('player', [x, y, z])
        this.pw.commitStep(FIXED_DT)
        this.state.player.position = this.pw.getFeet('player')
        this.teleportDirty = true
      },
      lookAt: (x, y, z) => {
        if (!this.state || !this.pw) return
        const feet = this.pw.getFeet('player')
        const eyeY = feet[1] + (this.crouching ? 1.06 : 1.62)
        const dx = x - feet[0]
        const dy = y - eyeY
        const dz = z - feet[2]
        this.yaw = Math.atan2(-dx, -dz)
        this.pitch = Math.max(-1.48, Math.min(1.48, Math.atan2(dy, Math.hypot(dx, dz))))
        this.state.player.yaw = this.yaw
        this.state.player.pitch = this.pitch
      },
      look: (yaw, pitch) => {
        this.yaw = yaw
        this.pitch = Math.max(-1.48, Math.min(1.48, pitch))
      },
      command: (cmd) => this.runCommandsNow([cmd]),
      stepTicks: (n, cmdsOnFirst) => {
        for (let i = 0; i < n; i++) {
          if (!this.state || this.state.status !== 'active') break
          this.fixedTick(i === 0 && cmdsOnFirst ? cmdsOnFirst : [])
        }
        // 同步推进视模平滑插值（ADS 开镜、后坐衰减），保证纯步进调试时画面状态收敛
        const p = this.state?.player
        if (p && this.state?.status === 'active') {
          for (let i = 0; i < 16; i++) this.vm.update(0.016, p, 75, this.camera, this.timeSec + i * 0.016)
        }
        this.renderFrame(0.016)
      },
      trigger: (held, ads = false) => {
        this.debugTrigger = held
        this.debugAds = ads && held
      },
      openNearestLoot: (sourceId?: string) => {
        if (!this.state || this.state.status !== 'active' || !this.state.player.health.alive) return false
        const st = this.state
        const p = st.player.position
        if (sourceId) {
          const c = st.containers.find((x) => x.sourceId === sourceId)
          if (!c) return false
          const d = Math.hypot(c.position[0] - p[0], c.position[2] - p[2])
          if (d > 4.2 || Math.abs(c.position[1] - p[1]) > 2.6) return false
          this.releaseTrigger()
          this.modals.openLoot(c.sourceId)
          return this.modals.currentKind === 'loot'
        }
        let best: { id: string; d: number } | null = null
        for (const c of st.containers) {
          const d = Math.hypot(c.position[0] - p[0], c.position[2] - p[2])
          if (d < 3.0 && Math.abs(c.position[1] - p[1]) < 2.2 && (!best || d < best.d)) best = { id: c.sourceId, d }
        }
        if (!best) return false
        this.releaseTrigger()
        this.modals.openLoot(best.id)
        return this.modals.currentKind === 'loot'
      },
      startSearch: (sourceId) => this.runCommandsNow([{ type: 'startSearch', sourceId }]),
      cancelSearch: () => this.runCommandsNow([{ type: 'cancelSearch' }]),
      closeModal: () => this.modals.close(),
      takeAllInOpen: () => {
        const sid = this.modals.openSourceId
        if (sid) this.runCommandsNow([{ type: 'takeAllFromContainer', sourceId: sid }])
      },
      listContainers: () => (this.state ? this.state.containers.map((c) => ({ sourceId: c.sourceId, position: [...c.position] as Vec3, itemCount: c.grid.items.length, archetypeId: c.archetypeId })) : []),
      listBots: () => (this.state ? this.state.bots.map((b) => ({ id: b.id, position: [...b.position] as Vec3, alive: b.health.alive, name: b.name })) : []),
      listExtractions: () => (this.state ? this.state.extractions.map((z) => ({ id: z.id, name: z.name, active: z.active, playerInside: z.playerInside, countdownSec: z.countdownSec, position: [...z.position] as Vec3 })) : []),
      setAds: (ads) => {
        this.rightMouseDown = ads
        if (this.state) this.state.player.ads = ads
      },
      lineOfSight: (from, to) => this.pw?.hasLineOfSight(from, to) ?? false,
      summaryOpen: () => Boolean(document.querySelector('[data-testid="summary-screen"]')),
      setTouchMode: (enabled) => {
        this.touchForced = enabled
        this.landscapeGuard.refresh()
        this.touch?.syncVisible()
      },
    }
    window.__GRAY_ZONE__ = api
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('gl') as HTMLCanvasElement
  const uiRoot = document.getElementById('ui-root') as HTMLElement
  const app = new GrayZoneApp(canvas, uiRoot)
  await app.init()
}

void bootstrap()
