/**
 * 可复用 UI 组件库（纯 HTML 字符串组件，零框架依赖）。
 * 统一藏身处 / 搜刮 / 背包 / 地图 / 结算页的按钮、面板、弹窗、网格、进度条与空状态。
 * 所有 data-act / data-testid 钩子由调用方传入，保证既有输入与 E2E 契约不变。
 */
import type { GridContainer } from '@gray-zone/inventory'
import { esc, renderGridHtml, tooltipHtml } from './format'

export interface ButtonOpts {
  act?: string
  testId?: string
  /** 附加样式类，如 'primary' / 'danger' / 'small primary' */
  variant?: string
  disabled?: boolean
  attrs?: string
}

export function buttonHtml(label: string, opts: ButtonOpts = {}): string {
  const cls = ['btn', opts.variant ?? ''].filter(Boolean).join(' ')
  const attrs = [
    opts.act ? `data-act="${esc(opts.act)}"` : '',
    opts.testId ? `data-testid="${esc(opts.testId)}"` : '',
    opts.disabled ? 'disabled' : '',
    opts.attrs ?? '',
  ].filter(Boolean).join(' ')
  return `<button class="${cls}" ${attrs}>${esc(label)}</button>`
}

export function panelHtml(
  title: string,
  body: string,
  opts: { muted?: string; bodyStyle?: string; bodyClass?: string } = {},
): string {
  const muted = opts.muted ? `<span class="muted">${esc(opts.muted)}</span>` : ''
  const bodyAttr = [
    opts.bodyClass ?? 'panel-body',
    opts.bodyStyle ? `style="${esc(opts.bodyStyle)}"` : '',
  ].filter(Boolean).join(' ')
  return `<div class="panel"><div class="panel-h"><span>${esc(title)}</span>${muted}</div><div class="${bodyAttr}">${body}</div></div>`
}

export function modalHtml(
  title: string,
  body: string,
  opts: { testId?: string; closeHint?: string; bodyStyle?: string; bodyClass?: string; footer?: string } = {},
): string {
  const testId = opts.testId ? ` data-testid="${esc(opts.testId)}"` : ''
  const close = esc(opts.closeHint ?? '[Esc] 关闭 ✕')
  const bodyAttr = [
    opts.bodyClass ?? 'modal-body',
    opts.bodyStyle ? `style="${esc(opts.bodyStyle)}"` : '',
  ].filter(Boolean).join(' ')
  const footer = opts.footer ? `<div class="modal-status-bar">${opts.footer}</div>` : ''
  return `<div class="modal-card"${testId}><div class="modal-h"><span>${esc(title)}</span><span class="close" data-act="close">${close}</span></div><div class="${bodyAttr}">${body}</div>${footer}</div>`
}

export function tabsHtml(items: readonly { id: string; label: string }[], activeId: string): string {
  return `<div class="gz-tabs" role="tablist">${items
    .map((t) => `<button type="button" class="gz-tab${t.id === activeId ? ' active' : ''}" role="tab" data-tab="${esc(t.id)}" aria-selected="${t.id === activeId}">${esc(t.label)}</button>`)
    .join('')}</div>`
}

export function itemGridHtml(grid: GridContainer, gridKey: string, cellPx: number, selectedUid?: string): string {
  return renderGridHtml(grid, gridKey, cellPx, selectedUid)
}

export function itemTooltipHtml(it: Parameters<typeof tooltipHtml>[0]): string {
  return tooltipHtml(it)
}

export function itemCardHtml(contentHtml: string, actionsHtml = '', className = ''): string {
  return `<div class="detail-card${className ? ` ${className}` : ''}">${contentHtml}${actionsHtml ? `<div class="detail-actions">${actionsHtml}</div>` : ''}</div>`
}

export function progressBarHtml(ratio: number, opts: { label?: string; tone?: 'gold' | 'green' | 'red' } = {}): string {
  const pct = Math.max(0, Math.min(100, ratio * 100)).toFixed(1)
  const tone = opts.tone ?? 'gold'
  return `<div class="gz-progress gz-progress-${tone}"><div class="gz-progress-fill" style="width:${pct}%"></div>${opts.label ? `<span class="gz-progress-label">${esc(opts.label)}</span>` : ''}</div>`
}

export function emptyStateHtml(text: string): string {
  return `<div class="gz-empty">${esc(text)}</div>`
}

export function statTileHtml(label: string, value: string): string {
  return `<div class="sum-stat"><div class="k">${esc(label)}</div><div class="v">${esc(value)}</div></div>`
}

export function toastHtml(text: string, bad = false): string {
  return `<div class="toast${bad ? ' bad' : ''}">${esc(text)}</div>`
}

/** 借鉴 2D 版 InventoryPanel 的分区网格卡片：标题 + 右上尺寸徽标（如 5×4）+ 主题边框 */
export function gridZoneHtml(
  title: string,
  innerHtml: string,
  opts: { badge?: string; sub?: string; tone?: 'default' | 'secure' | 'pockets' | 'container' } = {},
): string {
  const tone = opts.tone ?? 'default'
  const badge = opts.badge ? `<span class="gz-zone-badge">${esc(opts.badge)}</span>` : ''
  const sub = opts.sub ? `<span class="gz-zone-sub">${esc(opts.sub)}</span>` : ''
  return `<div class="gz-zone tone-${tone}"><div class="gz-zone-h"><span class="gz-zone-title">${esc(title)}${sub}</span>${badge}</div><div class="gz-zone-body">${innerHtml}</div></div>`
}
