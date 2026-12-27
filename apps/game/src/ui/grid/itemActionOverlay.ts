import { getItemDef } from '@gray-zone/items'
/**
 * 直接移植 2D 版 ItemActionPanel.svelte（含标题栏拖动）与 ItemSplitDialog.svelte。
 * 保留 Svelte 源码中的 class 命名、布局与配色变量（外层挂 .gz2d 作用域）。
 */
import type { GridItem } from '@gray-zone/inventory'
import {
  deltaBg,
  deltaColor,
  displayName,
  fullName,
  itemGlyph,
  itemImage,
  itemSize,
} from './itemMeta'
import { escHtml } from './gridComponents'

export interface PanelActionBtn {
  label: string
  accent?: 'green' | 'amber' | 'red' | 'cyan' | 'default'
  /** 可选原生 data-act 属性（供兼容旧 E2E 锚点） */
  attrs?: string
  onClick: () => void
}

export interface ActionPanelOpenOptions {
  item: GridItem
  buttons: PanelActionBtn[]
  /** 额外信息行（如耐久/弹量/重量），显示在尺寸与价值下方 */
  extraMeta?: string
}

export class ItemActionOverlay {
  private root: HTMLDivElement
  private buttons: PanelActionBtn[] = []
  private offsetX = 0
  private offsetY = 0
  private panelDragging = false
  private dragStartX = 0
  private dragStartY = 0
  private dragBaseX = 0
  private dragBaseY = 0

  private splitCb: ((qty: number) => void) | null = null
  private splitCancelCb: (() => void) | null = null
  private splitTotal = 1
  private splitQty = 1

  constructor(container: HTMLElement) {
    this.root = document.createElement('div')
    this.root.style.display = 'none'
    container.appendChild(this.root)
    this.root.addEventListener('click', this.onClick)
    this.root.addEventListener('pointerdown', this.onPointerDown)
    this.root.addEventListener('input', this.onInput)
    window.addEventListener('pointermove', this.onWindowPointerMove)
    window.addEventListener('pointerup', this.onWindowPointerUp)
    window.addEventListener('pointercancel', this.onWindowPointerUp)
  }

  dispose(): void {
    window.removeEventListener('pointermove', this.onWindowPointerMove)
    window.removeEventListener('pointerup', this.onWindowPointerUp)
    window.removeEventListener('pointercancel', this.onWindowPointerUp)
    this.root.remove()
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none'
  }

  get isSplitOpen(): boolean {
    return Boolean(this.root.querySelector('.sp-overlay'))
  }

  open(opts: ActionPanelOpenOptions): void {
    this.extraMeta = opts.extraMeta ?? ''
    this.buttons = opts.buttons
    this.renderActionForItem(opts.item)
    this.offsetX = 0
    this.offsetY = 0
    this.panelDragging = false
    this.splitCb = null
    this.splitCancelCb = null
    this.root.style.display = ''
  }

  openSplit(itemName: string, total: number, onConfirm: (qty: number) => void, onCancel?: () => void): void {
    this.splitTotal = total
    this.splitQty = Math.max(1, Math.min(total - 1, Math.floor(total / 2)))
    this.splitCb = onConfirm
    this.splitCancelCb = onCancel ?? null
    this.root.style.display = ''
    this.renderSplit(itemName)
  }

  close(): void {
    this.root.style.display = 'none'
    this.root.innerHTML = ''
    this.buttons = []
    this.splitCb = null
    this.splitCancelCb = null
    this.panelDragging = false
  }

  /** 仅关闭拆分弹窗并回到物品面板（对应 2D 取消拆分） */
  private closeSplitOnly(): void {
    const splitEl = this.root.querySelector('.sp-overlay')
    if (splitEl) splitEl.remove()
    const actionEl = this.root.querySelector('.ia-overlay') as HTMLElement | null
    if (actionEl) actionEl.style.display = ''
    this.splitCb = null
    this.splitCancelCb = null
  }

  private renderActionForItem(item: GridItem): void {
    const c = deltaColor(item.itemId)
    const bg = deltaBg(item.itemId)
    const name = fullName(item.itemId)
    const short = displayName(item.itemId)
    const size = itemSize(item.itemId)
    const image = itemImage(item.itemId)
    const glyph = itemGlyph(item.itemId)

    const btnsHtml = this.buttons.map((b, i) => `<button type="button" class="act accent-${b.accent ?? 'default'}" data-btn-idx="${i}" ${b.attrs ?? ''}>${escHtml(b.label)}</button>`).join('')

    this.root.innerHTML = `<div class="gz2d ia-overlay" data-testid="item-action-panel">
      <div class="panel" style="--c:${c};--bg:${bg};transform:translate(${this.offsetX}px, ${this.offsetY}px)">
        <div class="head ia-head" role="toolbar" aria-label="面板拖动栏">
          <span class="grip">⋮⋮</span>
          <span class="name">${escHtml(name)}</span>
          <button type="button" class="close ia-close" aria-label="关闭">✕</button>
        </div>
        <div class="visual">
          <div class="vis-inner">
            ${image ? `<img class="vis-img" src="${escHtml(image)}" alt="${escHtml(name)}" draggable="false" />` : `<span class="vis-glyph">${glyph}</span>`}
            <span class="vis-label">${escHtml(short)}</span>
            ${item.count > 1 ? `<span class="vis-qty">×${item.count}</span>` : ''}
          </div>
          <div class="vis-meta">
            <span class="dim">${size.width}×${size.height}</span>
            <span class="dim">₽${getItemDef(item.itemId).baseValue.toLocaleString()}</span>
          </div>
          ${this.extraMeta ? `<div class="vis-meta"><span class="dim">${escHtml(this.extraMeta)}</span></div>` : ''}
        </div>
        <div class="actions">
          ${btnsHtml || '<div class="no-action">无可用操作</div>'}
        </div>
      </div>
    </div>`
  }

  private extraMeta = ''



  private renderSplit(name: string): void {
    // 打开拆分时隐藏物品操作面板（与 2D {#if !$splitDialogOpen} 一致）
    const actionEl = this.root.querySelector('.ia-overlay') as HTMLElement | null
    if (actionEl) actionEl.style.display = 'none'

    this.root.insertAdjacentHTML('beforeend', `<div class="gz2d sp-overlay" data-testid="split-dialog">
      <div class="panel" role="dialog" aria-label="拆分物品">
        <div class="title">
          <span class="badge">SPLIT</span>
          <span class="subtitle">拆分 ${escHtml(name)}</span>
        </div>
        <div class="qty-display">
          <span class="qty-num" data-split-num>${this.splitQty}</span>
          <span class="qty-sep">/</span>
          <span class="qty-total">${this.splitTotal}</span>
        </div>
        <input class="slider" type="range" min="1" max="${Math.max(1, this.splitTotal - 1)}" value="${this.splitQty}" aria-label="拆分数量" data-split-range />
        <div class="mini-row">
          <button type="button" class="mini" data-split-preset="half">一半</button>
          <button type="button" class="mini" data-split-preset="min">最少</button>
          <button type="button" class="mini" data-split-preset="max">最多</button>
        </div>
        <div class="footer">
          <button type="button" class="btn" data-split-cancel>取消</button>
          <button type="button" class="btn confirm" data-split-confirm>确认 (${this.splitQty})</button>
        </div>
      </div>
    </div>`)
  }

  private updateSplitDom(): void {
    const num = this.root.querySelector('[data-split-num]')
    const range = this.root.querySelector('[data-split-range]') as HTMLInputElement | null
    const confirm = this.root.querySelector('[data-split-confirm]')
    if (num) num.textContent = String(this.splitQty)
    if (range) range.value = String(this.splitQty)
    if (confirm) confirm.textContent = `确认 (${this.splitQty})`
  }

  private onInput = (e: Event): void => {
    const t = e.target as HTMLElement | null
    if (t?.hasAttribute('data-split-range')) {
      const v = Number((t as HTMLInputElement).value)
      this.splitQty = Math.max(1, Math.min(Math.max(1, this.splitTotal - 1), Math.floor(v) || 1))
      this.updateSplitDom()
    }
  }

  private onClick = (e: MouseEvent): void => {
    const t = e.target as HTMLElement | null
    if (!t) return

    if (t.closest('.sp-overlay')) {
      if ((t.classList.contains('sp-overlay')) || t.closest('[data-split-cancel]')) {
        const cb = this.splitCancelCb
        this.closeSplitOnly()
        cb?.()
        return
      }
      const preset = (t.closest('[data-split-preset]') as HTMLElement | null)?.dataset['splitPreset']
      if (preset) {
        if (preset === 'half') this.splitQty = Math.max(1, Math.floor(this.splitTotal / 2))
        else if (preset === 'min') this.splitQty = 1
        else this.splitQty = Math.max(1, this.splitTotal - 1)
        this.updateSplitDom()
        return
      }
      if (t.closest('[data-split-confirm]')) {
        const cb = this.splitCb
        const qty = this.splitQty
        this.close()
        cb?.(qty)
        return
      }
      return
    }

    if (t.closest('.ia-overlay')) {
      if (t.classList.contains('ia-overlay')) { this.close(); return }
      if (t.closest('.ia-close')) { this.close(); return }
      const btnEl = t.closest('[data-btn-idx]') as HTMLElement | null
      if (btnEl) {
        const idx = Number(btnEl.dataset['btnIdx'])
        const fn = this.buttons[idx]?.onClick
        if (fn) fn()
      }
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    const t = e.target as HTMLElement | null
    const head = t?.closest('.ia-head') as HTMLElement | null
    if (!head || t?.closest('.ia-close')) return
    e.preventDefault()
    this.panelDragging = true
    this.dragStartX = e.clientX
    this.dragStartY = e.clientY
    this.dragBaseX = this.offsetX
    this.dragBaseY = this.offsetY
    this.root.querySelector('.ia-overlay .panel')?.classList.add('dragging')
  }

  private onWindowPointerMove = (e: PointerEvent): void => {
    if (!this.panelDragging) return
    this.offsetX = this.dragBaseX + (e.clientX - this.dragStartX)
    this.offsetY = this.dragBaseY + (e.clientY - this.dragStartY)
    const panel = this.root.querySelector('.ia-overlay .panel') as HTMLElement | null
    if (panel) panel.style.transform = `translate(${this.offsetX}px, ${this.offsetY}px)`
  }

  private onWindowPointerUp = (): void => {
    if (!this.panelDragging) return
    this.panelDragging = false
    this.root.querySelector('.ia-overlay .panel')?.classList.remove('dragging')
  }
}

