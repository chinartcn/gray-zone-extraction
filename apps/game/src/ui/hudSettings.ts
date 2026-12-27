/** 兼容旧调用：血量简略设置已并入统一的 settingsStore */
import { getSettings, onSettingsChange, setSetting } from './settingsStore'

export interface HudSettings {
  compactHealth: boolean
}

export function getHudSettings(): HudSettings {
  return { compactHealth: getSettings().compactHealth }
}

export function isCompactHealth(): boolean {
  return getSettings().compactHealth
}

export function setCompactHealth(v: boolean): void {
  setSetting('compactHealth', v)
}

export function onHudSettingsChange(fn: () => void): () => void {
  return onSettingsChange(fn)
}

/** 保留旧签名，新版设置面板已使用 settingsPanel.ts */
export function compactHealthSettingHtml(): string {
  const on = isCompactHealth()
  return `<div class="hud-setting-row">
    <div class="hsr-text"><b>血量信息简略</b><span>开启后只显示那个人（人形部位颜色图），隐藏血量数值、条与部位列表</span></div>
    <button type="button" class="hsr-switch${on ? ' on' : ''}" data-act="toggle-compact-health" data-testid="compact-health-toggle" role="switch" aria-checked="${on}"><i></i></button>
  </div>`
}
