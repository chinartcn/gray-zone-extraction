/**
 * 局内外共用的设置面板：左侧 6 分类 SVG 图标、右侧设置卡片、底部 4 个 SVG 操作按钮。
 * 键位重绑支持键盘与鼠标按键；分享码为 24 字符压缩串（K1 + 21 动作 + 校验）。
 */
import {
  CODE_TABLE,
  KEYBIND_ACTIONS,
  compactKeyLabel,
  encodeKeybinds,
  getSettings,
  importKeybindShare,
  keyOf,
  resetSettings,
  setKeybind,
  setSetting,
  type GameSettings,
  type KeyAction,
} from './settingsStore'
import { iconSvg, type IconName } from './svgIcons'

export type SettingsTab = 'controls' | 'touch' | 'hud' | 'video' | 'audio' | 'save'

export interface SettingsPanelHost {
  inRaid: boolean
  onClose: () => void
  onResetSave?: () => void
  onSettingsApplied?: () => void
}

const TABS: readonly { id: SettingsTab; icon: IconName; title: string }[] = [
  { id: 'controls', icon: 'controls', title: '操控设置' },
  { id: 'touch', icon: 'touch', title: '触控设置' },
  { id: 'hud', icon: 'hud', title: '界面设置' },
  { id: 'video', icon: 'video', title: '画面设置' },
  { id: 'audio', icon: 'audio', title: '音效设置' },
  { id: 'save', icon: 'save', title: '存档设置' },
]

const ACTION_ICONS: Record<KeyAction, IconName> = {
  forward: 'forward', back: 'back', left: 'left', right: 'right',
  sprint: 'sprint', crouch: 'crouch', jump: 'jump', ads: 'ads', reload: 'reload',
  interact: 'interact', inventory: 'inventory', map: 'map', medWheel: 'med',
  slot1: 'fire', slot2: 'swap', med4: 'med', med5: 'med', med6: 'med', med7: 'med',
  fire: 'fire', settings: 'settings',
}

const ACTION_TITLES: Record<KeyAction, string> = {
  forward: '前进', back: '后退', left: '左移', right: '右移',
  sprint: '冲刺', crouch: '蹲伏', jump: '跳跃', ads: '开镜', reload: '换弹',
  interact: '搜刮 / 互动', inventory: '背包', map: '地图', medWheel: '药品轮盘',
  slot1: '主武器', slot2: '副武器', med4: '快捷医疗 4', med5: '快捷医疗 5', med6: '快捷医疗 6', med7: '快捷医疗 7',
  fire: '开火', settings: '设置',
}

const escapeAttr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function toggleRow(key: 'fireFollow' | 'stickAutoSprint' | 'compactHealth' | 'showHudTips' | 'showCrosshair', icon: IconName, title: string, s: GameSettings): string {
  const on = s[key]
  return `<div class="sp-row">
    <span class="sp-row-ic">${iconSvg(icon, 18)}</span>
    <span class="sp-row-title">${title}</span>
    <button type="button" class="sp-toggle${on ? ' on' : ''}" data-sp-toggle="${key}" role="switch" aria-checked="${on}" aria-label="${title}"><i></i></button>
  </div>`
}

function rangeRow(key: 'mouseSensitivity' | 'touchSensitivity' | 'fireFollowAim' | 'renderScale' | 'volume', icon: IconName, title: string, min: number, max: number, step: number, s: GameSettings): string {
  const val = s[key]
  return `<div class="sp-row">
    <span class="sp-row-ic">${iconSvg(icon, 18)}</span>
    <span class="sp-row-title">${title}</span>
    <input type="range" class="sp-range" data-sp-range="${key}" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${title}"/>
    <span class="sp-val" data-sp-val="${key}">${val.toFixed(2)}</span>
  </div>`
}

export class SettingsPanel {
  tab: SettingsTab = 'controls'
  rebinding: KeyAction | null = null
  notice = ''
  private resetSaveUntil = 0

  render(host: SettingsPanelHost): string {
    const s = getSettings()
    return `<div class="sp-shell" data-testid="settings-panel">
      <div class="sp-top">
        <span class="sp-top-btn">${iconSvg('settings', 18)}</span>
        <span class="sp-top-bar"></span>
        <button type="button" class="sp-top-btn" data-sp-foot="close" title="关闭" aria-label="关闭">${iconSvg('close', 18)}</button>
      </div>
      <div class="sp-body">
        <div class="sp-side">
          ${TABS.map((t) => `<button type="button" class="sp-tab${this.tab === t.id ? ' active' : ''}" data-sp-tab="${t.id}" title="${t.title}" aria-label="${t.title}" data-testid="sp-tab-${t.id}">${iconSvg(t.icon, 22)}</button>`).join('')}
        </div>
        <div class="sp-main">${this.contentHtml(s, host)}</div>
      </div>
      <div class="sp-foot">
        ${this.notice ? `<span class="sp-notice">${escapeAttr(this.notice)}</span>` : ''}
        <button type="button" class="sp-foot-btn" data-sp-foot="reset" title="恢复默认设置" aria-label="恢复默认设置">${iconSvg('reset', 20)}</button>
        <button type="button" class="sp-foot-btn" data-sp-foot="copy" title="复制键位分享码" aria-label="复制键位分享码">${iconSvg('copy', 20)}</button>
        <button type="button" class="sp-foot-btn" data-sp-foot="paste" title="导入键位分享码" aria-label="导入键位分享码">${iconSvg('paste', 20)}</button>
        <button type="button" class="sp-foot-btn active" data-sp-foot="close" title="关闭设置" aria-label="关闭设置">${iconSvg('check', 20)}</button>
      </div>
    </div>`
  }

  private contentHtml(s: GameSettings, host: SettingsPanelHost): string {
    switch (this.tab) {
      case 'controls': return this.controlsHtml(s)
      case 'touch': return this.touchHtml(s)
      case 'hud': return this.hudHtml(s)
      case 'video': return this.videoHtml(s)
      case 'audio': return this.audioHtml(s)
      case 'save': return this.saveHtml(host)
    }
  }

  private card(title: string, icon: IconName, body: string, right = ''): string {
    return `<div class="sp-card">
      <div class="sp-card-head"><span class="sp-card-ic">${iconSvg(icon, 17)}</span><span class="sp-card-title">${title}</span>${right ? `<span class="sp-card-right">${right}</span>` : ''}</div>
      ${body}
    </div>`
  }

  private controlsHtml(s: GameSettings): string {
    const share = encodeKeybinds(s.keybinds)
    const binds = KEYBIND_ACTIONS.map((a) => {
      const pending = this.rebinding === a
      const code = pending ? '···' : compactKeyLabel(keyOf(a))
      return `<button type="button" class="sp-key${pending ? ' pending' : ''}" data-sp-bind="${a}" title="${ACTION_TITLES[a]} · 点击重绑" aria-label="${ACTION_TITLES[a]}">
        <span class="sp-key-ic">${iconSvg(ACTION_ICONS[a], 15)}</span>
        <kbd class="sp-key-code">${code}</kbd>
      </button>`
    }).join('')
    return `
      ${this.card('键位绑定', 'key', `<div class="sp-key-grid">${binds}</div>`, `<span class="sp-hint">${this.rebinding ? '按下新按键' : `${CODE_TABLE.length} 键`}</span>`)}
      ${this.card('键位分享码', 'share', `<div class="sp-share-row">
        <input class="sp-share" data-sp-share readonly value="${share}" aria-label="键位分享码" data-testid="keybind-share-code"/>
        <button type="button" class="sp-mini" data-sp-share-action="copy" title="复制分享码">${iconSvg('copy', 16)}</button>
        <button type="button" class="sp-mini" data-sp-share-action="paste" title="粘贴导入分享码">${iconSvg('paste', 16)}</button>
      </div>`, `<span class="sp-hint">${share.length} 字符</span>`)}
      ${this.card('视角灵敏度', 'sensitivity', rangeRow('mouseSensitivity', 'sensitivity', '鼠标', 0.4, 2.5, 0.05, s))}
    `
  }

  private touchHtml(s: GameSettings): string {
    return `
      ${this.card('开火键跟随手指', 'fireFollow',
        toggleRow('fireFollow', 'fireFollow', '跟随手指拖动', s) +
        rangeRow('fireFollowAim', 'ads', '拖枪转向', 0, 1.5, 0.05, s))}
      ${this.card('摇杆与视角', 'touch',
        toggleRow('stickAutoSprint', 'sprint', '推满自动冲刺', s) +
        rangeRow('touchSensitivity', 'sensitivity', '滑动灵敏度', 0.4, 2.5, 0.05, s))}
    `
  }

  private hudHtml(s: GameSettings): string {
    return `
      ${this.card('界面显示', 'hud',
        toggleRow('compactHealth', 'health', '血量简略', s) +
        toggleRow('showHudTips', 'key', '底部键位提示', s) +
        toggleRow('showCrosshair', 'ads', '显示准星', s))}
    `
  }

  private videoHtml(s: GameSettings): string {
    return `
      ${this.card('渲染分辨率', 'display', rangeRow('renderScale', 'display', '分辨率上限', 0.75, 1.5, 0.05, s))}
    `
  }

  private audioHtml(s: GameSettings): string {
    return `
      ${this.card('音效', 'audio', rangeRow('volume', 'volume', '主音量', 0, 1, 0.05, s))}
    `
  }

  private saveHtml(host: SettingsPanelHost): string {
    const confirm = Date.now() < this.resetSaveUntil
    return `
      ${this.card('配置', 'reset', `<div class="sp-btn-row">
        <button type="button" class="sp-action" data-sp-foot="reset">${iconSvg('reset', 16)}<span>恢复默认设置</span></button>
      </div>`)}
      ${host.inRaid ? '' : this.card('存档', 'save', `<div class="sp-btn-row">
        <button type="button" class="sp-action danger${confirm ? ' confirm' : ''}" data-sp-reset-save>${iconSvg('save', 16)}<span>${confirm ? '再次点击确认重置' : '重置存档'}</span></button>
      </div>`)}
    `
  }

  /** 处理面板内点击；返回 true 表示事件已被设置面板消费 */
  handleClick(target: HTMLElement | null, host: SettingsPanelHost): boolean {
    if (!target) return false
    const tab = target.closest<HTMLElement>('[data-sp-tab]')
    if (tab) {
      this.tab = tab.dataset['spTab'] as SettingsTab
      this.rebinding = null
      return true
    }
    const bind = target.closest<HTMLElement>('[data-sp-bind]')
    if (bind) {
      this.rebinding = bind.dataset['spBind'] as KeyAction
      this.notice = ''
      return true
    }
    const toggle = target.closest<HTMLElement>('[data-sp-toggle]')
    if (toggle) {
      const key = toggle.dataset['spToggle'] as 'fireFollow' | 'stickAutoSprint' | 'compactHealth' | 'showHudTips' | 'showCrosshair'
      setSetting(key, !getSettings()[key])
      host.onSettingsApplied?.()
      return true
    }
    const shareAct = target.closest<HTMLElement>('[data-sp-share-action]')
    if (shareAct) {
      if (shareAct.dataset['spShareAction'] === 'copy') void this.copyShare()
      else void this.pasteShare()
      return true
    }
    const foot = target.closest<HTMLElement>('[data-sp-foot]')
    if (foot) {
      const act = foot.dataset['spFoot']
      if (act === 'close') host.onClose()
      else if (act === 'reset') { resetSettings(); this.notice = '已恢复默认'; host.onSettingsApplied?.() }
      else if (act === 'copy') void this.copyShare()
      else if (act === 'paste') void this.pasteShare()
      return true
    }
    const resetSave = target.closest<HTMLElement>('[data-sp-reset-save]')
    if (resetSave) {
      if (Date.now() < this.resetSaveUntil) {
        host.onResetSave?.()
        this.resetSaveUntil = 0
      } else {
        this.resetSaveUntil = Date.now() + 3000
      }
      return true
    }
    return false
  }

  /** 滑杆实时更新，不重绘面板以免打断拖动 */
  handleInput(target: HTMLElement | null, host: SettingsPanelHost): boolean {
    const range = target?.closest<HTMLInputElement>('[data-sp-range]')
    if (!range) return false
    const key = range.dataset['spRange'] as 'mouseSensitivity' | 'touchSensitivity' | 'fireFollowAim' | 'renderScale' | 'volume'
    setSetting(key, Number(range.value))
    const valEl = range.parentElement?.querySelector<HTMLElement>(`[data-sp-val="${key}"]`)
    if (valEl) valEl.textContent = Number(range.value).toFixed(2)
    host.onSettingsApplied?.()
    return true
  }

  /** 在捕获阶段调用：重绑时拦截键盘，避免触发游戏操作或关闭弹窗 */
  handleKeyDown(e: KeyboardEvent, host: SettingsPanelHost): boolean {
    if (!this.rebinding) return false
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.code === 'Escape') {
      this.rebinding = null
      return true
    }
    if (CODE_TABLE.includes(e.code)) {
      setKeybind(this.rebinding, e.code)
      this.rebinding = null
      this.notice = `已绑定 ${compactKeyLabel(e.code)}`
      host.onSettingsApplied?.()
    }
    return true
  }

  /** 在捕获阶段调用：支持鼠标按键绑定 */
  handleMouseDown(e: MouseEvent, host: SettingsPanelHost): boolean {
    if (!this.rebinding) return false
    e.preventDefault()
    e.stopImmediatePropagation()
    const code = e.button === 0 ? 'MouseLeft' : e.button === 2 ? 'MouseRight' : e.button === 1 ? 'MouseMiddle' : ''
    if (code) {
      setKeybind(this.rebinding, code)
      this.rebinding = null
      this.notice = `已绑定 ${compactKeyLabel(code)}`
      host.onSettingsApplied?.()
    }
    return true
  }

  private async copyShare(): Promise<void> {
    const code = encodeKeybinds(getSettings().keybinds)
    try {
      await navigator.clipboard.writeText(code)
      this.notice = `已复制 ${code}`
    } catch {
      const input = document.querySelector<HTMLInputElement>('[data-sp-share]')
      input?.select()
      this.notice = code
    }
  }

  private async pasteShare(): Promise<void> {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      const input = document.querySelector<HTMLInputElement>('[data-sp-share]')
      text = input?.value ?? ''
    }
    if (importKeybindShare(text)) {
      this.rebinding = null
      this.notice = `导入成功 ${encodeKeybinds(getSettings().keybinds)}`
    } else {
      this.notice = '分享码无效'
    }
  }
}
