/**
 * 局内外共用的设置状态与自定义键位系统。
 * 键位分享码采用固定动作顺序 + 64 字符码表（每动作 1 字符），形如 K1<21字符><校验字符>，共 24 字符。
 */
export type KeyAction =
  | 'forward' | 'back' | 'left' | 'right'
  | 'sprint' | 'crouch' | 'jump' | 'ads' | 'reload'
  | 'interact' | 'inventory' | 'map' | 'medWheel'
  | 'slot1' | 'slot2' | 'med4' | 'med5' | 'med6' | 'med7'
  | 'fire' | 'settings'

export type Keybinds = Record<KeyAction, string>

export interface GameSettings {
  keybinds: Keybinds
  /** 鼠标视角灵敏度倍率 */
  mouseSensitivity: number
  /** 触屏滑动视角灵敏度倍率 */
  touchSensitivity: number
  /** 开火键跟随手指 */
  fireFollow: boolean
  /** 开火键跟随时拖动带来的视角转向倍率 */
  fireFollowAim: number
  /** 摇杆推满自动冲刺 */
  stickAutoSprint: boolean
  /** 血量信息简略（只显人形部位图） */
  compactHealth: boolean
  /** 显示底部操作提示 */
  showHudTips: boolean
  /** 显示准星 */
  showCrosshair: boolean
  /** 渲染分辨率倍率上限 */
  renderScale: number
  /** 主音量 0~1 */
  volume: number
}

/** 固定顺序决定分享码中每个字符的位置，新增动作只能追加，不可插队或重排 */
export const KEYBIND_ACTIONS: readonly KeyAction[] = [
  'forward', 'back', 'left', 'right', 'sprint', 'crouch', 'jump', 'ads', 'reload',
  'interact', 'inventory', 'map', 'medWheel', 'slot1', 'slot2',
  'med4', 'med5', 'med6', 'med7', 'fire', 'settings',
]

/** 64 个可绑定键位码；索引即分享码字符索引（base64url 字母表） */
export const CODE_TABLE: readonly string[] = [
  ...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`),
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`),
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'Space', 'Tab', 'CapsLock', 'Enter',
  'Escape', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash',
  'Period', 'Comma', 'BracketLeft', 'BracketRight',
  'MouseLeft', 'MouseRight', 'MouseMiddle', 'Quote', 'Backslash', 'Minus',
]

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const CODE_INDEX = new Map(CODE_TABLE.map((c, i) => [c, i]))
const SHARE_PREFIX = 'K1'

export const DEFAULT_KEYBINDS: Keybinds = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  jump: 'Space',
  ads: 'MouseRight',
  reload: 'KeyR',
  interact: 'KeyF',
  inventory: 'Tab',
  map: 'KeyM',
  medWheel: 'KeyH',
  slot1: 'Digit1',
  slot2: 'Digit2',
  med4: 'Digit4',
  med5: 'Digit5',
  med6: 'Digit6',
  med7: 'Digit7',
  fire: 'MouseLeft',
  settings: 'KeyP',
}

export const DEFAULT_SETTINGS: GameSettings = {
  keybinds: { ...DEFAULT_KEYBINDS },
  mouseSensitivity: 1,
  touchSensitivity: 1,
  fireFollow: true,
  fireFollowAim: 0.6,
  stickAutoSprint: true,
  compactHealth: false,
  showHudTips: true,
  showCrosshair: true,
  renderScale: 1,
  volume: 0.55,
}

const STORAGE_KEY = 'gray-zone.settings.v2'
const OLD_HUD_KEY = 'gray-zone.hudSettings.v1'

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback

/** 把键位码压缩为不超过 3 字符的显示标签 */
export function compactKeyLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return `N${code.slice(6)}`
  switch (code) {
    case 'ShiftLeft': case 'ShiftRight': return '⇧'
    case 'ControlLeft': case 'ControlRight': return '⌃'
    case 'AltLeft': case 'AltRight': return '⌥'
    case 'Space': return '␣'
    case 'Tab': return '⇥'
    case 'Escape': return 'ESC'
    case 'Enter': return '↵'
    case 'Backspace': return '⌫'
    case 'CapsLock': return '⇪'
    case 'Delete': return 'DEL'
    case 'ArrowUp': return '↑'
    case 'ArrowDown': return '↓'
    case 'ArrowLeft': return '←'
    case 'ArrowRight': return '→'
    case 'MouseLeft': return 'LMB'
    case 'MouseRight': return 'RMB'
    case 'MouseMiddle': return 'MMB'
    default: return code.slice(0, 3).toUpperCase()
  }
}

/** 把键位方案编码为 24 字符分享码：K1 + 21 个动作字符 + 1 位校验 */
export function encodeKeybinds(binds: Keybinds): string {
  let sum = 0
  let body = ''
  for (const action of KEYBIND_ACTIONS) {
    const idx = CODE_INDEX.get(binds[action]) ?? 0
    sum += idx
    body += ALPHABET[idx]
  }
  return SHARE_PREFIX + body + ALPHABET[sum % ALPHABET.length]
}

/** 解析分享码；大小写与首尾空白容错，校验失败返回 null */
export function decodeKeybinds(share: string): Keybinds | null {
  const s = share.trim()
  if (!s.startsWith(SHARE_PREFIX)) return null
  const body = s.slice(SHARE_PREFIX.length)
  if (body.length !== KEYBIND_ACTIONS.length + 1) return null
  const out = {} as Keybinds
  let sum = 0
  for (let i = 0; i < KEYBIND_ACTIONS.length; i++) {
    const idx = ALPHABET.indexOf(body[i]!)
    if (idx < 0 || idx >= CODE_TABLE.length) return null
    sum += idx
    out[KEYBIND_ACTIONS[i]!] = CODE_TABLE[idx]!
  }
  if (body[KEYBIND_ACTIONS.length] !== ALPHABET[sum % ALPHABET.length]) return null
  return out
}

let cached: GameSettings | null = null
const listeners = new Set<() => void>()

function loadSettings(): GameSettings {
  const s: GameSettings = {
    ...DEFAULT_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS },
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<GameSettings>
      s.mouseSensitivity = num(p.mouseSensitivity, s.mouseSensitivity, 0.4, 2.5)
      s.touchSensitivity = num(p.touchSensitivity, s.touchSensitivity, 0.4, 2.5)
      s.fireFollowAim = num(p.fireFollowAim, s.fireFollowAim, 0, 1.5)
      s.renderScale = num(p.renderScale, s.renderScale, 0.75, 1.5)
      s.volume = num(p.volume, s.volume, 0, 1)
      for (const k of ['fireFollow', 'stickAutoSprint', 'compactHealth', 'showHudTips', 'showCrosshair'] as const) {
        if (typeof p[k] === 'boolean') s[k] = p[k]!
      }
      if (p.keybinds) {
        const decoded = decodeKeybinds(encodeKeybinds({ ...DEFAULT_KEYBINDS, ...p.keybinds }))
        if (decoded) s.keybinds = decoded
      }
    } else {
      // 迁移旧版「血量信息简略」设置
      const old = localStorage.getItem(OLD_HUD_KEY)
      if (old) s.compactHealth = Boolean((JSON.parse(old) as Partial<{ compactHealth: boolean }>).compactHealth)
    }
  } catch {
    // 配置损坏时回退默认值
  }
  return s
}

export function getSettings(): GameSettings {
  if (!cached) cached = loadSettings()
  return cached
}

function commit(next: GameSettings): void {
  cached = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    localStorage.setItem(OLD_HUD_KEY, JSON.stringify({ compactHealth: next.compactHealth }))
  } catch {
    // 存储不可用时仍保留本次会话设置
  }
  for (const fn of listeners) fn()
}

export function onSettingsChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function setSetting<K extends keyof Omit<GameSettings, 'keybinds'>>(key: K, value: GameSettings[K]): void {
  commit({ ...getSettings(), [key]: value })
}

/** 设置单个动作键位；若与其他动作冲突则交换两者绑定，保证唯一 */
export function setKeybind(action: KeyAction, code: string): void {
  if (!CODE_INDEX.has(code)) return
  const binds = { ...getSettings().keybinds }
  const prev = binds[action]
  for (const other of KEYBIND_ACTIONS) {
    if (other !== action && binds[other] === code) binds[other] = prev
  }
  binds[action] = code
  commit({ ...getSettings(), keybinds: binds })
}

/** 导入分享码；成功返回 true，失败不改现有配置 */
export function importKeybindShare(share: string): boolean {
  const decoded = decodeKeybinds(share)
  if (!decoded) return false
  // 去重：分享码中重复字符会让多个动作共用一键，按序保留首次出现，其余回退默认
  const seen = new Map<string, KeyAction>()
  const binds = { ...DEFAULT_KEYBINDS }
  for (const action of KEYBIND_ACTIONS) {
    const code = decoded[action]
    if (seen.has(code)) {
      binds[action] = DEFAULT_KEYBINDS[action]
    } else {
      seen.set(code, action)
      binds[action] = code
    }
  }
  commit({ ...getSettings(), keybinds: binds })
  return true
}

export function resetSettings(): void {
  commit({ ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } })
}

export function keyOf(action: KeyAction): string {
  return getSettings().keybinds[action]
}

export function keyLabel(action: KeyAction): string {
  return compactKeyLabel(keyOf(action))
}
