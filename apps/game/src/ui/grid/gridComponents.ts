/**
 * 直接按 2D 版组件源码渲染 HTML：
 * - ItemIcon.svelte
 * - GridPreview.svelte
 * - EquipmentSlot.svelte
 * - GridContainer.svelte（保留 .grid-root/.bg/.placed 与 data-drop-grid 契约）
 */
import { getItemDef } from '@gray-zone/items'
import { gridItemFootprint, itemFootprint, slotAccepts, type EquipSlot, type GridContainer, type GridItem } from '@gray-zone/inventory'
import {
  deltaBg,
  deltaColor,
  deltaGlyph,
  displayName,
  fullName,
  itemGlyph,
  itemImage,
  itemType,
} from './itemMeta'

export function escHtml(s: unknown): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface ItemIconOpts {
  qty?: number
  size?: number
  cellSize?: number
  w?: number
  h?: number
}

/** 1:1 对应 2D ItemIcon.svelte */
export function itemIconHtml(itemId: string, opts: ItemIconOpts = {}): string {
  const qty = opts.qty ?? 1
  const cellSize = opts.cellSize ?? 40
  const base = itemFootprint(itemId, false)
  const wCells = opts.w ?? base[0]
  const hCells = opts.h ?? base[1]
  const pxW = opts.size ?? wCells * cellSize
  const pxH = opts.size ?? hCells * cellSize
  const visualSize = Math.sqrt(pxW * pxH)

  const name = displayName(itemId)
  const title = fullName(itemId)
  const main = deltaColor(itemId)
  const bg = deltaBg(itemId)
  const image = itemImage(itemId)
  const glyph = itemGlyph(itemId)

  const iconSize = Math.max(14, Math.min(48, Math.round(visualSize * 0.55)))
  const nameSize = Math.max(8, Math.min(11, Math.round(visualSize * 0.11)))
  const qtySize = Math.max(7, Math.min(10, Math.round(visualSize * 0.09)))
  const showName = Math.min(pxW, pxH) >= 22 && Math.max(pxW, pxH) >= 44
  const useImage = Boolean(image) && Math.min(pxW, pxH) >= 24

  return `<div class="item-icon" style="--c:${main};--bg:${bg};width:${pxW}px;height:${pxH}px;" title="${escHtml(`${title} ×${qty}`)}">
    ${showName ? `<span class="name" style="font-size:${nameSize}px;">${escHtml(name)}</span>` : ''}
    ${useImage ? `<img class="img" src="${escHtml(image)}" alt="${escHtml(title)}" draggable="false" />` : `<span class="glyph" style="font-size:${iconSize}px;">${glyph}</span>`}
    ${qty > 1 ? `<span class="qty" style="font-size:${qtySize}px;">×${qty}</span>` : ''}
  </div>`
}

/** 1:1 对应 2D GridPreview.svelte 的单物品预览（用于装备槽内部） */
function slotPreviewHtml(itemId: string, width: number, height: number): string {
  const size = itemFootprint(itemId, false)
  const innerW = width - 8
  const innerH = height - 22
  const cellSize = Math.max(6, Math.min(Math.floor(innerW / size[0]), Math.floor(innerH / size[1])))
  const cols = size[0]
  const rows = size[1]
  const pxW = cols * cellSize
  const pxH = rows * cellSize
  const visualSize = Math.sqrt(pxW * pxH)
  const main = deltaColor(itemId)
  const bg = deltaBg(itemId)
  const image = itemImage(itemId)
  const glyph = itemGlyph(itemId)
  const iconSize = Math.max(12, Math.min(48, Math.round(visualSize * 0.55)))
  const nameSize = Math.max(7, Math.min(10, Math.round(visualSize * 0.11)))
  const showName = Math.min(pxW, pxH) >= 22 && Math.max(pxW, pxH) >= 44
  const useImage = Boolean(image) && Math.min(pxW, pxH) >= 20

  return `<div class="grid-view" style="width:${pxW}px;height:${pxH}px;background-size:${cellSize}px ${cellSize}px;">
    <div class="cell-item" style="--c:${main};--bg:${bg};left:1px;top:1px;width:${pxW - 2}px;height:${pxH - 2}px;" title="${escHtml(fullName(itemId))}">
      ${showName ? `<span class="cell-name" style="font-size:${nameSize}px;">${escHtml(displayName(itemId))}</span>` : ''}
      ${useImage ? `<img class="cell-img" src="${escHtml(image)}" alt="${escHtml(fullName(itemId))}" draggable="false" />` : `<span class="cell-icon" style="font-size:${iconSize}px;">${glyph}</span>`}
    </div>
  </div>`
}

const SLOT_ACCEPTS_MAP: Record<EquipSlot, string> = {
  helmet: 'helmet',
  armor: 'armor',
  backpack: 'backpack',
  primary: 'weapon',
  secondary: 'weapon',
}

/** 1:1 对应 2D EquipmentSlot.svelte 标记结构；额外支持 pointer 拖拽源 */
export function equipmentSlotHtml(
  slot: EquipSlot,
  item: GridItem | null,
  label: string,
  width = 78,
  height = 78,
): string {
  return `<button
    class="slot${item ? ' filled' : ''}"
    style="width:${width}px;height:${height}px;"
    type="button"
    aria-label="${escHtml(label)}"
    data-drop-slot="${slot}"
    data-accepts="${SLOT_ACCEPTS_MAP[slot]}"
    data-slot-uid="${item ? escHtml(item.uid) : ''}"
  >
    <div class="slot-label">${escHtml(label)}</div>
    <div class="slot-content">
      ${item ? slotPreviewHtml(item.itemId, width, height) : ''}
    </div>
  </button>`
}

/** 校验槽位是否接受该物品（供 findDropTarget 使用） */
export function slotElementAccepts(slotEl: HTMLElement, itemId: string): boolean {
  const slot = slotEl.getAttribute('data-drop-slot') as EquipSlot | null
  return slot ? slotAccepts(slot, itemId) : false
}

export interface GridContainerRenderOpts {
  grid: GridContainer
  containerId: string
  cellSize: number
  maxHeight?: number
  arrangeable?: boolean
  multi?: boolean
  /** 多选模式当前选中 uid 集合（若 active 则点击切换选中而非拖拽） */
  multiActive?: boolean
  selectedUids?: ReadonlySet<string>
  /** 筛选时不匹配的 uid 调暗，但保持格子位置不动 */
  dimmedUids?: ReadonlySet<string>
  /** 容器为空时的提示 */
  emptyHint?: string
  /** 外层滚动容器附加 class */
  wrapperClass?: string
}

/** 1:1 对应 2D GridContainer.svelte 的 DOM 与内联几何计算 */
export function gridContainerHtml(opts: GridContainerRenderOpts): string {
  const {
    grid, containerId, cellSize, maxHeight, arrangeable = false,
    multi = false, multiActive = false, selectedUids, dimmedUids, emptyHint = '', wrapperClass = '',
  } = opts
  const cols = grid.width
  const rows = grid.height
  const totalW = cols * cellSize
  const totalH = rows * cellSize

  let barHtml = ''
  if (multi || arrangeable) {
    barHtml = `<div class="multi-bar">
      ${arrangeable && !multiActive ? `<button type="button" class="arrange-btn" data-act="arrange-grid" data-grid-key="${escHtml(containerId)}" title="整理当前容器">⚏ 整理</button>` : ''}
      ${multi ? (
        !multiActive
          ? `<button type="button" class="multi-toggle" data-act="multi-toggle" data-grid-key="${escHtml(containerId)}">⊞ 多选</button>`
          : `<span class="multi-info">已选 ${selectedUids?.size ?? 0} 件</span>
             <button type="button" class="multi-action cancel" data-act="multi-cancel">取消</button>
             <button type="button" class="multi-action sell" data-act="multi-sell" ${(selectedUids?.size ?? 0) === 0 ? 'disabled' : ''}>💰 出售 (${selectedUids?.size ?? 0})</button>`
      ) : ''}
    </div>`
  }

  const itemsHtml = grid.items.map((it) => {
    const [w, h] = gridItemFootprint(it)
    const isSel = selectedUids?.has(it.uid) ?? false
    const dim = dimmedUids?.has(it.uid) ?? false
    return `<button
      class="placed g-item${multiActive && isSel ? ' selected' : ''}${dim ? ' filtered-dim' : ''}"
      type="button"
      aria-label="${escHtml(`${fullName(it.itemId)} ×${it.count}`)}"
      data-uid="${escHtml(it.uid)}"
      data-item="${escHtml(it.itemId)}"
      data-source="${escHtml(containerId)}"
      style="left:${it.x * cellSize + 2}px;top:${it.y * cellSize + 2}px;width:${w * cellSize - 4}px;height:${h * cellSize - 4}px;"
    >
      ${itemIconHtml(it.itemId, { qty: it.count, w, h, cellSize })}
      ${multiActive && isSel ? '<span class="check">✓</span>' : ''}
    </button>`
  }).join('')

  return `<div class="gzc-wrap">
    ${barHtml}
    <div class="grid-wrapper${maxHeight ? ' scrollable' : ''}${wrapperClass ? ` ${wrapperClass}` : ''}" ${maxHeight ? `style="max-height:${maxHeight}px"` : ''}>
      <div class="grid-root" style="width:${totalW}px;height:${totalH}px;" data-drop-grid="${escHtml(containerId)}" data-cell-size="${cellSize}">
        <div class="bg" style="--cell:${cellSize}px;--cols:${cols};--rows:${rows};"></div>
        ${itemsHtml}
      </div>
    </div>
    ${cols === 0 ? `<div class="grid-empty-hint">${escHtml(emptyHint)}</div>` : ''}
  </div>`
}

/** ContainerCard.svelte 简化移植：容器卡（背包/口袋/安全箱），内部嵌完整可拖拽 GridContainer */
export function containerCardHtml(opts: {
  label: string
  containerId: string
  itemId?: string | null
  fixedColor?: string
  fixedGlyph?: string
  grid: GridContainer
  cellSize: number
  emptyText?: string
}): string {
  const { label, containerId, itemId = null, fixedColor, fixedGlyph, grid, cellSize, emptyText = '未装备' } = opts
  const hasGrid = grid.width > 0 && grid.height > 0
  const mainColor = fixedColor ?? (itemId ? deltaColor(itemId) : '#5a6a5a')
  const displayLabel = itemId ? displayName(itemId) : label
  const img = itemId ? itemImage(itemId) : null
  const glyph = fixedGlyph ?? (itemId ? deltaGlyph(itemType(itemId)) : '—')
  const isSecure = Boolean(fixedColor)

  return `<section class="cblock${isSecure ? ' secure' : ''}" data-container-block="${escHtml(containerId)}">
    <div class="cb-head">
      <span class="cb-title">${escHtml(label)}</span>
      <span class="cb-count">${hasGrid ? `${grid.width}×${grid.height}` : emptyText}</span>
    </div>
    <div class="cb-body no-icon">
      <div class="cb-grid">
        ${hasGrid ? `<div class="grid-wrap">${gridContainerHtml({ grid, containerId, cellSize, multi: false })}</div>` : `<div class="cb-empty">${emptyText}</div>`}
      </div>
    </div>
    ${showCaption(itemId, displayLabel) ? `<div class="cb-foot" style="--c:${mainColor};">${img ? `<img class="cbf-img" src="${escHtml(img)}" alt=""/>` : `<span class="cbf-glyph">${glyph}</span>`}<span>${escHtml(displayLabel)}</span></div>` : ''}
  </section>`
}

function showCaption(itemId: string | null, label: string): boolean {
  return Boolean(itemId && label)
}
