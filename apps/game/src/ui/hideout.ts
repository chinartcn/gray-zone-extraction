/**
 * 主页（Lobby）：按 r.zip 示例视觉体系重构，统一深绿荧光骨架、右下角固定 CTA。
 * 顶栏 10 图标与底部标签进入大厅 / 地图选择 / 快捷配装 / 个人主页 / 勋章 / 名片 / CAT 干员 / 段位；
 * 仓库网格、交易行与共用设置面板仍为独立弹窗，保留全部 E2E testid。
 */
import { autoKitFromStash, type ProfileData } from '@gray-zone/raid'
import { StashOverlay } from './stashOverlay'
import { TraderOverlay } from './traderOverlay'
import { SettingsPanel, type SettingsPanelHost, type SettingsTab } from './settingsPanel'
import type { StashGridKey } from './grid/gridOps'
import { loadMeta, saveMeta, syncMetaWithProfile, type MetaState } from './meta/metaStore'
import { handleMetaPageClick, renderMetaPage, type MetaPage, type MetaPageContext } from './meta/pages'

export interface HideoutHost {
  getProfile: () => ProfileData
  setProfile: (p: ProfileData, reason?: string) => void
  onStartRaid: (spawnIndex: number, seed?: string) => void
  onResetSave: () => void
  notify: (msg: string, bad?: boolean) => void
  spawns: { name: string; position: [number, number, number] }[]
}

export class HideoutScreen {
  readonly root: HTMLElement
  private stash: StashOverlay
  private trader: TraderOverlay
  private settingsEl: HTMLDivElement
  private settingsPanel = new SettingsPanel()
  private spawnIndex = 0
  private selectedMapId = 'old_port'
  private page: MetaPage = 'lobby'
  private meta: MetaState = loadMeta()
  private visible = false
  private settingsOpen = false
  private nakedConfirmUntil = 0

  constructor(container: HTMLElement, private host: HideoutHost) {
    this.root = document.createElement('div')
    this.root.className = 'lobby gz2d'
    this.root.dataset['testid'] = 'hideout'
    this.root.style.display = 'none'
    container.appendChild(this.root)

    this.stash = new StashOverlay(container, {
      getProfile: () => this.host.getProfile(),
      setProfile: (p) => this.applyProfile(p),
      notify: (m, b) => this.host.notify(m, b),
      onClose: () => this.render(),
      onOpenTrader: () => this.openTrader(),
    })

    this.trader = new TraderOverlay(container, {
      getProfile: () => this.host.getProfile(),
      setProfile: (p) => this.applyProfile(p),
      notify: (m, b) => this.host.notify(m, b),
      onClose: () => this.render(),
    })

    this.settingsEl = document.createElement('div')
    this.settingsEl.className = 'gz-modal-mask gz2d'
    this.settingsEl.dataset['testid'] = 'settings-modal'
    this.settingsEl.style.display = 'none'
    container.appendChild(this.settingsEl)
    this.settingsEl.addEventListener('click', this.onSettingsClick)
    this.settingsEl.addEventListener('input', (ev) => {
      if (this.settingsOpen) this.settingsPanel.handleInput(ev.target as HTMLElement, this.settingsHost())
    })
    window.addEventListener('mousedown', (e) => {
      if (!this.visible || !this.settingsOpen) return
      if (this.settingsPanel.handleMouseDown(e, this.settingsHost())) this.renderSettingsModal()
    }, true)

    this.root.addEventListener('click', this.onRootClick)
    window.addEventListener('keydown', this.onKeyDown, true)
  }

  show(): void {
    this.visible = true
    this.meta = syncMetaWithProfile(this.meta, this.host.getProfile()).state
    this.root.style.display = ''
    this.render()
  }

  hide(): void {
    this.visible = false
    this.stash.close()
    this.trader.close()
    this.closeSettings()
    this.root.style.display = 'none'
  }

  render(): void {
    this.meta = syncMetaWithProfile(this.meta, this.host.getProfile()).state
    this.root.innerHTML = renderMetaPage(this.page, this.metaPageContext())
  }

  setPage(page: MetaPage): void {
    this.page = page
    this.render()
  }

  private applyProfile(p: ProfileData): void {
    this.host.setProfile(p)
    this.render()
  }

  private metaPageContext(): MetaPageContext {
    return {
      getProfile: () => this.host.getProfile(),
      setProfile: (p) => this.applyProfile(p),
      getMeta: () => this.meta,
      setMeta: (m) => { this.meta = m; saveMeta(m); this.render() },
      notify: (msg, bad) => this.host.notify(msg, bad),
      openStash: () => this.openStash(),
      openTrader: () => this.openTrader(),
      openSettings: (tab) => this.openSettingsModal(tab === 'keybinds' ? 'controls' : 'controls'),
      autoKit: () => {
        const r = autoKitFromStash(this.host.getProfile())
        this.applyProfile(r.profile)
        this.host.notify(r.message)
      },
      startRaid: () => this.launchRaid(),
      spawns: this.host.spawns,
      selectedMapId: this.selectedMapId,
      setSelectedMapId: (id) => { this.selectedMapId = id; this.render() },
      spawnIndex: this.spawnIndex,
      setSpawnIndex: (i) => { this.spawnIndex = i; this.render() },
      setPage: (p) => this.setPage(p),
    }
  }

  private openStash(focus?: { key: StashGridKey; uid: string }): void {
    if (!this.visible) return
    this.trader.close()
    this.closeSettings()
    this.stash.open(focus)
  }

  private openTrader(): void {
    if (!this.visible) return
    this.stash.close()
    this.closeSettings()
    this.trader.open()
  }

  private settingsHost(): SettingsPanelHost {
    return {
      inRaid: false,
      onClose: () => this.closeSettings(),
      onResetSave: () => {
        this.stash.close()
        this.trader.close()
        this.host.onResetSave()
      },
    }
  }

  private openSettingsModal(tab: SettingsTab = 'controls'): void {
    if (!this.visible) return
    this.settingsOpen = true
    this.settingsPanel.tab = tab
    this.settingsPanel.rebinding = null
    this.settingsPanel.notice = ''
    this.renderSettingsModal()
    this.settingsEl.style.display = ''
  }

  private closeSettings(): void {
    this.settingsOpen = false
    this.settingsPanel.rebinding = null
    this.settingsEl.style.display = 'none'
  }

  private renderSettingsModal(): void {
    this.settingsEl.innerHTML = this.settingsPanel.render(this.settingsHost())
  }

  private onRootClick = (e: MouseEvent): void => {
    if (!this.visible) return
    const t = e.target as HTMLElement | null
    if (!t) return
    handleMetaPageClick(t, this.page, this.metaPageContext())
  }

  private launchRaid(): void {
    const lo = this.host.getProfile().loadout
    if (!lo.primary && Date.now() > this.nakedConfirmUntil) {
      this.nakedConfirmUntil = Date.now() + 3000
      this.host.notify('⚠ 未装备主武器！3 秒内再次点击确认裸装进图', true)
      return
    }
    this.nakedConfirmUntil = 0
    const btn = this.root.querySelector('.rf-cta')
    btn?.classList.add('launching')
    this.stash.close()
    this.trader.close()
    this.closeSettings()
    this.host.onStartRaid(this.spawnIndex)
  }

  private onSettingsClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement | null
    if (!t) return
    if (t === this.settingsEl) {
      this.closeSettings()
      return
    }
    if (this.settingsPanel.handleClick(t, this.settingsHost())) this.renderSettingsModal()
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.visible || !this.settingsOpen) return
    if (this.settingsPanel.handleKeyDown(e, this.settingsHost())) {
      this.renderSettingsModal()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.closeSettings()
    }
  }
}
