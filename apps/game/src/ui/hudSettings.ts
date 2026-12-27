const HUD_SETTINGS_KEY = 'gray-zone.hudSettings.v1'

export interface HudSettings {
  /** 血量信息简略：开启后血量面板只显示人形部位图 */
  compactHealth: boolean
}

let cached: HudSettings | null = null
const listeners = new Set<() => void>()

export function getHudSettings(): HudSettings {
  if (cached) return cached
  let compactHealth = false
  try {
    const raw = localStorage.getItem(HUD_SETTINGS_KEY)
    if (raw) compactHealth = Boolean((JSON.parse(raw) as Partial<HudSettings>).compactHealth)
  } catch {
    // 忽略损坏的本地配置
  }
  cached = { compactHealth }
  return cached
}

export function isCompactHealth(): boolean {
  return getHudSettings().compactHealth
}

export function setCompactHealth(v: boolean): void {
  cached = { ...getHudSettings(), compactHealth: v }
  try {
    localStorage.setItem(HUD_SETTINGS_KEY, JSON.stringify(cached))
  } catch {
    // 存储满或被禁用时仍保留本次会话设置
  }
  for (const fn of listeners) fn()
}

export function onHudSettingsChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** 大厅设置与局内设置共用的「血量信息简略」开关行 */
export function compactHealthSettingHtml(): string {
  const on = isCompactHealth()
  return `<div class="hud-setting-row">
    <div class="hsr-text"><b>血量信息简略</b><span>开启后只显示那个人（人形部位颜色图），隐藏血量数值、条与部位列表</span></div>
    <button type="button" class="hsr-switch${on ? ' on' : ''}" data-act="toggle-compact-health" data-testid="compact-health-toggle" role="switch" aria-checked="${on}"><i></i></button>
  </div>`
}
