import { beforeEach, describe, expect, it } from 'vitest'
import {
  CODE_TABLE,
  DEFAULT_KEYBINDS,
  KEYBIND_ACTIONS,
  compactKeyLabel,
  decodeKeybinds,
  encodeKeybinds,
  getSettings,
  importKeybindShare,
  keyOf,
  resetSettings,
  setKeybind,
  setSetting,
} from './settingsStore'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k) },
    setItem: (k: string, v: string) => { m.set(k, v) },
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true })
  resetSettings()
})

describe('自定义键位与压缩分享码', () => {
  it('默认方案编码为 24 字符且可无损往返', () => {
    const code = encodeKeybinds(DEFAULT_KEYBINDS)
    expect(code).toMatch(/^K1[A-Za-z0-9_-]{22}$/)
    expect(code.length).toBe(24)
    expect(decodeKeybinds(code)).toEqual(DEFAULT_KEYBINDS)
  })

  it('码表与动作数匹配且显示标签均不超过 3 字符', () => {
    expect(CODE_TABLE.length).toBe(64)
    expect(new Set(CODE_TABLE).size).toBe(64)
    for (const code of CODE_TABLE) expect(compactKeyLabel(code).length).toBeLessThanOrEqual(3)
    expect(compactKeyLabel('KeyW')).toBe('W')
    expect(compactKeyLabel('ShiftLeft')).toBe('⇧')
    expect(compactKeyLabel('MouseRight')).toBe('RMB')
  })

  it('改键后分享码变化且经导入完全一致', () => {
    setKeybind('forward', 'KeyT')
    setKeybind('fire', 'KeyG')
    const code = encodeKeybinds(getSettings().keybinds)
    expect(code).not.toBe(encodeKeybinds(DEFAULT_KEYBINDS))
    expect(keyOf('forward')).toBe('KeyT')
    resetSettings()
    expect(importKeybindShare(code)).toBe(true)
    expect(keyOf('forward')).toBe('KeyT')
    expect(keyOf('fire')).toBe('KeyG')
    expect(keyOf('back')).toBe('KeyS')
  })

  it('冲突绑定交换两动作，非法分享码被拒绝且不破坏现有配置', () => {
    setKeybind('forward', 'KeyS')
    expect(keyOf('forward')).toBe('KeyS')
    expect(keyOf('back')).toBe('KeyW')
    const before = encodeKeybinds(getSettings().keybinds)
    expect(importKeybindShare('K1BAD')).toBe(false)
    const tampered = encodeKeybinds(getSettings().keybinds)
    expect(importKeybindShare(`${tampered.slice(0, -1)}X`)).toBe(false)
    expect(encodeKeybinds(getSettings().keybinds)).toBe(before)
  })

  it('开火键跟随手指等设置持久化且可恢复默认', () => {
    expect(getSettings().fireFollow).toBe(true)
    setSetting('fireFollow', false)
    setSetting('fireFollowAim', 1.2)
    setSetting('compactHealth', true)
    expect(getSettings().fireFollow).toBe(false)
    expect(getSettings().fireFollowAim).toBe(1.2)
    expect(getSettings().compactHealth).toBe(true)
    const raw = localStorage.getItem('gray-zone.settings.v2')
    expect(raw).toContain('"fireFollow":false')
    expect(raw).toContain('"fireFollowAim":1.2')
    resetSettings()
    expect(getSettings().fireFollow).toBe(true)
    expect(getSettings().compactHealth).toBe(false)
    expect(KEYBIND_ACTIONS.length).toBe(21)
  })
})
