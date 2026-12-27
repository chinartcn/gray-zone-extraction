import { getItemDef, type MedKind } from '@gray-zone/items'
import type { Loadout } from '@gray-zone/inventory'
import type { RaidState } from '@gray-zone/raid'
import { hasBleeding, totalHpRatio } from '@gray-zone/combat'
import { pickSmartMed, type SmartMedContext } from '../engine/loadoutOps'
import { esc, iconFor } from './format'

/** 轮盘中的一个药品种类项（同一 itemId 跨背包/口袋/安全箱合并计数） */
export interface MedGroup {
  itemId: string
  uid: string
  uids: string[]
  name: string
  count: number
  kind: MedKind
}

const KIND_ORDER: Record<MedKind, number> = { ifak: 0, bandage: 1, surgical: 2, painkiller: 3 }

/** 按治疗优先级聚合身上所有药品：急救包/止血类在前，绷带其次，手术包、止痛药随后 */
export function collectMedGroups(lo: Loadout): MedGroup[] {
  const byId = new Map<string, MedGroup>()
  const containers = [lo.pockets, lo.bag, lo.secure]
  for (const g of containers) {
    for (const it of g.items) {
      const med = getItemDef(it.itemId).med
      if (!med) continue
      const exist = byId.get(it.itemId)
      if (exist) {
        exist.count += it.count
        exist.uids.push(it.uid)
      } else {
        byId.set(it.itemId, {
          itemId: it.itemId,
          uid: it.uid,
          uids: [it.uid],
          name: getItemDef(it.itemId).name,
          count: it.count,
          kind: med.kind,
        })
      }
    }
  }
  return [...byId.values()].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.count - a.count)
}

/** 第 index 个扇区的标准角度（弧度）：正上方 -π/2 起，顺时针均分 */
export function wheelSlotAngle(index: number, total: number): number {
  if (total <= 0) return -Math.PI / 2
  return -Math.PI / 2 + (index / total) * Math.PI * 2
}

export function wheelItemPosition(index: number, total: number, radiusPx: number): { x: number; y: number } {
  const a = wheelSlotAngle(index, total)
  return { x: Math.cos(a) * radiusPx, y: Math.sin(a) * radiusPx }
}

/** 根据相对轮盘圆心的偏移返回最近扇区索引；落在死区或越界过远返回 -1 */
export function resolveWheelIndex(dx: number, dy: number, total: number, deadZonePx = 34): number {
  if (total <= 0) return -1
  const dist = Math.hypot(dx, dy)
  if (dist < deadZonePx) return -1
  const angle = Math.atan2(dy, dx)
  let best = -1
  let bestDiff = Infinity
  for (let i = 0; i < total; i++) {
    const sa = wheelSlotAngle(i, total)
    let diff = Math.abs(angle - sa)
    if (diff > Math.PI) diff = Math.PI * 2 - diff
    if (diff < bestDiff) {
      bestDiff = diff
      best = i
    }
  }
  return best
}

/** 推荐药品在 groups 中的下标（找不到返回 -1） */
export function recommendedGroupIndex(groups: readonly MedGroup[], lo: Loadout, ctx: SmartMedContext): number {
  const pick = pickSmartMed(lo, ctx)
  if (!pick) return -1
  return groups.findIndex((g) => g.uids.includes(pick.uid))
}

export function smartContextOf(state: RaidState): SmartMedContext {
  const p = state.player
  const blackLimb = Object.values(p.health.parts).some((part) => part.hp <= 0)
  return { bleeding: hasBleeding(p.health), hpRatio: totalHpRatio(p.health), blackLimb }
}

export interface MedWheelHost {
  getState: () => RaidState | null
  useMed: (itemUid: string, name: string) => void
}

/**
 * 环形药品轮盘（借鉴 2D MedWheel）：
 * - 触屏：长按「治疗」键呼出，手指滑动方向选药，松开使用；点按治疗键仍是智能选药。
 * - 桌面：按住 H 呼出，移动鼠标（含指针锁定下 movementX/Y）选方向，松开 H 使用；未移动则智能选药。
 */
export class MedWheel {
  readonly root: HTMLElement
  private disc: HTMLElement
  private centerLabel: HTMLElement
  private groups: MedGroup[] = []
  private cx = 0
  private cy = 0
  private selectedIndex = -1
  private mode: 'touch' | 'key' = 'touch'
  private cursor = { x: 0, y: 0 }

  constructor(parent: HTMLElement, private host: MedWheelHost) {
    this.root = document.createElement('div')
    this.root.className = 'med-wheel-layer'
    this.root.dataset.testid = 'med-wheel'
    this.root.style.display = 'none'
    this.root.innerHTML = `
      <div class="med-wheel-disc"></div>
      <div class="med-wheel-center">滑动选择药品<br/>回中取消/智能</div>
    `
    parent.appendChild(this.root)
    this.disc = this.root.querySelector('.med-wheel-disc')!
    this.centerLabel = this.root.querySelector('.med-wheel-center')!

    // 键盘模式下允许直接点击某个药品卡立即使用
    this.root.addEventListener('click', (ev) => {
      if (this.mode !== 'key') return
      const itemEl = (ev.target as HTMLElement).closest('.med-wheel-item') as HTMLElement | null
      if (!itemEl || !this.isOpen) return
      const idx = Number(itemEl.dataset['mwIndex'])
      const g = this.groups[idx]
      if (!g) return
      this.close(false)
      this.host.useMed(g.uid, g.name)
    })
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none'
  }

  get selectedItemId(): string | null {
    return this.selectedIndex >= 0 ? this.groups[this.selectedIndex]?.itemId ?? null : null
  }

  private radiusPx(): number {
    return window.innerHeight < 520 || window.innerWidth < 600 ? 88 : 112
  }

  /** 返回 false 表示身上无药品未打开 */
  open(clientX: number, clientY: number, mode: 'touch' | 'key'): boolean {
    const st = this.host.getState()
    if (!st || st.status !== 'active') return false
    this.groups = collectMedGroups(st.player.loadout)
    if (this.groups.length === 0) return false

    this.mode = mode
    const r = this.radiusPx()
    const margin = r + 58
    const cyRaw = mode === 'touch' ? clientY - 78 : clientY
    this.cx = Math.max(margin, Math.min(window.innerWidth - margin, clientX))
    this.cy = Math.max(margin, Math.min(window.innerHeight - margin, cyRaw))
    this.cursor = { x: this.cx, y: this.cy }
    this.selectedIndex = -1

    const discSize = (r + 52) * 2
    this.disc.style.width = `${discSize}px`
    this.disc.style.height = `${discSize}px`
    this.disc.style.left = `${this.cx}px`
    this.disc.style.top = `${this.cy}px`
    this.centerLabel.style.left = `${this.cx}px`
    this.centerLabel.style.top = `${this.cy}px`

    const recIdx = recommendedGroupIndex(this.groups, st.player.loadout, smartContextOf(st))
    this.root.querySelectorAll('.med-wheel-item').forEach((el) => el.remove())
    this.groups.forEach((g, i) => {
      const pos = wheelItemPosition(i, this.groups.length, r)
      const el = document.createElement('div')
      el.className = `med-wheel-item ${i === recIdx ? 'recommended' : ''}`
      el.dataset['mwIndex'] = String(i)
      el.dataset['itemId'] = g.itemId
      if (this.mode === 'key') el.style.pointerEvents = 'auto'
      el.style.left = `${this.cx + pos.x}px`
      el.style.top = `${this.cy + pos.y}px`
      el.innerHTML = `
        <img src="${iconFor(g.itemId)}" alt=""/>
        <div class="mw-name">${esc(g.name)}</div>
        <div class="mw-count">×${g.count}</div>
        ${i === recIdx ? '<div class="mw-rec">★ 推荐</div>' : ''}
      `
      this.root.appendChild(el)
    })

    this.root.dataset.mode = mode
    this.root.style.display = 'block'
    this.updateCenterText()
    return true
  }

  updatePointer(clientX: number, clientY: number): void {
    if (!this.isOpen) return
    const dx = clientX - this.cx
    const dy = clientY - this.cy
    this.setSelected(resolveWheelIndex(dx, dy, this.groups.length))
  }

  /** 桌面键盘模式：兼容指针锁定时的相对位移 */
  moveByDelta(mx: number, my: number): void {
    if (!this.isOpen || this.mode !== 'key') return
    this.cursor.x += mx
    this.cursor.y += my
    this.updatePointer(this.cursor.x, this.cursor.y)
  }

  private setSelected(idx: number): void {
    if (idx === this.selectedIndex) return
    this.selectedIndex = idx
    this.root.querySelectorAll('.med-wheel-item').forEach((el) => {
      const i = Number((el as HTMLElement).dataset['mwIndex'])
      el.classList.toggle('selected', i === idx)
    })
    this.updateCenterText()
  }

  private updateCenterText(): void {
    const g = this.selectedIndex >= 0 ? this.groups[this.selectedIndex] : null
    this.centerLabel.innerHTML = g
      ? `<b style="font-size:11px;color:#6ee7b7">${esc(g.name)}</b><span>×${g.count}</span>`
      : '滑动选择药品<br/><span style="font-size:9px;color:#8ea897">金框为当前推荐</span>'
  }

  /**
   * commit=true 松开确认：有选中扇区用该药品；无选中（未拖出死区）回落到智能选药。
   * commit=false 强制取消。
   */
  close(commit: boolean): void {
    if (!this.isOpen) return
    const st = this.host.getState()
    const chosen = commit && this.selectedIndex >= 0 ? this.groups[this.selectedIndex] : null
    this.root.style.display = 'none'
    this.groups = []
    this.selectedIndex = -1
    if (!commit || !st || st.status !== 'active') return

    if (chosen) {
      this.host.useMed(chosen.uid, chosen.name)
    } else {
      const pick = pickSmartMed(st.player.loadout, smartContextOf(st))
      if (pick) this.host.useMed(pick.uid, pick.name)
    }
  }

  destroy(): void {
    this.root.remove()
  }
}
