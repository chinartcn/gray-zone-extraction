import type { EquipSlot, Loadout } from '@gray-zone/inventory'
import { getItemDef } from '@gray-zone/items'
import type { RaidCommand, RaidEvent, RaidState } from '@gray-zone/raid'
import { getContainerDisplayName } from '@gray-zone/raid'
import { drawMapCanvas } from '../world/mapCanvas'
import type { MapDefinition } from '../world/mapLayout'
import { equipCarriedItem, findCarriedGridOf, moveBetweenCarryGrids, unequipSlot, type CarryGridKey } from '../engine/loadoutOps'
import { esc, iconFor, loadoutSummary, renderGridHtml, tooltipHtml } from './format'

export interface ModalHost {
  getState: () => RaidState | null
  map: MapDefinition
  runCommands: (cmds: RaidCommand[]) => RaidEvent[]
  applyLoadout: (lo: Loadout) => void
  notify: (text: string, bad?: boolean) => void
  onCloseModal: () => void
  onLootFeedback: () => void
}

type ModalMode = { kind: 'loot'; sourceId: string } | { kind: 'inventory' } | { kind: 'map' } | null

const SLOT_LABELS: Record<EquipSlot, string> = {
  primary: '主武器 1',
  secondary: '副武器 2',
  armor: '防弹衣',
  helmet: '头盔',
  backpack: '背包',
}

export class ModalManager {
  private wrap: HTMLElement
  private mode: ModalMode = null
  private selectedUid: string | null = null

  constructor(parent: HTMLElement, private host: ModalHost) {
    this.wrap = document.createElement('div')
    this.wrap.style.display = 'none'
    parent.appendChild(this.wrap)

    this.wrap.addEventListener('click', (ev) => this.onClick(ev))
    this.wrap.addEventListener('mouseover', (ev) => {
      const t = (ev.target as HTMLElement).closest('.g-item') as HTMLElement | null
      if (!t || !this.mode || this.mode.kind === 'map') return
      const itemId = t.dataset['item']
      const uid = t.dataset['uid']
      if (!itemId || !uid) return
      const tip = this.wrap.querySelector('.hover-tip') as HTMLElement | null
      if (tip) {
        const fake = { uid, itemId, x: 0, y: 0, rotated: false, count: 1 } as Parameters<typeof tooltipHtml>[0]
        const st = this.host.getState()
        let real = fake
        if (st) {
          for (const g of [st.player.loadout.bag, st.player.loadout.pockets, st.player.loadout.secure]) {
            const found = g.items.find((i) => i.uid === uid)
            if (found) real = found
          }
          const curMode = this.mode
          if (curMode && curMode.kind === 'loot') {
            const c = st.containers.find((x) => x.sourceId === curMode.sourceId)
            const found = c?.grid.items.find((i) => i.uid === uid)
            if (found) real = found
          }
        }
        tip.innerHTML = tooltipHtml(real)
      }
    })
  }

  get isOpen(): boolean {
    return this.mode !== null
  }

  get currentKind(): 'loot' | 'inventory' | 'map' | null {
    return this.mode?.kind ?? null
  }

  get openSourceId(): string | null {
    return this.mode?.kind === 'loot' ? this.mode.sourceId : null
  }

  openLoot(sourceId: string): void {
    this.mode = { kind: 'loot', sourceId }
    this.selectedUid = null
    this.render()
  }

  openInventory(): void {
    this.mode = { kind: 'inventory' }
    this.selectedUid = null
    this.render()
  }

  openMap(): void {
    this.mode = { kind: 'map' }
    this.render()
  }

  close(): void {
    if (!this.mode) return
    this.mode = null
    this.wrap.style.display = 'none'
    this.wrap.innerHTML = ''
    this.host.onCloseModal()
  }

  refresh(): void {
    if (this.mode) this.render()
  }

  updateFrame(): void {
    if (this.mode?.kind !== 'map') return
    const st = this.host.getState()
    const cv = this.wrap.querySelector('#fullmap-canvas') as HTMLCanvasElement | null
    if (st && cv) {
      drawMapCanvas(cv, this.host.map, {
        playerPos: st.player.position,
        playerYaw: st.player.yaw,
        extractions: st.extractions,
        doors: st.doors,
        switches: st.switches,
      }, { full: true })
    }
  }

  private render(): void {
    const st = this.host.getState()
    if (!this.mode || !st || st.status !== 'active') {
      this.wrap.style.display = 'none'
      return
    }
    this.wrap.style.display = 'block'
    this.wrap.innerHTML = `<div class="modal-mask" data-testid="modal-mask">${this.cardHtml(st)}</div>`
    if (this.mode.kind === 'map') this.updateFrame()
  }

  private cardHtml(st: RaidState): string {
    const lo = st.player.loadout
    if (this.mode!.kind === 'map') {
      return `<div class="modal-card">
        <div class="modal-h"><span>海关工业园 · 战术地图 [M / Esc 关闭]</span><span class="close" data-act="close">关闭 ✕</span></div>
        <div class="map-modal-body">
          <canvas id="fullmap-canvas" width="760" height="760"></canvas>
          <div class="map-legend">
            <span><i class="lg-dot" style="background:#63d68b"></i>开放撤离点</span>
            <span><i class="lg-dot" style="background:#e06565"></i>电闸锁定撤离点/门禁</span>
            <span><i class="lg-dot" style="background:#f0d060"></i>配电房电闸</span>
            <span><i class="lg-dot" style="background:#ffd66b"></i>你的位置</span>
          </div>
        </div>
      </div>`
    }

    if (this.mode!.kind === 'loot') {
      const c = st.containers.find((x) => x.sourceId === (this.mode as { sourceId: string }).sourceId)
      if (!c) return ''
      const sum = loadoutSummary(lo)
      const carryHtml = (['bag', 'pockets', 'secure'] as const)
        .map((k) => {
          const title = k === 'bag' ? `背包内格 (${lo.bag.width}×${lo.bag.height})` : k === 'pockets' ? '口袋' : '安全箱 (死亡保留)'
          if (k === 'bag' && lo.bag.width === 0) return `<div class="m-col"><h5>${title}</h5><div style="font-size:12px;color:#8b9a84;padding:10px">未装备背包</div></div>`
          return `<div class="m-col"><h5>${title}<span>点击物品放入容器</span></h5>${renderGridHtml(lo[k], k, 34)}</div>`
        })
        .join('')
      return `<div class="modal-card" data-testid="loot-modal">
        <div class="modal-h"><span>搜刮 · ${esc(getContainerDisplayName(c))}${c.lockedByKeyId ? '（已锁定）' : ''}</span><span class="close" data-act="close">[F / Esc] 关闭 ✕</span></div>
        <div class="modal-body" style="min-width:960px">
          <div style="min-width:430px">
            <div class="m-col">
              <h5>容器内物品<span>点击拿取单件</span></h5>
              ${c.grid.width > 0 ? renderGridHtml(c.grid, 'container', 40) : ''}
              ${c.grid.items.length === 0 ? '<div style="font-size:12px;color:#8b9a84;padding:18px 0">容器已被搜空</div>' : ''}
            </div>
            <div style="margin:10px 6px;display:flex;gap:8px;align-items:center">
              <button class="btn primary" data-act="take-all" data-testid="take-all-btn">全部拿取</button>
              <span style="font-size:11px;color:#96a68f">容量不足时请整理右侧背包</span>
            </div>
            <div class="detail-card hover-tip" style="min-height:120px;margin:10px 6px">把鼠标悬停在物品上查看属性；点击物品立即拿取。</div>
          </div>
          <div>
            <h5 style="margin:4px 0;font-size:12px;color:#e3c98b">你的携带物资 <span style="color:#9db092">${sum.weight} · 总价值 ₽${sum.value.toLocaleString()}</span></h5>
            ${carryHtml}
          </div>
        </div>
      </div>`
    }

    // 局内背包 Tab
    const sum = loadoutSummary(lo)
    const equipRows = (Object.keys(SLOT_LABELS) as EquipSlot[])
      .map((slot) => {
        const it = lo[slot]
        const label = SLOT_LABELS[slot]
        if (!it) return `<div class="slot-inline" data-slot="${slot}" style="opacity:0.6"><span class="sl-k">${label}</span><span style="color:#6d7c68">空</span></div>`
        return `<div class="slot-inline" data-slot="${slot}" data-testid="slot-${slot}" title="点击卸下该装备">
          <span class="sl-k">${label}</span>
          <img src="${esc(iconFor(it.itemId))}" alt=""/>
          <span style="flex:1">${esc(getItemDef(it.itemId).name)}</span>
          <span style="color:#9db295;font-size:11px">${it.durability !== undefined ? `耐久 ${Math.round(it.durability)}` : it.ammoLoaded !== undefined ? `弹量 ${it.ammoLoaded}` : ''}</span>
        </div>`
      })
      .join('')

    let selectedHtml = '<div class="detail-card hover-tip" style="min-height:170px">点击背包/口袋/安全箱中的物品查看详情并操作（装备、使用、转移安全箱）。<br/>提示：点击左侧装备栏可卸下装备；卸下背包前需清空背包内格。</div>'
    if (this.selectedUid) {
      const found = findCarriedGridOf(lo, this.selectedUid)
      if (found) {
        const it = found.grid.items.find((i) => i.uid === this.selectedUid)!
        const def = getItemDef(it.itemId)
        const btns: string[] = []
        if (def.category === 'weapon' || def.category === 'armor' || def.category === 'helmet' || def.category === 'backpack') {
          btns.push(`<button class="btn small primary" data-act="equip" data-uid="${esc(it.uid)}">装备</button>`)
        }
        if (def.category === 'meds') btns.push(`<button class="btn small primary" data-act="use-med" data-uid="${esc(it.uid)}">立即使用</button>`)
        if (def.category === 'ammo') btns.push(`<button class="btn small" data-act="reload">给当前武器换弹</button>`)
        if (found.key !== 'bag') btns.push(`<button class="btn small" data-act="move-bag" data-uid="${esc(it.uid)}">移到背包</button>`)
        if (found.key !== 'pockets') btns.push(`<button class="btn small" data-act="move-pockets" data-uid="${esc(it.uid)}">移到口袋</button>`)
        if (found.key !== 'secure') btns.push(`<button class="btn small" data-act="move-secure" data-uid="${esc(it.uid)}">存入安全箱</button>`)
        selectedHtml = `<div class="detail-card">${tooltipHtml(it)}<div class="detail-actions">${btns.join('')}</div></div>`
      }
    }

    return `<div class="modal-card" data-testid="inventory-modal">
      <div class="modal-h"><span>战术背包与装备 · 负重 ${sum.weight} · 携带总价值 ₽${sum.value.toLocaleString()}</span><span class="close" data-act="close">[Tab / Esc] 关闭 ✕</span></div>
      <div class="modal-body" style="min-width:980px">
        <div style="min-width:325px">
          <h5 style="margin:2px 0 8px;color:#b7c5ae;font-size:12px">装备栏位</h5>
          ${equipRows}
          ${selectedHtml}
        </div>
        <div>
          <div class="m-col"><h5>背包内格 <span>${lo.bag.width}×${lo.bag.height}</span></h5>${lo.bag.width > 0 ? renderGridHtml(lo.bag, 'bag', 36, this.selectedUid ?? undefined) : '<div style="color:#8b9a84;font-size:12px">未装备背包</div>'}</div>
          <div style="display:flex;gap:14px;flex-wrap:wrap">
            <div class="m-col"><h5>口袋</h5>${renderGridHtml(lo.pockets, 'pockets', 36, this.selectedUid ?? undefined)}</div>
            <div class="m-col"><h5>安全箱 <span>阵亡也带回</span></h5>${renderGridHtml(lo.secure, 'secure', 36, this.selectedUid ?? undefined)}</div>
          </div>
        </div>
      </div>
    </div>`
  }

  private onClick(ev: MouseEvent): void {
    const st = this.host.getState()
    if (!this.mode || !st) return
    const target = ev.target as HTMLElement
    const actEl = target.closest('[data-act]') as HTMLElement | null
    if (actEl) {
      const act = actEl.dataset['act']
      if (act === 'close') {
        this.close()
        return
      }
      if (act === 'take-all' && this.mode.kind === 'loot') {
        const evs = this.host.runCommands([{ type: 'takeAllFromContainer', sourceId: this.mode.sourceId }])
        if (evs.some((e) => e.type === 'lootToast')) this.host.onLootFeedback()
        this.render()
        return
      }
      if (act === 'equip') {
        const uid = actEl.dataset['uid']!
        const found = findCarriedGridOf(st.player.loadout, uid)
        if (!found) return
        const res = equipCarriedItem(st.player.loadout, found.key, uid)
        if (res.ok) {
          this.host.applyLoadout(res.loadout)
          this.host.notify(res.message)
          this.host.onLootFeedback()
        } else this.host.notify(res.message, true)
        this.render()
        return
      }
      if (act === 'use-med') {
        const uid = actEl.dataset['uid']!
        this.close()
        this.host.runCommands([{ type: 'useMed', itemUid: uid }])
        return
      }
      if (act === 'reload') {
        this.close()
        this.host.runCommands([{ type: 'reload' }])
        return
      }
      if (act === 'move-bag' || act === 'move-pockets' || act === 'move-secure') {
        const uid = actEl.dataset['uid']!
        const toKey = (act.replace('move-', '')) as CarryGridKey
        const found = findCarriedGridOf(st.player.loadout, uid)
        if (!found) return
        const res = moveBetweenCarryGrids(st.player.loadout, found.key, toKey, uid)
        if (res.ok) {
          this.host.applyLoadout(res.loadout)
          this.render()
        } else this.host.notify(res.message, true)
        return
      }
    }

    // 装备栏点击 -> 卸下
    const slotEl = target.closest('.slot-inline[data-slot]') as HTMLElement | null
    if (slotEl && this.mode.kind === 'inventory') {
      const slot = slotEl.dataset['slot'] as EquipSlot
      const res = unequipSlot(st.player.loadout, slot)
      if (res.ok) {
        this.host.applyLoadout(res.loadout)
        this.host.notify(res.message)
        this.host.onLootFeedback()
      } else this.host.notify(res.message, true)
      this.render()
      return
    }

    // 物品格点击
    const itemEl = target.closest('.g-item') as HTMLElement | null
    if (!itemEl) return
    const uid = itemEl.dataset['uid']
    const source = itemEl.dataset['source']
    if (!uid || !source) return

    if (this.mode.kind === 'loot') {
      if (source === 'container') {
        const evs = this.host.runCommands([{ type: 'takeFromContainer', sourceId: this.mode.sourceId, itemUid: uid }])
        if (evs.some((e) => e.type === 'lootToast')) this.host.onLootFeedback()
      } else {
        this.host.runCommands([{ type: 'putInContainer', sourceId: this.mode.sourceId, itemUid: uid }])
        this.host.onLootFeedback()
      }
      this.render()
    } else if (this.mode.kind === 'inventory') {
      this.selectedUid = this.selectedUid === uid ? null : uid
      this.render()
    }
  }
}
