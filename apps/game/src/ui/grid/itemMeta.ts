/**
 * 直接移植自 2D 版 src/lib/inventory/itemMeta.ts 的品质体系与显示函数，
 * 底层数据替换为 3D 版 @gray-zone/items + 2D 实物图映射 itemVisuals.ts。
 */
import { getItemDef, tryGetItemDef, type ItemCategory } from '@gray-zone/items'
import { ITEM_VISUALS } from './itemVisuals'

export type DeltaTier = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** 与 2D 版完全一致的品质配色 */
export const DELTA_TIERS: Record<DeltaTier, { main: string; bg: string }> = {
  1: { main: '#B0B0B0', bg: '#1A1C1E' }, // 白
  2: { main: '#4CAF50', bg: '#1A241A' }, // 绿
  3: { main: '#2196F3', bg: '#1A222E' }, // 蓝
  4: { main: '#9C27B0', bg: '#241A2E' }, // 紫
  5: { main: '#FFC107', bg: '#2E2A1A' }, // 金
  6: { main: '#FF9800', bg: '#2E241A' }, // 橙
  7: { main: '#F44336', bg: '#2E1A1A' }, // 红
}

export const DELTA_TIER_LABELS: Record<DeltaTier, string> = {
  1: '白', 2: '绿', 3: '蓝', 4: '紫', 5: '金', 6: '橙', 7: '红',
}

export function deltaTier(itemId: string): DeltaTier {
  return ITEM_VISUALS[itemId]?.tier ?? 1
}

export function deltaColor(itemId: string): string {
  return DELTA_TIERS[deltaTier(itemId)].main
}

export function deltaBg(itemId: string): string {
  return DELTA_TIERS[deltaTier(itemId)].bg
}

export function categoryType(cat: ItemCategory): string {
  switch (cat) {
    case 'meds': return 'med'
    default: return cat
  }
}

export function itemType(itemId: string): string {
  const def = tryGetItemDef(itemId)
  return def ? categoryType(def.category) : ''
}

/** 与 2D 版 deltaGlyph 一致（key 无图时给更清晰的卡钥匙符号） */
export function deltaGlyph(type: string): string {
  switch (type) {
    case 'weapon': return '⌐'
    case 'melee': return '/'
    case 'ammo': return '•'
    case 'med': return '+'
    case 'armor': return '▣'
    case 'helmet': return '◘'
    case 'backpack': return '⊟'
    case 'rig': return '⊞'
    case 'valuable': return '◆'
    case 'key': return '⚿'
    default: return '·'
  }
}

export function itemGlyph(itemId: string): string {
  return deltaGlyph(itemType(itemId))
}

export function itemSize(itemId: string): { width: number; height: number } {
  const d = getItemDef(itemId)
  return { width: d.width, height: d.height }
}

export function itemImage(itemId: string): string | null {
  const raw = ITEM_VISUALS[itemId]?.image ?? null
  if (!raw) return null
  // 支持 GitHub Pages 子路径与非根目录部署
  return raw.replace(/^\.\//, `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}`)
}

export function fullName(itemId: string): string {
  return tryGetItemDef(itemId)?.name ?? itemId
}

export function displayName(itemId: string): string {
  const v = ITEM_VISUALS[itemId]?.shortName
  if (v) return v
  return fullName(itemId).split(' ')[0] ?? itemId
}

export function itemValue(itemId: string): number {
  return tryGetItemDef(itemId)?.baseValue ?? 0
}

export function itemStackMax(itemId: string): number {
  return tryGetItemDef(itemId)?.stackMax ?? 1
}
