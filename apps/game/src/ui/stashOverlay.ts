/**
 * 仓库全屏面板：布局与交互移植自 2D 版 StashPanel.svelte。
 * - 左栏：5 个装备槽（EquipmentSlot 样式，可拖拽/点按/双击卸下）+ 3D 装备检视
 * - 中栏：背包、口袋、安全箱容器卡（完整 GridContainer 网格，可互拖、整理、拆分）
 * - 右栏：10×24 仓库大网格（拖动吸附、R 旋转、合并堆叠、整理、多选出售、分类筛选、搜索）
 * - 点按物品弹出 2D ItemActionPanel（可拖标题栏），「拆分」弹出 2D ItemSplitDialog。
 */
import { type EquipSlot, type GridItem } from '@gray-zone/inventory'
import { getItemDef, tryGetItemDef } from '@gray-zone/items'
import {
  autoKitFromStash,
  equipFromStash,
  moveStashItemToLoadout,
  sellStashItem,
  sellUnitPrice,
  stowLoadoutToStash,
  unequipToStash,
  type ProfileData,
} from '@gray-zone/raid'
import { bestEquipSlot } from '../engine/loadoutOps'
import { gridContainerHtml, containerCardHtml, equipmentSlotHtml, escHtml } from './grid/gridComponents'
import { GridDragController } from './grid/dragController'
import { ItemActionOverlay, type PanelActionBtn } from './grid/itemActionOverlay'
import { fullName } from './grid/itemMeta'
import {
  applyDropToProfile,
  arrangeGridContainer,
  getGridOf,
  gridUsage,
  makeDragFromGrid,
  mergeGridStacks,
  previewDrop,
  splitGridStack,
  type ActiveDrag,
  type CarryKey,
  type DropPreview,
  type DropTarget,
  type ItemSource,
  type StashGridKey,
} from './grid/gridOps'

export interface StashOverlayHost {
  getProfile: () => ProfileData
  setProfile: (p: ProfileData) => void
  notify: (msg: string, bad?: boolean) => void
  onPreviewModel: (modelKey: string, label: string) => void
  onClose: () => void
  onOpenTrader: () => void
}

const EQUIP_SLOTS: { slot: EquipSlot; label: string }[] = [
  { slot: 'primary', label: '主武器' },
  { slot: 'secondary', label: '副武器' },
  { slot: 'helmet', label: '头盔' },
  { slot: 'armor', label: '护甲' },
  { slot: 'backpack', label: '背包' },
]

type FilterKey = 'all' | 'weapon' | 'gear' | 'ammo' | 'meds' | 'loot'
const FILTER_TABS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'weapon', label: '武器' },
  { key: 'gear', label: '护具背包' },
  { key: 'ammo', label: '弹药' },
  { key: 'meds', label: '医疗' },
  { key: 'loot', label: '贵重杂物' },
]

function matchesFilter(item: GridItem, f: FilterKey): boolean {
  if (f === 'all') return true
  const cat = getItemDef(item.itemId).category
  if (f === 'weapon') return cat === 'weapon'
  if (f === 'gear') return cat === 'armor' || cat === 'helmet' || cat === 'backpack'
  return cat === f || (f === 'loot' && cat === 'key')
}

export class StashOverlay {
  readonly root: HTMLDivElement
  private drag: GridDragController
  private actions: ItemActionOverlay
  private _isOpen = false

  private filter: FilterKey = 'all'
  private search = ''
  private multiContainer: StashGridKey | null = null
  private selectedUids = new Set<string>()
  private lastPreviewKey = ''

  constructor(container: HTMLElement, private host: StashOverlayHost) {
    this.root = document.createElement('div')
    this.root.className = 'stash-screen gz2d'
    this.root.style.display = 'none'
    this.root.dataset['testid'] = 'stash-screen'
    container.appendChild(this.root)

    this.drag = new GridDragController({
      getProfile: () => this.host.getProfile(),
      canStartDrag: () => this._isOpen && !this.actions.isOpen,
      isMultiMode: (cid) => this.multiContainer === cid,
      onMultiToggle: (_cid, uid) => this.toggleMultiSelect(uid),
      onOpenAction: (src) => this.openItemAction(src),
      onQuickTransfer: (src) => this.quickTransfer(src),
      onCommitDrop: (d, t, p) => this.commitDrop(d, t, p),
      notify: (m, b) => this.host.notify(m, b),
      onDragActiveChange: (active) => { if (active) this.actions.close() },
    })
    this.drag.attach(this.root)

    this.actions = new ItemActionOverlay(document.body)

    this.root.addEventListener('click', this.onClick)
    this.root.addEventListener('input', this.onInput)
    this.root.addEventListener('mouseover', this.onMouseOver)
    window.addEventListener('keydown', this.onKeyDown, true)
  }

  get isOpen(): boolean {
    return this._isOpen
  }

  open(focusItem?: { key: StashGridKey; uid: string }): void {
    this._isOpen = true
    this.lastPreviewKey = ''
    this.multiContainer = null
    this.selectedUids.clear()
    this.actions.close()
    this.root.style.display = ''
    this.render()
    const it = focusItem
      ? getGridOf(this.host.getProfile().loadout, this.host.getProfile(), focusItem.key).items.find((x) => x.uid === focusItem.uid)
      : null
    if (it) this.previewModel(it)
    else {
      const lo = this.host.getProfile().loadout
      const first = lo.primary ?? lo.armor ?? this.host.getProfile().stash.items[0]
      if (first) this.previewModel(first)
    }
  }

  close(): void {
    if (!this._isOpen) return
    this.drag.cancelDrag()
    this.actions.close()
    this._isOpen = false
    this.root.style.display = 'none'
    this.host.onClose()
  }

  /** 刷新面板内容（数据变更后调用） */
  render(): void {
    if (!this._isOpen) return
    this.lastPreviewKey = ''
    this.renderStaticShell()
    this.renderDynamicRegions()
  }

  /** 仅刷新网格区，保持搜索框焦点与光标不丢 */
  private renderDynamicRegions(): void {
    const p = this.host.getProfile()
    const lo = p.loadout
    const compact = window.innerHeight < 520 || window.innerWidth < 760
    const cellCarry = compact ? 19 : 26

    const eqCol = this.root.querySelector('[data-region="equip"]')
    if (eqCol) {
      eqCol.querySelectorAll('.slot').forEach((el) => el.remove())
      const anchor = eqCol.querySelector('.preview-card')
      const slotsHtml = EQUIP_SLOTS.map(({ slot, label }) => equipmentSlotHtml(slot, lo[slot], label, compact ? 68 : 92, compact ? 54 : 78)).join('')
      anchor?.insertAdjacentHTML('beforebegin', slotsHtml)
    }

    const contCol = this.root.querySelector('[data-region="containers"]') as HTMLElement | null
    if (contCol) {
      contCol.innerHTML = [
        containerCardHtml({ label: '口袋', containerId: 'pockets', grid: lo.pockets, cellSize: cellCarry }),
        containerCardHtml({ label: '背包', containerId: 'bag', itemId: lo.backpack?.itemId ?? null, grid: lo.bag, cellSize: cellCarry }),
        containerCardHtml({ label: '安全箱', containerId: 'secure', fixedColor: '#FFC107', fixedGlyph: '🔒', grid: lo.secure, cellSize: cellCarry }),
      ].join('')
      // 给容器卡内的网格补上「整理」小按钮（2D GridContainer arrangeable）
      for (const key of ['bag', 'pockets', 'secure'] as const) {
        const gEl = contCol.querySelector(`[data-drop-grid="${key}"]`)
        if (!gEl) continue
        const wrap = gEl.parentElement?.parentElement // .gzc-wrap
        const g = lo[key]
        if (wrap && g.items.length > 0 && wrap.querySelector('.multi-bar') === null) {
          wrap.insertAdjacentHTML('afterbegin', `<div class="multi-bar"><button type="button" class="arrange-btn" data-act="arrange-grid" data-grid-key="${key}" title="整理当前容器">⚏ 整理</button></div>`)
        }
      }
    }

    const stashBody = this.root.querySelector('[data-region="stash-body"]') as HTMLElement | null
    if (stashBody) {
      const bodyW = stashBody.clientWidth || 420
      // 与 2D StashPanel.svelte stashCell 公式一致：桌面铺满、26~64 钳制
      const cell = compact
        ? Math.max(20, Math.min(30, Math.floor((bodyW - 14) / 10)))
        : Math.max(26, Math.min(64, Math.floor((bodyW - 20) / 10)))
      const dimmed = new Set<string>()
      for (const it of p.stash.items) {
        const okF = matchesFilter(it, this.filter)
        const okQ = !this.search.trim() || fullName(it.itemId).toLowerCase().includes(this.search.trim().toLowerCase())
        if (!okF || !okQ) dimmed.add(it.uid)
      }
      stashBody.innerHTML = gridContainerHtml({
        grid: p.stash,
        containerId: 'stash',
        cellSize: cell,
        multi: true,
        multiActive: this.multiContainer === 'stash',
        selectedUids: this.selectedUids,
        dimmedUids: dimmed,
      })
    }

    // 顶部与底部信息
    const valueEl = this.root.querySelector('[data-region="stash-value"]')
    if (valueEl) {
      const val = p.stash.items.reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0)
      valueEl.textContent = `₽${val.toLocaleString()}`
    }
    const usageEl = this.root.querySelector('[data-region="stash-usage"]')
    if (usageEl) {
      const u = gridUsage(p.stash)
      usageEl.textContent = `${p.stash.items.length} 组 · ${Math.round(u.ratio * 100)}% 占用`
    }
    this.root.querySelectorAll('[data-filter]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset['filter'] === this.filter)
    })
    const tabs = this.root.querySelector('[data-region="stash-tabs"]')
    if (tabs) {
      // 更新各分类计数小角标
      tabs.querySelectorAll('[data-filter]').forEach((el) => {
        const btn = el as HTMLElement
        const f = (btn.dataset['filter'] ?? 'all') as FilterKey
        const label = FILTER_TABS.find((t) => t.key === f)?.label ?? f
        const count = f === 'all' ? p.stash.items.length : p.stash.items.filter((it) => matchesFilter(it, f)).length
        btn.innerHTML = `${label}<span class="stab-count">${count}</span>`
      })
    }
  }

  private renderStaticShell(): void {
    this.root.innerHTML = `<div class="spanel" data-testid="stash-panel">
      <header class="sp-head">
        <span class="badge">仓库</span>
        <span class="head-hint">仓库与出战装备 · 拖动整理 / R 旋转 / 双击快转 / 点按操作</span>
        <div class="head-right">
          <button type="button" class="h-btn" data-act="auto-kit-stash" title="自动从仓库配装">⚡ 一键配装</button>
          <button type="button" class="h-btn" data-act="stow-all" title="把身上装备和口袋背包物品收回仓库">收进仓库</button>
          <button type="button" class="h-btn" data-act="open-trader-from-stash">交易行 ₽</button>
          <div class="total"><span class="total-label">仓库估值</span><span class="total-value" data-region="stash-value">₽0</span></div>
          <button type="button" class="close-btn" data-act="close-stash" aria-label="关闭仓库">✕</button>
        </div>
      </header>
      <div class="s-body">
        <aside class="col-equipment" data-region="equip">
          <div class="equip-subhead">装备槽</div>
          <div class="preview-card">
            <div class="use-bar" style="padding-bottom:3px">3D 检视 · 悬停物品</div>
            <div id="preview-wrap"></div>
          </div>
        </aside>
        <main class="col-containers" data-region="containers"></main>
        <aside class="col-stash">
          <div class="stash-head">
            <span class="sh-title">仓库</span>
            <div class="sh-actions">
              <button type="button" class="sh-btn" data-act="arrange-stash" data-testid="arrange-stash-btn" title="合并堆叠并按面积紧凑排列">整理</button>
              <span class="sh-page" data-region="stash-usage"></span>
            </div>
          </div>
          <div class="stash-body" data-region="stash-body"></div>
          <div class="stash-tabs" data-region="stash-tabs">
            ${FILTER_TABS.map((t) => `<button type="button" class="stab${this.filter === t.key ? ' active' : ''}" data-filter="${t.key}">${t.label}</button>`).join('')}
            <input class="stash-search" type="search" placeholder="搜索物品…" data-stash-search value="${escHtml(this.search)}" style="margin-left:auto" />
          </div>
        </aside>
      </div>
    </div>`
  }

  private previewModel(it: GridItem): void {
    const def = tryGetItemDef(it.itemId)
    if (!def?.modelKey) return
    if (this.lastPreviewKey === `${def.modelKey}:${it.itemId}`) return
    this.lastPreviewKey = `${def.modelKey}:${it.itemId}`
    this.host.onPreviewModel(def.modelKey, def.name)
  }

  private toggleMultiSelect(uid: string): void {
    if (this.selectedUids.has(uid)) this.selectedUids.delete(uid)
    else this.selectedUids.add(uid)
    this.renderDynamicRegions()
  }

  private applyAndRefresh(next: ProfileData, message?: string, bad = false): boolean {
    this.host.setProfile(next)
    this.renderDynamicRegions()
    if (message) this.host.notify(message, bad)
    return !bad
  }

  private commitDrop(drag: ActiveDrag, target: DropTarget, preview: DropPreview): void {
    const cur = this.host.getProfile()
    const res = applyDropToProfile(cur, drag, target, preview)
    if (res.ok) {
      this.applyAndRefresh(res.profile)
      if (res.message && res.message !== '已移动') this.host.notify(res.message)
    } else {
      this.host.notify(res.message, true)
    }
  }

  private findItemAndContext(src: ItemSource): { item: GridItem; label: string } | null {
    const p = this.host.getProfile()
    if (src.kind === 'slot') {
      const it = p.loadout[src.slot]
      if (!it) return null
      return { item: it, label: `装备栏 · ${EQUIP_SLOTS.find((s) => s.slot === src.slot)?.label ?? ''}` }
    }
    const g = getGridOf(p.loadout, p, src.containerId)
    const it = g.items.find((x) => x.uid === src.uid)
    if (!it) return null
    const labelMap: Record<StashGridKey, string> = { stash: '仓库', bag: '背包内', pockets: '口袋', secure: '安全箱' }
    return { item: it, label: labelMap[src.containerId] }
  }

  private openItemAction(src: ItemSource): void {
    if (!this._isOpen) return
    this.drag.cancelDrag()
    const found = this.findItemAndContext(src)
    if (!found) return
    const { item } = found
    this.previewModel(item)
    const p = this.host.getProfile()
    const def = getItemDef(item.itemId)
    const btns: PanelActionBtn[] = []

    const closeThen = (fn: () => void) => () => { this.actions.close(); fn() }

    if (src.kind === 'slot') {
      btns.push({
        label: '卸下装备', accent: 'green',
        onClick: closeThen(() => {
          const r = unequipToStash(p, src.slot)
          if (r.ok) this.applyAndRefresh(r.profile, `已卸下 ${def.name}`)
          else this.host.notify(src.slot === 'backpack' ? '背包内物品过多，无法卸下' : '仓库空间不足，无法卸下', true)
        }),
      })
      if (def.category === 'weapon') {
        const other: EquipSlot = src.slot === 'primary' ? 'secondary' : 'primary'
        btns.push({
          label: other === 'secondary' ? '换到副武器' : '换到主武器',
          onClick: closeThen(() => {
            const drag: ActiveDrag = { source: src, itemId: item.itemId, count: 1, qty: 1, rotated: false }
            const r = applyDropToProfile(p, drag, { kind: 'slot', slot: other })
            if (r.ok) this.applyAndRefresh(r.profile, r.message)
            else this.host.notify(r.message, true)
          }),
        })
      }
    } else {
      const fromKey = src.containerId
      const doMoveTo = (toKey: StashGridKey) => closeThen(() => {
        const drag = makeDragFromGrid(p.loadout, p, fromKey, item.uid)
        if (!drag) return
        const r = applyDropToProfile(p, drag, { kind: 'grid', containerId: toKey, x: 0, y: 0 })
        if (r.ok) this.applyAndRefresh(r.profile)
        else this.host.notify(r.message, true)
      })

      // 装备按钮（带旧 E2E data-act="equip-stash" 锚点）
      const eqSlot = bestEquipSlot(item.itemId, p.loadout)
      if (eqSlot) {
        btns.push({
          label: '装备', accent: 'green',
          attrs: `data-act="equip-stash" data-uid="${escHtml(item.uid)}"`,
          onClick: closeThen(() => {
            if (fromKey === 'stash') {
              const r = equipFromStash(p, item.uid, eqSlot)
              if (r.ok) this.applyAndRefresh(r.profile, `已装备 ${def.name}`)
              else this.host.notify('无法装备（栏位不符或旧装备放不下）', true)
            } else {
              const drag = makeDragFromGrid(p.loadout, p, fromKey, item.uid)!
              const r = applyDropToProfile(p, drag, { kind: 'slot', slot: eqSlot })
              if (r.ok) this.applyAndRefresh(r.profile, r.message)
              else this.host.notify(r.message, true)
            }
          }),
        })
      }

      if (fromKey !== 'bag' && p.loadout.bag.width > 0) btns.push({ label: '→ 背包', onClick: doMoveTo('bag') })
      if (fromKey !== 'pockets') btns.push({ label: '→ 口袋', onClick: doMoveTo('pockets') })
      if (fromKey !== 'secure') {
        btns.push({
          label: '→ 保险箱', accent: 'amber',
          attrs: `data-act="to-secure" data-uid="${escHtml(item.uid)}"`,
          onClick: doMoveTo('secure'),
        })
      }
      if (fromKey !== 'stash') {
        btns.push({ label: '→ 仓库', accent: 'green', onClick: doMoveTo('stash') })
      }

      if (fromKey === 'stash') {
        btns.push({
          label: `出售 ₽${sellUnitPrice(item).toLocaleString()}`, accent: 'amber',
          onClick: closeThen(() => {
            const r = sellStashItem(p, item.uid)
            if (r.ok) this.applyAndRefresh(r.profile, r.message)
            else this.host.notify(r.message, true)
          }),
        })
        const sameStacks = p.stash.items.filter((i) => i.itemId === item.itemId).length
        if (sameStacks > 1 && def.stackMax > 1) {
          btns.push({
            label: '合并散堆', accent: 'green',
            onClick: closeThen(() => {
              const r = mergeGridStacks(p.stash, item.itemId)
              if (r.ok) this.applyAndRefresh({ ...p, stash: r.grid }, r.message)
              else this.host.notify(r.message, true)
            }),
          })
        }
      }

      if (item.count > 1) {
        btns.push({
          label: '拆分', accent: 'cyan',
          onClick: () => {
            this.actions.openSplit(def.name, item.count, (qty) => {
              const cur = this.host.getProfile()
              const r = splitGridStack(cur, fromKey, item.uid, qty)
              if (r.ok) this.applyAndRefresh(r.profile, r.message)
              else this.host.notify(r.message, true)
            }, () => {
              this.openItemAction(src)
            })
          },
        })
      }
    }

    if (btns.length === 0) return
    const extraParts: string[] = [`单重 ${def.weight}kg · 共 ${item.count} 件`]
    if (item.durability !== undefined && def.protection) extraParts.push(`耐久 ${Math.round(item.durability)}/${def.protection.maxDurability}`)
    if (item.ammoLoaded !== undefined) extraParts.push(`膛内 ${item.ammoLoaded} 发`)

    this.actions.open({
      item,
      buttons: btns,
      extraMeta: extraParts.join(' · '),
    })
  }

  /** 双击快速转移（移植 2D quickTransfer 规则） */
  private quickTransfer(src: ItemSource): void {
    const p = this.host.getProfile()
    if (src.kind === 'slot') {
      const r = unequipToStash(p, src.slot)
      if (r.ok) this.applyAndRefresh(r.profile)
      else this.host.notify('仓库空间不足，无法卸下', true)
      return
    }
    const g = getGridOf(p.loadout, p, src.containerId)
    const it = g.items.find((i) => i.uid === src.uid)
    if (!it) return

    if (src.containerId !== 'stash') {
      const drag = makeDragFromGrid(p.loadout, p, src.containerId, src.uid)!
      const r = applyDropToProfile(p, drag, { kind: 'grid', containerId: 'stash', x: 0, y: 0 })
      if (r.ok) this.applyAndRefresh(r.profile, `→ 仓库 · ${fullName(it.itemId)}`)
      else this.host.notify('仓库已满', true)
      return
    }

    // 仓库双击：装备类优先穿到空装备槽，否则按 背包→口袋→安全箱 顺序快速放入
    const eqCandidates: EquipSlot[] = []
    if (getItemDef(it.itemId).category === 'weapon') eqCandidates.push('primary', 'secondary')
    else if (it.itemId && bestEquipSlot(it.itemId, p.loadout)) eqCandidates.push(bestEquipSlot(it.itemId, p.loadout)!)
    for (const s of eqCandidates) {
      if (!p.loadout[s]) {
        const r = equipFromStash(p, it.uid, s)
        if (r.ok) {
          this.applyAndRefresh(r.profile, `→ 装备 · ${fullName(it.itemId)}`)
          return
        }
      }
    }
    for (const dest of ['bag', 'pockets', 'secure'] as CarryKey[]) {
      if (dest === 'bag' && p.loadout.bag.width === 0) continue
      const r = moveStashItemToLoadout(p, it.uid, dest)
      if (r.ok) {
        const label = dest === 'bag' ? '背包' : dest === 'pockets' ? '口袋' : '安全箱'
        this.applyAndRefresh(r.profile, `→ ${label} · ${fullName(it.itemId)}`)
        return
      }
    }
    this.host.notify('背包/口袋空间不足', true)
  }

  private sellMultiSelected(): void {
    let cur = this.host.getProfile()
    let totalEarned = 0
    let sold = 0
    for (const uid of [...this.selectedUids]) {
      const r = sellStashItem(cur, uid)
      if (r.ok) {
        cur = r.profile
        totalEarned += r.earned
        sold++
      }
    }
    this.multiContainer = null
    this.selectedUids.clear()
    if (sold > 0) this.applyAndRefresh(cur, `已出售 ${sold} 组物品，获得 ₽${totalEarned.toLocaleString()}`)
    else this.renderDynamicRegions()
  }

  private onClick = (e: MouseEvent): void => {
    if (!this._isOpen) return
    const t = e.target as HTMLElement | null
    if (!t) return
    // 网格上的物品点击由 GridDragController 处理，避免冲突
    if (t.closest('.placed') && !t.closest('[data-act]')) return

    const filterBtn = t.closest('[data-filter]') as HTMLElement | null
    if (filterBtn) {
      this.filter = (filterBtn.dataset['filter'] as FilterKey) ?? 'all'
      this.renderDynamicRegions()
      return
    }

    const actEl = t.closest('[data-act]') as HTMLElement | null
    if (!actEl) return
    const act = actEl.dataset['act']
    const p = this.host.getProfile()

    if (act === 'close-stash') { this.close(); return }
    if (act === 'open-trader-from-stash') {
      this.close()
      this.host.onOpenTrader()
      return
    }
    if (act === 'arrange-stash') {
      const r = arrangeGridContainer(p.stash)
      if (r.ok) this.applyAndRefresh({ ...p, stash: r.grid }, r.message)
      else this.host.notify(r.message, true)
      return
    }
    if (act === 'arrange-grid') {
      const key = (actEl.dataset['gridKey'] ?? 'bag') as StashGridKey
      const g = getGridOf(p.loadout, p, key)
      const r = arrangeGridContainer(g)
      if (r.ok) this.applyAndRefresh(key === 'stash' ? { ...p, stash: r.grid } : { ...p, loadout: { ...p.loadout, [key]: r.grid } }, r.message)
      else this.host.notify(r.message, true)
      return
    }
    if (act === 'multi-toggle') {
      const key = (actEl.dataset['gridKey'] ?? 'stash') as StashGridKey
      this.multiContainer = this.multiContainer === key ? null : key
      this.selectedUids.clear()
      this.renderDynamicRegions()
      return
    }
    if (act === 'multi-cancel') {
      this.multiContainer = null
      this.selectedUids.clear()
      this.renderDynamicRegions()
      return
    }
    if (act === 'multi-sell') { this.sellMultiSelected(); return }
    if (act === 'auto-kit-stash') {
      const r = autoKitFromStash(this.host.getProfile())
      this.applyAndRefresh(r.profile, r.message)
      return
    }
    if (act === 'stow-all') {
      const r = stowLoadoutToStash(this.host.getProfile())
      this.applyAndRefresh(r.profile, `已把 ${r.movedCount} 组物品收回仓库`)
    }
  }

  private onInput = (e: Event): void => {
    const t = e.target as HTMLInputElement | null
    if (t?.hasAttribute('data-stash-search')) {
      this.search = t.value
      this.renderDynamicRegions()
    }
  }

  private onMouseOver = (e: MouseEvent): void => {
    if (this.drag.isDragging) return
    if (window.matchMedia('(pointer: coarse)').matches) return
    const t = (e.target as HTMLElement | null)?.closest('.placed') as HTMLElement | null
    if (!t) return
    const cid = t.dataset['source'] as StashGridKey | undefined
    const uid = t.dataset['uid']
    if (!cid || !uid) return
    const p = this.host.getProfile()
    const g = cid === 'stash' ? p.stash : p.loadout[cid]
    if (!g || typeof g.items === 'undefined') return
    const it = g.items.find((i) => i.uid === uid)
    if (it) this.previewModel(it)
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this._isOpen) return
    if (e.key !== 'Escape') return
    if (this.drag.isDragging) return // 拖拽中 Esc 由 dragController 捕获阶段拦截取消拖动
    if (this.actions.isSplitOpen || this.actions.isOpen) {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.actions.close()
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    this.close()
  }
}
