import type { RaidState } from '@gray-zone/raid'
import { tryGetItemDef } from '@gray-zone/items'
import { drawCompassCanvas, drawMapCanvas } from '../world/mapCanvas'
import type { MapDefinition } from '../world/mapLayout'
import { esc, quickMedMap, renderHealthPanel, reserveAmmoText, fireModeName } from './format'
import { isCompactHealth, onHudSettingsChange } from './hudSettings'
import { getSettings, keyLabel, onSettingsChange, type KeyAction } from './settingsStore'

export interface PromptInfo {
  key: string
  text: string
}

export interface HudSearchInfo {
  name: string
  remainingSec: number
  totalSec: number
  noiseRadius: number
}

export interface HudFrameInfo {
  spreadPx: number
  ads: boolean
  prompt: PromptInfo | null
  targetInfo: { name: string; hpRatio: number } | null
  pointerLocked: boolean
  interactionLocked: boolean
  search: HudSearchInfo | null
}

export class RaidHud {
  readonly root: HTMLElement
  private compass: HTMLCanvasElement
  private timerEl: HTMLElement
  private minimap: HTMLCanvasElement
  private killfeedEl: HTMLElement
  private healthEl: HTMLElement
  private weaponEl: HTMLElement
  private crosshairEl: HTMLElement
  private hitmarkerEl: HTMLElement
  private vignetteEl: HTMLElement
  private dmgArrowEl: HTMLElement
  private promptEl: HTMLElement
  private targetEl: HTMLElement
  private extractEl: HTMLElement
  private pointerHintEl: HTMLElement
  private searchEl: HTMLElement

  private hitTimer = 0
  private killHit = false
  private armorHit = false
  private vignetteTimer = 0
  private dmgAngleRad = 0
  private dmgAngleTimer = 0
  private lastHealthKey = ''
  private lastWeaponKey = ''
  private lastFeedKey = ''
  private lastExtractBeepSec = -1
  private tipsEl: HTMLElement

  private offSettingsChange: () => void
  private offGameSettingsChange: () => void

  onExtractBeep?: (remain: number) => void
  onSwitchSlot?: (slot: 'primary' | 'secondary') => void
  onOpenSettings?: () => void

  constructor(parent: HTMLElement, private map: MapDefinition) {
    this.root = document.createElement('div')
    this.root.className = 'hud'
    this.root.dataset.testid = 'hud'
    this.root.innerHTML = `
      <div class="compass-wrap">
        <canvas class="compass-canvas" width="420" height="34"></canvas>
        <div class="raid-timer">25:00</div>
      </div>
      <div class="minimap-box"><canvas class="minimap-cv" width="160" height="160"></canvas><div class="minimap-label"><span>旧港区 · [M]</span></div></div>
      <button type="button" class="hud-settings-btn" data-act="hud-settings" data-testid="hud-settings-btn" title="设置" aria-label="设置">⚙ 设置</button>
      <div class="killfeed"></div>
      <div class="hud-vitals"></div>
      <div class="hud-weapon"></div>
      <div class="crosshair">
        <div class="ch-line ch-t"></div><div class="ch-line ch-b"></div><div class="ch-line ch-l"></div><div class="ch-line ch-r"></div>
      </div>
      <div class="hitmarker"></div>
      <div class="dmg-vignette"></div>
      <div class="dmg-arrow"></div>
      <div class="target-info"><div class="t-name"></div><div class="t-bar"><div></div></div></div>
      <div class="prompt-box"></div>
      <div class="search-progress" data-testid="search-progress">
        <svg class="search-ring" viewBox="0 0 64 64" width="64" height="64">
          <circle class="ring-bg" cx="32" cy="32" r="27"></circle>
          <circle class="ring-fill" cx="32" cy="32" r="27"></circle>
        </svg>
        <div class="sp-info"><div class="sp-title"></div><div class="sp-timer"></div><div class="sp-noise"></div></div>
      </div>
      <div class="extract-banner"><h3></h3><div class="ex-time"></div><div class="ex-sub"></div></div>
      <div class="pointer-hint">点击画面锁定鼠标视角 · 若未锁定可按方向键 ← → 转向</div>
      <div class="hud-bottom-tips"></div>
    `
    parent.appendChild(this.root)
    this.compass = this.root.querySelector('.compass-canvas')!
    this.timerEl = this.root.querySelector('.raid-timer')!
    this.minimap = this.root.querySelector('.minimap-cv')!
    this.killfeedEl = this.root.querySelector('.killfeed')!
    this.healthEl = this.root.querySelector('.hud-vitals')!
    this.weaponEl = this.root.querySelector('.hud-weapon')!
    this.crosshairEl = this.root.querySelector('.crosshair')!
    this.hitmarkerEl = this.root.querySelector('.hitmarker')!
    this.vignetteEl = this.root.querySelector('.dmg-vignette')!
    this.dmgArrowEl = this.root.querySelector('.dmg-arrow')!
    this.promptEl = this.root.querySelector('.prompt-box')!
    this.targetEl = this.root.querySelector('.target-info')!
    this.extractEl = this.root.querySelector('.extract-banner')!
    this.pointerHintEl = this.root.querySelector('.pointer-hint')!
    this.searchEl = this.root.querySelector('.search-progress')!
    this.tipsEl = this.root.querySelector('.hud-bottom-tips')!
    this.offSettingsChange = onHudSettingsChange(() => { this.lastHealthKey = '' })
    this.offGameSettingsChange = onSettingsChange(() => {
      this.lastHealthKey = ''
      this.lastWeaponKey = ''
    })
    this.root.addEventListener('click', (ev) => {
      const t = (ev.target as HTMLElement | null)?.closest('button') as HTMLElement | null
      if (!t) return
      ev.stopPropagation()
      const slot = t.dataset['wslot']
      if (slot === 'primary' || slot === 'secondary') {
        this.onSwitchSlot?.(slot)
        return
      }
      if (t.dataset['act'] === 'hud-settings') this.onOpenSettings?.()
    })
  }

  triggerHitmarker(kill: boolean, penetrated: boolean): void {
    this.hitTimer = kill ? 0.32 : 0.18
    this.killHit = kill
    this.armorHit = !kill && !penetrated
  }

  triggerDamage(fromPos: [number, number, number], playerPos: [number, number, number], playerYaw: number): void {
    this.vignetteTimer = 0.45
    // 方向角：与玩家视线方向的相对偏角
    const dx = fromPos[0] - playerPos[0]
    const dz = fromPos[2] - playerPos[2]
    const worldAngle = Math.atan2(dx, -dz) // 北为 0，东为正
    const playerBearing = -playerYaw
    this.dmgAngleRad = worldAngle - playerBearing
    this.dmgAngleTimer = 1.3
  }

  update(dt: number, state: RaidState, info: HudFrameInfo): void {
    drawCompassCanvas(this.compass, state.player.yaw)
    const remain = Math.max(0, state.durationSec - state.elapsedSec)
    const mm = Math.floor(remain / 60)
    const ss = Math.floor(remain % 60)
    this.timerEl.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')} 剩余`
    this.timerEl.classList.toggle('warn', remain < 180)

    // 小地图（每帧轻量绘制即可）
    drawMapCanvas(this.minimap, this.map, {
      playerPos: state.player.position,
      playerYaw: state.player.yaw,
      extractions: state.extractions,
      doors: state.doors,
      switches: state.switches,
    }, { full: false, metersSpan: 125 })

    // 击杀播报
    const recentFeed = state.killFeed.slice(-6)
    const feedKey = recentFeed.map((f) => `${f.tick}:${f.victimName}`).join('|')
    if (feedKey !== this.lastFeedKey) {
      this.lastFeedKey = feedKey
      this.killfeedEl.innerHTML = recentFeed
        .map((f) => `<div class="kf-item"><span class="${f.killerName === '你' ? 'me' : ''}">${esc(f.killerName)}</span> ▸ ${esc(f.victimName)}</div>`)
        .join('')
    }

    // 生命面板（状态或简略开关变化时才重建）
    const compactHp = isCompactHealth()
    const hpKey = `${compactHp ? 1 : 0}|` + JSON.stringify(state.player.health)
    if (hpKey !== this.lastHealthKey) {
      this.lastHealthKey = hpKey
      this.healthEl.classList.toggle('compact', compactHp)
      this.healthEl.innerHTML = renderHealthPanel(state.player.health, state.player.stamina, state.elapsedSec, compactHp)
    }

    // 武器面板（学 2D 版：底部居中两个简略武器格 + 体力条）
    const p = state.player
    const qm = quickMedMap(p.loadout)
    const progressActive = p.reloadTimerSec > 0 || p.medUse !== null
    const progressRatio = p.reloadTimerSec > 0 && p.reloadTotalSec > 0
      ? 1 - p.reloadTimerSec / p.reloadTotalSec
      : p.medUse && p.medUse.totalSec > 0
        ? 1 - p.medUse.remainingSec / p.medUse.totalSec
        : 0
    const progText = p.reloadTimerSec > 0 ? '换弹中' : p.medUse ? '治疗中' : ''
    const slotInfo = (slot: 'primary' | 'secondary', keyLabel: string) => {
      const it = p.loadout[slot]
      const def = it ? tryGetItemDef(it.itemId) : undefined
      const w = def?.weapon
      const calibre = w?.calibre
      const reserve = calibre ? Number(reserveAmmoText(p.loadout, calibre)) : 0
      const mag = w?.magazine ?? 1
      const ammoNow = it?.ammoLoaded ?? 0
      const tone = it && w ? (ammoNow <= mag * 0.2 ? ' crit' : ammoNow <= mag * 0.4 ? ' low' : '') : ''
      const ammoDef = it?.ammoItemId ? tryGetItemDef(it.ammoItemId) : undefined
      const ammoLabel = ammoDef?.ammo ? ammoDef.name.replace(/\s*弹$/, '') : calibre ?? ''
      const tag = w ? `${ammoLabel} · ${fireModeName(w.fireMode)}` : slot === 'primary' ? '未装备主武器' : '未装备副武器'
      const ammoHtml = it && w
        ? `${ammoNow}<span class="ws-sep">/</span>${reserve}`
        : '—'
      return {
        key: `${it?.itemId ?? ''}|${it?.ammoLoaded ?? ''}|${it?.ammoItemId ?? ''}|${reserve}`,
        html: `<button type="button" class="w-card ${p.activeSlot === slot ? 'active' : ''}${it && w ? '' : ' empty'}" data-wslot="${slot}" title="${esc(def?.name ?? (slot === 'primary' ? '主武器' : '副武器'))}（点击切换）">
          <span class="w-row"><span class="ws-key">${keyLabel}</span><span class="ws-name">${esc(def?.name ?? '空')}</span><span class="ws-ammo${tone}">${ammoHtml}</span></span>
          <span class="ws-tag">${esc(tag)}</span>
        </button>`,
      }
    }
    const s1 = slotInfo('primary', keyLabel('slot1'))
    const s2 = slotInfo('secondary', keyLabel('slot2'))
    const medActions: readonly KeyAction[] = ['med4', 'med5', 'med6', 'med7']
    const medKeys = medActions.map((a) => keyLabel(a))
    const wKey = `${keyLabel('slot1')}|${keyLabel('slot2')}|${medKeys.join(',')}|${s1.key}|${s2.key}|${p.activeSlot}|${progressActive ? progressRatio.toFixed(2) : 0}|${progText}|${Object.values(qm).map((q) => q?.uid ?? '').join(',')}`
    if (wKey !== this.lastWeaponKey) {
      this.lastWeaponKey = wKey
      this.weaponEl.innerHTML = `
        ${progressActive ? `<div class="w-prog"><div class="w-prog-fill" style="width:${(progressRatio * 100).toFixed(1)}%"></div><span>${progText}</span></div>` : ''}
        <div class="hud-stamina"><span class="hs-label">体力</span><div class="hs-track"><div class="hs-fill" style="width:${Math.max(0, Math.min(100, state.player.stamina)).toFixed(1)}%"></div></div><span class="hs-num">${Math.round(state.player.stamina)}</span></div>
        <div class="w-cards">${s1.html}${s2.html}</div>
        <div class="quick-meds">
          ${medKeys.map((k) => `<div class="qm ${qm[k] ? '' : 'empty'}" data-medkey="${k}">[${k}] ${qm[k] ? esc(qm[k]!.name.slice(0, 5)) : '无'}</div>`).join('')}
        </div>
      `
    } else {
      // 体力条平滑刷新，不触发整个武器面板重建
      const fill = this.weaponEl.querySelector<HTMLElement>('.hs-fill')
      const num = this.weaponEl.querySelector<HTMLElement>('.hs-num')
      if (fill) fill.style.width = `${Math.max(0, Math.min(100, state.player.stamina)).toFixed(1)}%`
      if (num) num.textContent = String(Math.round(state.player.stamina))
    }

    // 设置项：底部提示、准星显隐与动态键位码
    const cfg = getSettings()
    const tips = `${keyLabel('forward')}${keyLabel('left')}${keyLabel('back')}${keyLabel('right')} 移动 · ${keyLabel('sprint')} 冲刺 · ${keyLabel('crouch')} 蹲伏 · ${keyLabel('jump')} 跳跃 · ${keyLabel('ads')} 机瞄 · ${keyLabel('reload')} 换弹 · ${keyLabel('medWheel')} 药品轮盘 · ${keyLabel('interact')} 搜刮 · ${keyLabel('inventory')} 背包 · ${keyLabel('map')} 地图`
    if (this.tipsEl.textContent !== tips) this.tipsEl.textContent = tips
    this.tipsEl.style.display = cfg.showHudTips ? '' : 'none'
    this.crosshairEl.style.display = cfg.showCrosshair ? '' : 'none'

    // 准星
    this.crosshairEl.classList.toggle('ads', info.ads)
    const gap = Math.max(4, Math.round(info.spreadPx))
    const setLine = (cls: string, x: number, y: number, w: number, h: number) => {
      const el = this.root.querySelector(cls) as HTMLElement
      el.style.left = `${x}px`
      el.style.top = `${y}px`
      el.style.width = `${w}px`
      el.style.height = `${h}px`
    }
    setLine('.ch-t', -1, -gap - 8, 2, 8)
    setLine('.ch-b', -1, gap, 2, 8)
    setLine('.ch-l', -gap - 8, -1, 8, 2)
    setLine('.ch-r', gap, -1, 8, 2)

    // 命中反馈
    if (this.hitTimer > 0) {
      this.hitTimer -= dt
      this.hitmarkerEl.style.opacity = String(Math.min(1, this.hitTimer * 6))
      this.hitmarkerEl.classList.toggle('kill', this.killHit)
      this.hitmarkerEl.classList.toggle('armor', this.armorHit)
    } else {
      this.hitmarkerEl.style.opacity = '0'
    }

    if (this.vignetteTimer > 0) {
      this.vignetteTimer -= dt
      this.vignetteEl.style.boxShadow = `inset 0 0 130px rgba(205,25,25,${Math.min(0.65, this.vignetteTimer * 1.4)})`
    } else {
      this.vignetteEl.style.boxShadow = 'inset 0 0 120px rgba(200,20,20,0)'
    }
    if (this.dmgAngleTimer > 0) {
      this.dmgAngleTimer -= dt
      this.dmgArrowEl.style.opacity = String(Math.min(1, this.dmgAngleTimer))
      this.dmgArrowEl.style.transform = `rotate(${this.dmgAngleRad}rad)`
    } else {
      this.dmgArrowEl.style.opacity = '0'
    }

    // 交互提示
    if (info.prompt && !info.interactionLocked) {
      this.promptEl.style.display = 'block'
      this.promptEl.innerHTML = `<kbd>${esc(info.prompt.key)}</kbd>${esc(info.prompt.text)}`
    } else {
      this.promptEl.style.display = 'none'
    }

    // 长搜进度环 + 剩余秒数 + 声纹提示
    if (info.search) {
      const s = info.search
      const ratio = s.totalSec > 0 ? Math.max(0, Math.min(1, 1 - s.remainingSec / s.totalSec)) : 1
      const circ = 2 * Math.PI * 27
      this.searchEl.style.display = 'flex'
      this.searchEl.querySelector<SVGCircleElement>('.ring-fill')!.style.strokeDasharray = `${circ.toFixed(2)}`
      this.searchEl.querySelector<SVGCircleElement>('.ring-fill')!.style.strokeDashoffset = `${(circ * (1 - ratio)).toFixed(2)}`
      this.searchEl.querySelector('.sp-title')!.textContent = `搜刮中 · ${s.name}`
      this.searchEl.querySelector('.sp-timer')!.textContent = `${s.remainingSec.toFixed(1)}s · ${Math.round(ratio * 100)}%`
      const noise = this.searchEl.querySelector('.sp-noise')!
      noise.textContent = s.noiseRadius >= 14
        ? `⚠ 声纹 ${s.noiseRadius}m：动静很大，附近 AI 会赶来查看`
        : `声纹 ${s.noiseRadius}m · [${keyLabel('interact')}] 取消搜索`
      noise.classList.toggle('loud', s.noiseRadius >= 14)
    } else {
      this.searchEl.style.display = 'none'
    }

    // 瞄准目标信息
    if (info.targetInfo && !info.interactionLocked) {
      this.targetEl.style.display = 'block'
      this.targetEl.querySelector('.t-name')!.textContent = info.targetInfo.name
      const bar = this.targetEl.querySelector('.t-bar > div') as HTMLElement
      bar.style.width = `${Math.max(0, info.targetInfo.hpRatio * 100).toFixed(0)}%`
    } else {
      this.targetEl.style.display = 'none'
    }

    // 撤离横幅
    const exActive = state.extractions.find((z) => z.playerInside && z.active)
    if (exActive) {
      this.extractEl.style.display = 'block'
      this.extractEl.querySelector('h3')!.textContent = `正在撤离 · ${exActive.name}`
      this.extractEl.querySelector('.ex-time')!.textContent = `${exActive.countdownSec.toFixed(1)} 秒`
      this.extractEl.querySelector('.ex-sub')!.textContent = '请留在绿色撤离圈内，倒计时结束后将携带物资离场'
      if (exActive.countdownSec < 5.5 && Math.floor(exActive.countdownSec) !== this.lastExtractBeepSec) {
        this.lastExtractBeepSec = Math.floor(exActive.countdownSec)
        this.onExtractBeep?.(exActive.countdownSec)
      }
    } else {
      this.extractEl.style.display = 'none'
    }

    // 指针锁定提示（开局 8 秒未锁定才显示，超时自动隐藏）
    this.pointerHintEl.style.display = !info.pointerLocked && !info.interactionLocked && !info.ads && state.elapsedSec < 8 ? 'block' : 'none'
  }

  destroy(): void {
    this.offSettingsChange()
    this.offGameSettingsChange()
    this.root.remove()
  }
}
