/**
 * 主页（Lobby）：严格按 2D 版 Lobby.svelte 骨架移植。
 * - TopBar：品牌 + 金币/行动/撤离统计 + 设置按钮
 * - 三栏 .middle（230px / 1fr / 270px）：
 *   - LeftPanel：作战记录、资产、操作提示
 *   - CenterPanel：地图选择（MapCard）→ 当前配装摘要（6 个 .gear-slot，点击进仓库）→ 大号 .launch 开始行动
 *   - RightPanel：部署点选择与地图简报（无仓库网格/商人列表）
 * - BottomBar：仓库 / 背包 / 交易行 / 一键配装 / 设置
 * 仓库网格（拖拽/旋转/拆分/整理/合并/多选）全部收进独立的 StashOverlay；买卖收进 TraderOverlay。
 */
import { getItemDef, tryGetItemDef } from '@gray-zone/items'
import type { EquipSlot, GridItem } from '@gray-zone/inventory'
import { MAP_LIST, type MapMeta } from '@gray-zone/maps'
import { autoKitFromStash, type ProfileData } from '@gray-zone/raid'
import { escHtml } from './grid/gridComponents'
import { fullName } from './grid/itemMeta'
import { StashOverlay } from './stashOverlay'
import { TraderOverlay } from './traderOverlay'
import { compactHealthSettingHtml, getHudSettings, setCompactHealth } from './hudSettings'
import type { StashGridKey } from './grid/gridOps'

export interface HideoutHost {
  getProfile: () => ProfileData
  setProfile: (p: ProfileData, reason?: string) => void
  onStartRaid: (spawnIndex: number, seed?: string) => void
  onResetSave: () => void
  notify: (msg: string, bad?: boolean) => void
  spawns: { name: string; position: [number, number, number] }[]
}

const GEAR_SUMMARY: { key: EquipSlot | 'secure'; label: string }[] = [
  { key: 'primary', label: '主武器' },
  { key: 'secondary', label: '副武器' },
  { key: 'armor', label: '防弹衣' },
  { key: 'helmet', label: '头盔' },
  { key: 'backpack', label: '背包' },
  { key: 'secure', label: '安全箱' },
]

export class HideoutScreen {
  readonly root: HTMLElement
  private stash: StashOverlay
  private trader: TraderOverlay
  private settingsEl: HTMLDivElement
  private spawnIndex = 0
  private selectedMapId = MAP_LIST.find((m) => m.playable)?.id ?? MAP_LIST[0]?.id ?? ''
  private visible = false
  private settingsOpen = false
  private resetConfirmUntil = 0
  /** 与 2D CenterPanel.svelte 一致：无主武器时 3 秒内二次确认才放行 */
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
      onClose: () => { this.renderLobbyDynamic() },
      onOpenTrader: () => { this.openTrader() },
    })

    this.trader = new TraderOverlay(container, {
      getProfile: () => this.host.getProfile(),
      setProfile: (p) => this.applyProfile(p),
      notify: (m, b) => this.host.notify(m, b),
      onClose: () => { this.renderLobbyDynamic() },
    })

    this.settingsEl = document.createElement('div')
    this.settingsEl.className = 'gz-modal-mask gz2d'
    this.settingsEl.dataset['testid'] = 'settings-modal'
    this.settingsEl.style.display = 'none'
    container.appendChild(this.settingsEl)
    this.settingsEl.addEventListener('click', this.onSettingsClick)

    this.root.addEventListener('click', this.onRootClick)
    window.addEventListener('keydown', this.onKeyDown, true)
  }

  show(): void {
    this.visible = true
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

  /** 数据层整体刷新（例如重置存档后由 main.ts 调用） */
  render(): void {
    const p = this.host.getProfile()
    this.root.innerHTML = `
      ${this.topBarHtml(p)}
      <div class="middle">
        ${this.leftPanelHtml(p)}
        ${this.centerPanelHtml(p)}
        ${this.rightPanelHtml()}
      </div>
      ${this.bottomBarHtml()}
    `
  }

  private applyProfile(p: ProfileData): void {
    this.host.setProfile(p)
    this.renderLobbyDynamic()
  }

  /** 仅刷新主页统计与配装摘要，保留地图/部署点按钮节点与滚动位置 */
  private renderLobbyDynamic(): void {
    if (!this.visible) return
    const p = this.host.getProfile()
    const top = this.root.querySelector('.topbar')
    if (top) top.outerHTML = this.topBarHtml(p)
    const left = this.root.querySelector('.left-panel')
    if (left) left.outerHTML = this.leftPanelHtml(p)
    const center = this.root.querySelector('.center-panel')
    const centerScroll = center?.scrollTop ?? 0
    if (center) {
      center.outerHTML = this.centerPanelHtml(p)
      const nextCenter = this.root.querySelector('.center-panel')
      if (nextCenter) nextCenter.scrollTop = centerScroll
    }
  }

  private topBarHtml(p: ProfileData): string {
    return `<header class="topbar">
      <div class="brand">
        <span class="brand-mark">▲</span>
        <span class="brand-text">搜 · 打 · 撤</span>
      </div>
      <div class="stats">
        <div class="stat">
          <span class="stat-icon coin">¥</span>
          <span class="stat-value">${p.money.toLocaleString('en-US')}</span>
        </div>
        <div class="stat">
          <span class="stat-icon">行</span>
          <span class="stat-label">行动</span>
          <span class="stat-value">${p.stats.raids}</span>
        </div>
        <div class="stat">
          <span class="stat-icon extract">撤</span>
          <span class="stat-label">撤离</span>
          <span class="stat-value extract-val">${p.stats.extractions}</span>
        </div>
      </div>
      <div class="top-actions">
        <button type="button" class="icon-btn" data-act="open-settings" aria-label="设置" title="设置与操作说明">⚙</button>
      </div>
    </header>`
  }

  private leftPanelHtml(p: ProfileData): string {
    const stashCount = p.stash.items.reduce((s, i) => s + i.count, 0)
    const stashVal = p.stash.items.reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0)
    return `<aside class="left-panel">
      <section class="l-panel">
        <div class="panel-title">作战记录</div>
        <div class="rows">
          <div class="row"><span class="k">行动次数</span><span class="v">${p.stats.raids}</span></div>
          <div class="row"><span class="k">成功撤离</span><span class="v ok">${p.stats.extractions}</span></div>
          <div class="row"><span class="k">击杀总数</span><span class="v">${p.stats.kills}</span></div>
        </div>
      </section>
      <section class="l-panel">
        <div class="panel-title">资产</div>
        <div class="rows">
          <div class="row"><span class="k">金币</span><span class="v coin">₽ ${p.money.toLocaleString('en-US')}</span></div>
          <div class="row"><span class="k">仓库件数</span><span class="v">${stashCount}</span></div>
          <div class="row"><span class="k">仓库估值</span><span class="v">₽ ${stashVal.toLocaleString('en-US')}</span></div>
        </div>
      </section>
      <section class="l-panel">
        <div class="panel-title">仓库操作</div>
        <div class="hint-lines">
          <b>拖动</b> 摆放/换装 · <b>R</b> 旋转<br/>
          <b>双击</b> 快速转移/穿脱<br/>
          <b>点按/右键</b> 操作面板（含拆分）<br/>
          <b>整理</b> 合并散堆并重排<br/>
          <b>多选</b> 批量出售闲置物
        </div>
      </section>
    </aside>`
  }

  private mapCardHtml(m: MapMeta): string {
    const selected = m.id === this.selectedMapId
    const tag = `${m.difficulty}难度 · ${m.zones.length} 大分区`
    return `<button
      type="button"
      class="map-card${m.playable ? '' : ' locked'}${selected ? ' selected' : ''}"
      ${m.playable ? '' : 'disabled'}
      data-map-id="${escHtml(m.id)}"
      data-testid="map-card-${escHtml(m.id)}"
      aria-label="${escHtml(m.name)}"
    >
      <div class="map-head">
        <span class="map-name">${escHtml(m.name)}</span>
        ${!m.playable ? '<span class="lock">🔒</span>' : `<span class="map-diff">${escHtml(m.difficulty)}</span>`}
      </div>
      <div class="map-desc">${escHtml(m.subtitle)}</div>
      <div class="map-tag">${escHtml(tag)}</div>
      ${selected ? '<div class="map-check">✓ 当前</div>' : ''}
    </button>`
  }

  private gearSlotSummaryHtml(p: ProfileData, key: EquipSlot | 'secure', label: string): string {
    const lo = p.loadout
    if (key === 'secure') {
      const n = lo.secure.items.reduce((s, i) => s + i.count, 0)
      return `<button type="button" class="gear-slot${n === 0 ? ' empty' : ''}" data-gear-open="secure">
        <span class="gear-label">${escHtml(label)} <span>›</span></span>
        <span class="gear-name">${n > 0 ? `${n} 件保管中` : '空'}</span>
        <span class="gear-sub">${lo.secure.width}×${lo.secure.height} 阵亡不掉落</span>
      </button>`
    }
    const item: GridItem | null = lo[key]
    const warn = key === 'primary' && !item
    const def = item ? tryGetItemDef(item.itemId) : null
    let sub = ''
    if (item && def) {
      if (item.ammoLoaded !== undefined) sub = `膛内 ${item.ammoLoaded} 发`
      else if (item.durability !== undefined && def.protection) sub = `耐久 ${Math.round(item.durability)}/${def.protection.maxDurability}`
      else if (key === 'backpack') sub = `${lo.bag.width}×${lo.bag.height} 容量`
    }
    return `<button type="button" class="gear-slot${item ? '' : ' empty'}${warn ? ' warn-empty' : ''}" data-gear-open="${key}" ${item ? `data-gear-uid="${escHtml(item.uid)}"` : ''}>
      <span class="gear-label">${escHtml(label)} <span>›</span></span>
      <span class="gear-name">${item ? escHtml(fullName(item.itemId)) : '未装备'}</span>
      ${sub ? `<span class="gear-sub">${escHtml(sub)}</span>` : ''}
    </button>`
  }

  private centerPanelHtml(p: ProfileData): string {
    const lo = p.loadout
    return `<main class="center-panel">
      <section class="section">
        <div class="section-title">地图选择</div>
        <div class="map-grid">
          ${MAP_LIST.map((m) => this.mapCardHtml(m)).join('')}
        </div>
      </section>
      <section class="section">
        <div class="section-title">
          当前配装
          ${!lo.primary ? '<span class="gear-warn">⚠ 未装备主武器</span>' : ''}
        </div>
        <div class="gear-grid">
          ${GEAR_SUMMARY.map((g) => this.gearSlotSummaryHtml(p, g.key, g.label)).join('')}
        </div>
      </section>
      <button type="button" class="launch" data-testid="start-raid-btn" aria-label="开始行动">
        <span class="launch-icon">▶</span>
        <span class="launch-text">开始行动</span>
      </button>
    </main>`
  }

  private rightPanelHtml(): string {
    const curMap = MAP_LIST.find((m) => m.id === this.selectedMapId) ?? MAP_LIST[0]
    const spawnsHtml = this.host.spawns.map((s, i) => `<button type="button" class="spawn-item${i === this.spawnIndex ? ' active' : ''}" data-act="pick-spawn" data-spawn-idx="${i}" data-testid="spawn-btn-${i}">
      <span class="spawn-dot"></span><span>${escHtml(s.name || `部署点 ${i + 1}`)}</span>
    </button>`).join('')
    return `<aside class="right-panel">
      <section class="l-panel">
        <div class="panel-title">部署点选择</div>
        <div class="spawn-list">${spawnsHtml}</div>
      </section>
      ${curMap ? `<section class="l-panel">
        <div class="panel-title">行动简报</div>
        <div class="hint-lines">${escHtml(curMap.positioning)}</div>
        <div class="rows" style="margin-top:8px">
          <div class="row"><span class="k">区域</span><span class="v" style="font-size:11px">${escHtml(curMap.region)}</span></div>
          <div class="row"><span class="k">预计敌情</span><span class="v">约 ${curMap.botCountHint} 人</span></div>
        </div>
      </section>` : ''}
    </aside>`
  }

  private bottomBarHtml(): string {
    return `<footer class="bottombar">
      <button type="button" class="bar-btn accent" data-act="open-stash" data-testid="open-stash-btn">
        <span class="bar-icon">▤</span><span class="bar-label">仓库</span>
      </button>
      <button type="button" class="bar-btn" data-act="open-backpack" data-testid="open-backpack-btn">
        <span class="bar-icon">⊟</span><span class="bar-label">背包</span>
      </button>
      <button type="button" class="bar-btn" data-act="open-trader" data-testid="open-trader-btn">
        <span class="bar-icon">₽</span><span class="bar-label">交易行</span>
      </button>
      <button type="button" class="bar-btn" data-act="auto-kit" data-testid="auto-kit-btn">
        <span class="bar-icon">⚡</span><span class="bar-label">一键配装</span>
      </button>
      <button type="button" class="bar-btn" data-act="open-settings" data-testid="open-settings-btn">
        <span class="bar-icon">⚙</span><span class="bar-label">设置</span>
      </button>
    </footer>`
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

  private openSettingsModal(): void {
    if (!this.visible) return
    this.settingsOpen = true
    this.resetConfirmUntil = 0
    this.renderSettingsModal()
    this.settingsEl.style.display = ''
  }

  private closeSettings(): void {
    this.settingsOpen = false
    this.settingsEl.style.display = 'none'
  }

  private renderSettingsModal(): void {
    const confirmActive = Date.now() < this.resetConfirmUntil
    this.settingsEl.innerHTML = `<div class="gz-modal" role="dialog" aria-label="设置">
      <div class="gm-title">⚙ 设置与操作指南</div>
      <div class="gm-sec">
        <div class="gm-sec-t">界面 / HUD</div>
        <div class="gm-sec-b">${compactHealthSettingHtml()}</div>
      </div>
      <div class="gm-sec">
        <div class="gm-sec-t">仓库 / 网格</div>
        <div class="gm-sec-b">
          · <b>拖动</b>：按住稍候或移动超过 12px 起拖，靠近空格自动吸附<br/>
          · <b>R 键</b>：拖动中旋转物品 · <b>Esc</b>：取消拖动 / 关闭面板<br/>
          · <b>双击</b>：仓库物品快速穿上或放进背包/口袋/保险箱，身上物品快速回仓<br/>
          · <b>单击 / 右键</b>：打开操作面板（装备、转移、出售、<b>拆分</b>、合并散堆）<br/>
          · <b>Shift + 拖动</b>：只拖出一半数量<br/>
          · <b>整理</b>：合并同类散堆并按面积紧凑重排；<b>多选</b>：勾选后批量出售
        </div>
      </div>
      <div class="gm-sec">
        <div class="gm-sec-t">战局操作</div>
        <div class="gm-sec-b">WASD 移动 · Shift 冲刺 · 右键开镜 · Tab 背包/搜刮 · M 地图 · H 治疗（长按呼出药品轮盘）。手机端请横屏游玩。</div>
      </div>
      <div class="gm-actions">
        <button type="button" class="gm-btn danger${confirmActive ? ' confirm' : ''}" data-testid="reset-save-btn">${confirmActive ? '再次点击确认重置存档' : '重置存档'}</button>
        <button type="button" class="gm-btn" data-gm-close>关闭</button>
      </div>
    </div>`
  }

  private onRootClick = (e: MouseEvent): void => {
    if (!this.visible) return
    const t = e.target as HTMLElement | null
    if (!t) return

    const mapBtn = t.closest('[data-map-id]') as HTMLElement | null
    if (mapBtn) {
      const id = mapBtn.dataset['mapId']
      const m = MAP_LIST.find((x) => x.id === id)
      if (!m) return
      if (!m.playable) { this.host.notify(`${m.name} 尚在封锁中，暂未开放`, true); return }
      this.selectedMapId = m.id
      this.render()
      return
    }

    const gearBtn = t.closest('[data-gear-open]') as HTMLElement | null
    if (gearBtn) {
      const key = gearBtn.dataset['gearOpen'] as EquipSlot | 'secure'
      if (key === 'secure') {
        const first = this.host.getProfile().loadout.secure.items[0]
        if (first) this.openStash({ key: 'secure', uid: first.uid })
        else this.openStash()
      } else {
        this.openStash()
      }
      return
    }

    const actEl = t.closest('[data-act]') as HTMLElement | null
    const act = actEl?.dataset['act']

    if (t.closest('.launch')) {
      this.launchRaid()
      return
    }

    if (act === 'pick-spawn') {
      const idx = Number(actEl!.dataset['spawnIdx'])
      if (Number.isFinite(idx) && this.host.spawns[idx]) {
        this.spawnIndex = idx
        const right = this.root.querySelector('.right-panel')
        if (right) right.outerHTML = this.rightPanelHtml()
      }
      return
    }
    if (act === 'open-stash' || act === 'open-backpack') { this.openStash(); return }
    if (act === 'open-trader') { this.openTrader(); return }
    if (act === 'open-settings') { this.openSettingsModal(); return }
    if (act === 'auto-kit') {
      const r = autoKitFromStash(this.host.getProfile())
      this.applyProfile(r.profile)
      this.host.notify(r.message)
    }
  }

  private launchRaid(): void {
    const lo = this.host.getProfile().loadout
    if (!lo.primary && Date.now() > this.nakedConfirmUntil) {
      this.nakedConfirmUntil = Date.now() + 3000
      this.host.notify('⚠ 未装备主武器！3 秒内再次点击确认裸装进图', true)
      return
    }
    this.nakedConfirmUntil = 0
    const btn = this.root.querySelector('.launch')
    btn?.classList.add('launching')
    this.stash.close()
    this.trader.close()
    this.closeSettings()
    this.host.onStartRaid(this.spawnIndex)
  }

  private onSettingsClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement | null
    if (!t) return
    if (t === this.settingsEl || t.closest('[data-gm-close]')) {
      this.closeSettings()
      return
    }
    if (t.closest('[data-act="toggle-compact-health"]')) {
      setCompactHealth(!getHudSettings().compactHealth)
      this.renderSettingsModal()
      return
    }
    if (t.closest('[data-testid="reset-save-btn"]')) {
      if (Date.now() < this.resetConfirmUntil) {
        this.closeSettings()
        this.stash.close()
        this.trader.close()
        this.host.onResetSave()
      } else {
        this.resetConfirmUntil = Date.now() + 3000
        this.renderSettingsModal()
      }
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.visible || !this.settingsOpen || e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.closeSettings()
  }
}
