/**
 * 直接移植 2D 版 GridContainer.svelte 的 activePress 状态机 + dragStore.ts 的全局拖拽生命周期。
 * 支持：180ms 长按或 12px 位移起拖、R 键旋转、Esc 取消、Shift+按下拖出一半、
 *      500ms 内双击快速转移、拖完 300ms 防误触、右键立即打开操作面板。
 */
import { gridItemFootprint, itemFootprint, slotAccepts, type EquipSlot } from '@gray-zone/inventory'
import { getItemDef } from '@gray-zone/items'
import type { ProfileData } from '@gray-zone/raid'
import { escHtml } from './gridComponents'
import type { ItemSource, StashGridKey } from './gridOps'
import {
  makeDragFromGrid,
  makeDragFromSlot,
  previewDrop,
  type ActiveDrag,
  type DropPreview,
  type DropTarget,
} from './gridOps'
import { deltaBg, deltaColor, fullName, itemGlyph, itemImage } from './itemMeta'

const VALID_GRID_KEYS = new Set<string>(['stash', 'bag', 'pockets', 'secure'])

export interface GridDragHost {
  getProfile: () => ProfileData
  canStartDrag?: () => boolean
  isMultiMode?: (containerId: string) => boolean
  onMultiToggle?: (containerId: string, uid: string) => void
  onOpenAction: (source: ItemSource) => void
  onQuickTransfer: (source: ItemSource) => void
  onCommitDrop: (drag: ActiveDrag, target: DropTarget, preview: DropPreview) => void
  notify: (message: string, bad?: boolean) => void
  onDragActiveChange?: (active: boolean) => void
}

interface PressState {
  source: ItemSource
  el: HTMLElement
  rect: DOMRect
  startX: number
  startY: number
  curX: number
  curY: number
  pointerId: number
  shiftKey: boolean
  timer: ReturnType<typeof setTimeout> | null
  started: boolean
}

interface ActiveDragView {
  drag: ActiveDrag
  grabFracX: number
  grabFracY: number
  sourceCellSize: number
  lastX: number
  lastY: number
  ghostEl: HTMLElement
  target: DropTarget | null
  preview: DropPreview | null
  footprintEl: HTMLElement | null
  footprintGrid: HTMLElement | null
  slotHighlightEl: HTMLElement | null
}

export class GridDragController {
  private press: PressState | null = null
  private active: ActiveDragView | null = null
  private lastDragEndAt = 0
  private pendingTapKey = ''
  private pendingTapTimer: ReturnType<typeof setTimeout> | null = null
  private root: HTMLElement | null = null
  private barEl: HTMLElement | null = null

  constructor(private host: GridDragHost) {}

  attach(root: HTMLElement): void {
    this.detach()
    this.root = root
    root.addEventListener('pointerdown', this.onPointerDown)
    root.addEventListener('contextmenu', this.onContextMenu)
  }

  detach(): void {
    if (this.root) {
      this.root.removeEventListener('pointerdown', this.onPointerDown)
      this.root.removeEventListener('contextmenu', this.onContextMenu)
      this.root = null
    }
    this.cancelActiveDrag()
    this.clearPress()
    this.clearPendingTap()
  }

  private clearPendingTap(): void {
    if (this.pendingTapTimer) clearTimeout(this.pendingTapTimer)
    this.pendingTapTimer = null
    this.pendingTapKey = ''
  }

  private sourceFromTarget(t: EventTarget | null): { source: ItemSource; el: HTMLElement; containerId?: StashGridKey } | null {
    if (!(t instanceof Element)) return null
    const placed = t.closest('.placed[data-uid]') as HTMLElement | null
    if (placed) {
      const cid = placed.dataset['source'] as StashGridKey | undefined
      const uid = placed.dataset['uid']
      if (cid && VALID_GRID_KEYS.has(cid) && uid) {
        return { source: { kind: 'grid', containerId: cid, uid }, el: placed, containerId: cid }
      }
      return null
    }
    const slotEl = t.closest('.slot[data-drop-slot]') as HTMLElement | null
    if (slotEl) {
      const slot = slotEl.dataset['dropSlot'] as EquipSlot | undefined
      if (!slot) return null
      const it = this.host.getProfile().loadout[slot]
      if (!it) return null
      return { source: { kind: 'slot', slot }, el: slotEl }
    }
    return null
  }

  private onContextMenu = (e: MouseEvent): void => {
    if (this.host.canStartDrag && !this.host.canStartDrag()) return
    const found = this.sourceFromTarget(e.target)
    if (!found) return
    e.preventDefault()
    e.stopPropagation()
    this.clearPendingTap()
    this.host.onOpenAction(found.source)
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.active || (this.host.canStartDrag && !this.host.canStartDrag())) return
    if (e.button !== undefined && e.button !== 0) return
    // 点在按钮/输入框等交互控件上不拦截（例如卸下按钮、整理按钮）
    if ((e.target as Element | null)?.closest?.('[data-act]')) return

    const found = this.sourceFromTarget(e.target)
    if (!found) return

    this.clearPress()
    this.press = {
      source: found.source,
      el: found.el,
      rect: found.el.getBoundingClientRect(),
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      pointerId: e.pointerId,
      shiftKey: e.shiftKey,
      timer: setTimeout(() => {
        if (this.press && !this.press.started) this.beginDrag(this.press.curX, this.press.curY)
      }, 180),
      started: false,
    }

    window.addEventListener('pointermove', this.onPressMove, { passive: true })
    window.addEventListener('pointerup', this.onPressUp)
    window.addEventListener('pointercancel', this.onPressCancel)
  }

  private onPressMove = (e: PointerEvent): void => {
    const p = this.press
    if (!p) return
    if (e.pointerId !== p.pointerId) return
    p.curX = e.clientX
    p.curY = e.clientY
    if (p.started) {
      this.updateDrag(e.clientX, e.clientY)
      return
    }
    if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 12) {
      this.beginDrag(e.clientX, e.clientY)
    }
  }

  private onPressUp = (e: PointerEvent): void => {
    const p = this.press
    if (!p) return
    if (e.pointerId !== p.pointerId) return
    this.clearPressListenersOnly()
    this.press = null

    if (p.started) {
      this.finishDrag(e.clientX, e.clientY)
      return
    }
    if (p.timer) clearTimeout(p.timer)
    if (Date.now() - this.lastDragEndAt < 300) return

    // 多选模式：点按切换选中
    if (p.source.kind === 'grid' && this.host.isMultiMode?.(p.source.containerId)) {
      this.host.onMultiToggle?.(p.source.containerId, p.source.uid)
      return
    }

    this.handleTap(p.source)
  }

  private onPressCancel = (e: PointerEvent): void => {
    if (this.press && e.pointerId !== this.press.pointerId) return
    const wasStarted = this.press?.started
    this.clearPress()
    if (wasStarted) this.cancelActiveDrag()
  }

  private clearPressListenersOnly(): void {
    window.removeEventListener('pointermove', this.onPressMove)
    window.removeEventListener('pointerup', this.onPressUp)
    window.removeEventListener('pointercancel', this.onPressCancel)
  }

  private clearPress(): void {
    if (this.press?.timer) clearTimeout(this.press.timer)
    this.press = null
    this.clearPressListenersOnly()
  }

  /** 2D onClickItem：双击（500ms 内，DOUBLE_MS = 500）快速转移，单击打开 ItemActionPanel */
  private handleTap(source: ItemSource): void {
    const key = source.kind === 'grid' ? `g:${source.containerId}:${source.uid}` : `s:${source.slot}`
    if (this.pendingTapKey === key && this.pendingTapTimer) {
      this.clearPendingTap()
      this.host.onQuickTransfer(source)
      return
    }
    this.clearPendingTap()
    this.pendingTapKey = key
    this.pendingTapTimer = setTimeout(() => {
      this.pendingTapTimer = null
      this.pendingTapKey = ''
      this.host.onOpenAction(source)
    }, 500)
  }

  private beginDrag(clientX: number, clientY: number): void {
    const p = this.press
    if (!p || p.started) return
    if (p.source.kind === 'grid' && this.host.isMultiMode?.(p.source.containerId)) {
      this.clearPress()
      return
    }
    p.started = true
    if (p.timer) { clearTimeout(p.timer); p.timer = null }

    const prof = this.host.getProfile()
    const lo = prof.loadout
    const baseDrag = p.source.kind === 'grid'
      ? makeDragFromGrid(lo, prof, p.source.containerId, p.source.uid)
      : makeDragFromSlot(lo, p.source.slot)
    if (!baseDrag) { this.clearPress(); return }

    if (p.shiftKey && baseDrag.count > 1) {
      baseDrag.qty = Math.max(1, Math.floor(baseDrag.count / 2))
    }

    const [baseW, baseH] = itemFootprint(baseDrag.itemId, baseDrag.rotated)
    let sourceCellSize = 32
    const gridParent = p.el.closest('[data-drop-grid]') as HTMLElement | null
    if (gridParent?.dataset['cellSize']) sourceCellSize = Number(gridParent.dataset['cellSize']) || 32
    else sourceCellSize = p.rect.width / baseW

    const origWpx = baseW * sourceCellSize
    const origHpx = baseH * sourceCellSize
    const grabFracX = Math.min(0.95, Math.max(0.05, (p.startX - p.rect.left) / Math.max(1, origWpx)))
    const grabFracY = Math.min(0.95, Math.max(0.05, (p.startY - p.rect.top) / Math.max(1, origHpx)))

    const ghostEl = document.createElement('div')
    ghostEl.className = 'gz2d ghost'
    ghostEl.style.setProperty('--ghost-color', deltaColor(baseDrag.itemId))
    ghostEl.setAttribute('aria-hidden', 'true')
    ghostEl.innerHTML = `<div class="ghost-inner">
        ${itemImage(baseDrag.itemId) ? `<img class="ghost-img" src="${escHtml(itemImage(baseDrag.itemId)!)}" alt="${escHtml(fullName(baseDrag.itemId))}" draggable="false" />` : `<span class="ghost-glyph">${itemGlyph(baseDrag.itemId)}</span>`}
      </div>
      ${baseDrag.qty > 1 ? `<span class="ghost-qty">×${baseDrag.qty}</span>` : ''}`
    document.body.appendChild(ghostEl)

    this.active = {
      drag: baseDrag,
      grabFracX,
      grabFracY,
      sourceCellSize,
      lastX: clientX,
      lastY: clientY,
      ghostEl,
      target: null,
      preview: null,
      footprintEl: null,
      footprintGrid: null,
      slotHighlightEl: null,
    }
    p.el.classList.add('drag-source-active')
    this.mountDragActionBar()
    window.addEventListener('keydown', this.onDragKeyDown, true)
    this.host.onDragActiveChange?.(true)
    this.updateDrag(clientX, clientY)
  }

  private findDropTarget(clientX: number, clientY: number): { target: DropTarget; gridEl: HTMLElement | null; cellSize: number } | null {
    const av = this.active
    if (!av) return null
    const el = document.elementFromPoint(clientX, clientY)
    if (!el) return null

    const slotEl = el.closest?.('[data-drop-slot]') as HTMLElement | null
    if (slotEl) {
      const slot = slotEl.getAttribute('data-drop-slot') as EquipSlot | null
      if (slot && slotAccepts(slot, av.drag.itemId)) {
        return { target: { kind: 'slot', slot }, gridEl: null, cellSize: 1 }
      }
      // 类型不匹配：继续往下找 grid（2D 原注释逻辑）
    }

    const gridEl = el.closest?.('[data-drop-grid]') as HTMLElement | null
    if (!gridEl) return null
    const cid = gridEl.getAttribute('data-drop-grid') ?? ''
    const cellSize = Number(gridEl.getAttribute('data-cell-size') ?? '40')
    if (!cid || !cellSize || !VALID_GRID_KEYS.has(cid)) return null

    const [w, h] = itemFootprint(av.drag.itemId, av.drag.rotated)
    const rect = gridEl.getBoundingClientRect()
    const topLeftX = clientX - av.grabFracX * w * cellSize
    const topLeftY = clientY - av.grabFracY * h * cellSize
    const rawX = Math.floor((topLeftX - rect.left) / cellSize)
    const rawY = Math.floor((topLeftY - rect.top) / cellSize)

    return { target: { kind: 'grid', containerId: cid as StashGridKey, x: rawX, y: rawY }, gridEl, cellSize }
  }

  private updateDrag(clientX: number, clientY: number): void {
    const av = this.active
    if (!av) return
    av.lastX = clientX
    av.lastY = clientY
    const { drag } = av
    const [w, h] = itemFootprint(drag.itemId, drag.rotated)
    const gw = w * av.sourceCellSize
    const gh = h * av.sourceCellSize
    av.ghostEl.style.left = `${clientX - av.grabFracX * gw}px`
    av.ghostEl.style.top = `${clientY - av.grabFracY * gh}px`
    av.ghostEl.style.width = `${gw}px`
    av.ghostEl.style.height = `${gh}px`

    // 清理旧目标高亮
    if (av.slotHighlightEl) {
      av.slotHighlightEl.classList.remove('drag-slot-valid', 'drag-slot-invalid')
      av.slotHighlightEl = null
    }
    if (av.footprintEl && (!av.footprintGrid || !av.footprintGrid.isConnected)) {
      av.footprintEl.remove()
      av.footprintEl = null
      av.footprintGrid = null
    }

    const found = this.findDropTarget(clientX, clientY)
    if (!found) {
      av.target = null
      av.preview = null
      av.ghostEl.classList.remove('valid', 'invalid')
      av.footprintEl?.remove()
      av.footprintEl = null
      av.footprintGrid = null
      return
    }

    const target: DropTarget = found.target.kind === 'grid'
      ? { kind: 'grid', containerId: found.target.containerId, x: found.target.x, y: found.target.y }
      : found.target
    const prof = this.host.getProfile()
    const preview = found.target.kind === 'grid'
      ? previewDrop(prof, drag, target, found.target.x, found.target.y)
      : previewDrop(prof, drag, target)

    av.target = target
    av.preview = preview
    av.ghostEl.classList.toggle('valid', preview.ok)
    av.ghostEl.classList.toggle('invalid', !preview.ok)

    if (target.kind === 'slot') {
      av.footprintEl?.remove()
      av.footprintEl = null
      av.footprintGrid = null
      const slotEl = document.querySelector(`[data-drop-slot="${target.slot}"]`) as HTMLElement | null
      if (slotEl) {
        slotEl.classList.add(preview.ok ? 'drag-slot-valid' : 'drag-slot-invalid')
        av.slotHighlightEl = slotEl
      }
    } else if (found.gridEl) {
      if (!av.footprintEl || av.footprintGrid !== found.gridEl) {
        av.footprintEl?.remove()
        const fp = document.createElement('div')
        fp.className = 'drop-footprint'
        found.gridEl.appendChild(fp)
        av.footprintEl = fp
        av.footprintGrid = found.gridEl
      }
      const cs = found.cellSize
      let fx = preview.x ?? target.x
      let fy = preview.y ?? target.y
      let fw = w
      let fh = h
      if (preview.mergeUid) {
        const grid = target.containerId === 'stash' ? prof.stash : prof.loadout[target.containerId]
        const mt = grid.items.find((i) => i.uid === preview.mergeUid)
        if (mt) {
          const [mw, mh] = gridItemFootprint(mt)
          fx = mt.x; fy = mt.y; fw = mw; fh = mh
        }
      }
      av.footprintEl.style.left = `${fx * cs}px`
      av.footprintEl.style.top = `${fy * cs}px`
      av.footprintEl.style.width = `${fw * cs}px`
      av.footprintEl.style.height = `${fh * cs}px`
      av.footprintEl.classList.toggle('invalid', !preview.ok)
      av.footprintEl.classList.toggle('merge', Boolean(preview.ok && preview.mergeUid))
    }
  }

  /** 直接移植 2D DragActionBar.svelte：拖拽中浮动的「旋转 / 取消」条（触屏无键盘也可旋转） */
  private mountDragActionBar(): void {
    this.barEl?.remove()
    const bar = document.createElement('div')
    bar.className = 'gz2d gz-drag-bar'
    bar.dataset['dragAction'] = '1'
    bar.setAttribute('aria-label', '拖拽操作')
    bar.innerHTML = `<div class="bar">
      <div class="hint">拖拽中 · 松开放置</div>
      <div class="btns">
        <button type="button" class="act rot" data-drag-rot aria-label="旋转"><span class="ico">⇄</span><span class="lbl" data-drag-rot-lbl>0°</span><span class="key">R</span></button>
        <button type="button" class="act cancel" data-drag-cancel aria-label="取消"><span class="ico">✕</span><span class="lbl">取消</span><span class="key">Esc</span></button>
      </div>
    </div>`
    bar.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement | null
      const rotBtn = t?.closest('[data-drag-rot]')
      const cancelBtn = t?.closest('[data-drag-cancel]')
      if (!rotBtn && !cancelBtn) return
      e.preventDefault()
      e.stopPropagation()
      if (cancelBtn) { this.cancelDrag(); return }
      const av = this.active
      if (!av) return
      av.drag = { ...av.drag, rotated: !av.drag.rotated }
      this.refreshDragActionBar()
      this.updateDrag(av.lastX, av.lastY)
    }, { passive: false })
    document.body.appendChild(bar)
    this.barEl = bar
    this.refreshDragActionBar()
  }

  private refreshDragActionBar(): void {
    if (!this.barEl || !this.active) return
    const deg = this.active.drag.rotated ? 90 : 0
    const rotBtn = this.barEl.querySelector('[data-drag-rot]')
    rotBtn?.classList.toggle('active', deg > 0)
    const lbl = this.barEl.querySelector('[data-drag-rot-lbl]')
    if (lbl) lbl.textContent = `${deg}°`
  }

  private onDragKeyDown = (e: KeyboardEvent): void => {
    const av = this.active
    if (!av) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      this.cancelDrag()
      return
    }
    if (e.key.toLowerCase() === 'r') {
      e.preventDefault()
      e.stopPropagation()
      av.drag = { ...av.drag, rotated: !av.drag.rotated }
      this.refreshDragActionBar()
      this.updateDrag(av.lastX, av.lastY)
    }
  }

  private finishDrag(clientX: number, clientY: number): void {
    const av = this.active
    if (!av) return
    this.updateDrag(clientX, clientY)
    const target = av.target
    const preview = av.preview
    const drag = av.drag

    this.cleanupDragDom()
    this.lastDragEndAt = Date.now()

    if (!target) return
    if (!preview || !preview.ok) {
      this.host.notify(preview?.reason ?? '此处放不下该物品', true)
      return
    }
    this.host.onCommitDrop(drag, target, preview)
  }

  cancelDrag(): void {
    if (!this.active && !this.press) return
    this.clearPress()
    this.cleanupDragDom()
    this.lastDragEndAt = Date.now()
  }

  private cancelActiveDrag(): void {
    this.cleanupDragDom()
  }

  private cleanupDragDom(): void {
    const av = this.active
    this.active = null
    this.barEl?.remove()
    this.barEl = null
    window.removeEventListener('keydown', this.onDragKeyDown, true)
    if (av) {
      av.ghostEl.remove()
      av.footprintEl?.remove()
      av.slotHighlightEl?.classList.remove('drag-slot-valid', 'drag-slot-invalid')
      document.querySelectorAll('.drag-source-active').forEach((el) => el.classList.remove('drag-source-active'))
      this.host.onDragActiveChange?.(false)
    }
  }

  get isDragging(): boolean {
    return Boolean(this.active)
  }
}
