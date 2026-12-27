import type { EquipSlot, Loadout } from '@gray-zone/inventory'
import { getItemDef } from '@gray-zone/items'
import { getLootArchetype } from '@gray-zone/loot'
import type { RaidCommand, RaidEvent, RaidState } from '@gray-zone/raid'
import { getContainerDisplayName } from '@gray-zone/raid'
import { drawMapCanvas } from '../world/mapCanvas'
import type { MapDefinition } from '../world/mapLayout'
import { equipCarriedItem, findCarriedGridOf, moveBetweenCarryGrids, unequipSlot, type CarryGridKey } from '../engine/loadoutOps'
import { containerValue, esc, iconFor, loadoutSummary, renderGridHtml, tooltipHtml } from './format'
import { buttonHtml, emptyStateHtml, gridZoneHtml, itemCardHtml, modalHtml } from './components'
import { SettingsPanel, type SettingsPanelHost } from './settingsPanel'

export interface ModalHost {
  getState: () => RaidState | null
  map: MapDefinition
  runCommands: (cmds: RaidCommand[]) => RaidEvent[]
  applyLoadout: (lo: Loadout) => void
  notify: (text: string, bad?: boolean) => void
  onCloseModal: () => void
  onLootFeedback: () => void
}

type ModalMode = { kind: 'loot'; sourceId: string } | { kind: 'inventory' } | { kind: 'map' } | { kind: 'settings' } | null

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
  private settingsPanel = new SettingsPanel()

  constructor(parent: HTMLElement, private host: ModalHost) {
    this.wrap = document.createElement('div')
    this.wrap.style.display = 'none'
    parent.appendChild(this.wrap)

    const panelHost = (): SettingsPanelHost => ({
      inRaid: true,
      onClose: () => this.close(),
    })
    // 捕获阶段拦截重绑按键，避免触发局内操作或关闭弹窗
    window.addEventListener('keydown', (e) => {
      if (this.mode?.kind !== 'settings') return
      if (this.settingsPanel.handleKeyDown(e, panelHost())) this.render()
    }, true)
    window.addEventListener('mousedown', (e) => {
      if (this.mode?.kind !== 'settings') return
      if (this.settingsPanel.handleMouseDown(e, panelHost())) this.render()
    }, true)

    this.wrap.addEventListener('click', (ev) => this.onClick(ev))
    this.wrap.addEventListener('input', (ev) => {
      if (this.mode?.kind === 'settings') this.settingsPanel.handleInput(ev.target as HTMLElement, panelHost())
    })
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

  get currentKind(): 'loot' | 'inventory' | 'map' | 'settings' | null {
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

  openSettings(): void {
    this.mode = { kind: 'settings' }
    this.selectedUid = null
    this.settingsPanel.rebinding = null
    this.settingsPanel.notice = ''
    this.settingsPanel.tab = 'controls'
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
    if (this.mode!.kind === 'settings') {
      return `<div class="modal-card" data-testid="raid-settings-modal">${this.settingsPanel.render({ inRaid: true, onClose: () => this.close() })}</div>`
    }
    if (this.mode!.kind === 'map') {
      return modalHtml('旧港区 · 雾港市港口封锁区战术地图 [M / Esc 关闭]', `
        <canvas id="fullmap-canvas" width="760" height="760"></canvas>
        <div class="map-legend">
          <span><i class="lg-dot" style="background:#3c6b70"></i>集装箱区</span>
          <span><i class="lg-dot" style="background:#5d6244"></i>旧仓库区</span>
          <span><i class="lg-dot" style="background:#6d523d"></i>旧港区总部</span>
          <span><i class="lg-dot" style="background:#63d68b"></i>开放撤离点</span>
          <span><i class="lg-dot" style="background:#e06565"></i>电闸锁定/门禁</span>
          <span><i class="lg-dot" style="background:#f0d060"></i>配电房电闸</span>
          <span><i class="lg-dot" style="background:#ffd66b"></i>你的位置</span>
        </div>
      `, { bodyClass: 'map-modal-body', closeHint: '关闭 ✕' })
    }

    if (this.mode!.kind === 'loot') {
      const c = st.containers.find((x) => x.sourceId === (this.mode as { sourceId: string }).sourceId)
      if (!c) return ''
      const sum = loadoutSummary(lo)
      const bagZone = lo.bag.width === 0
        ? gridZoneHtml('背包内格', emptyStateHtml('未装备背包'), { badge: '--' })
        : gridZoneHtml('背包内格', renderGridHtml(lo.bag, 'bag', 32), { badge: `${lo.bag.width}×${lo.bag.height}`, sub: '点击放回容器' })
      const smallZones = `<div class="inv-carry-row">
        ${gridZoneHtml('口袋', renderGridHtml(lo.pockets, 'pockets', 32), { badge: `${lo.pockets.width}×${lo.pockets.height}`, tone: 'pockets' })}
        ${gridZoneHtml('安全箱', renderGridHtml(lo.secure, 'secure', 32), { badge: `${lo.secure.width}×${lo.secure.height}`, sub: '阵亡保留', tone: 'secure' })}
      </div>`
      const keyId = c.lockedByKeyId ?? getLootArchetype(c.archetypeId).lockedByKeyId
      const cValue = containerValue(c.grid)
      return modalHtml(`搜刮 · ${getContainerDisplayName(c)}${keyId ? `（需 ${getItemDef(keyId).name}）` : ''}`, `
          <div class="loot-left-col">
            ${gridZoneHtml('容器物资', `
              ${c.grid.width > 0 ? renderGridHtml(c.grid, 'container', 38) : ''}
              ${c.grid.items.length === 0 ? emptyStateHtml('容器已被搜空') : ''}
            `, { badge: `${c.grid.width}×${c.grid.height}`, sub: `估值 ₽${cValue.toLocaleString()}`, tone: 'container' })}
            <div class="loot-actions">
              ${buttonHtml('全部拿取', { act: 'take-all', testId: 'take-all-btn', variant: 'primary' })}
              <span class="muted">点击单件拿取 · 点右侧放回</span>
            </div>
            ${itemCardHtml('把鼠标悬停在物品上查看属性；点击物品立即拿取。', '', 'hover-tip')}
          </div>
          <div class="loot-body-right">
            <div class="gz-subtitle">你的携带物资 <span class="muted">${sum.weight} · 价值 ₽${sum.value.toLocaleString()}</span></div>
            ${bagZone}
            ${smallZones}
          </div>
      `, {
        testId: 'loot-modal',
        closeHint: '[F / Esc] 关闭 ✕',
        footer: `<span>容器剩余 <b>${c.grid.items.length}</b> 组 · 估值 ₽${cValue.toLocaleString()}</span><span>随身负重 <b>${sum.weight}</b> · 背包价值 ₽${sum.value.toLocaleString()}</span>`,
      })
    }

    // 局内背包 Tab
    const sum = loadoutSummary(lo)
    const equipRows = (Object.keys(SLOT_LABELS) as EquipSlot[])
      .map((slot) => {
        const it = lo[slot]
        const label = SLOT_LABELS[slot]
        if (!it) return `<div class="slot-inline" data-slot="${slot}" style="opacity:0.55"><span class="sl-k">${label}</span><span style="color:#6d8c78">未装备</span></div>`
        return `<div class="slot-inline" data-slot="${slot}" data-testid="slot-${slot}" title="点击卸下该装备">
          <span class="sl-k">${label}</span>
          <img src="${esc(iconFor(it.itemId))}" alt=""/>
          <span style="flex:1;overflow:hidden;text-overflow:ellipsis">${esc(getItemDef(it.itemId).name)}</span>
          <span style="color:#6ee7b7;font-size:10px">${it.durability !== undefined ? `${Math.round(it.durability)}` : it.ammoLoaded !== undefined ? `${it.ammoLoaded}发` : ''}</span>
        </div>`
      })
      .join('')

    let selectedHtml = itemCardHtml('点击右侧物品查看详情与操作（装备、使用、转移安全箱）。<br/>点击上方装备栏可卸下装备；卸下背包前需清空背包内格。', '', 'hover-tip')
    if (this.selectedUid) {
      const found = findCarriedGridOf(lo, this.selectedUid)
      if (found) {
        const it = found.grid.items.find((i) => i.uid === this.selectedUid)!
        const def = getItemDef(it.itemId)
        const btns: string[] = []
        if (def.category === 'weapon' || def.category === 'armor' || def.category === 'helmet' || def.category === 'backpack') {
          btns.push(buttonHtml('装备', { act: 'equip', variant: 'small primary', attrs: `data-uid="${esc(it.uid)}"` }))
        }
        if (def.category === 'meds') btns.push(buttonHtml('立即使用', { act: 'use-med', variant: 'small primary', attrs: `data-uid="${esc(it.uid)}"` }))
        if (def.category === 'ammo') btns.push(buttonHtml('给当前武器换弹', { act: 'reload', variant: 'small' }))
        if (found.key !== 'bag') btns.push(buttonHtml('移到背包', { act: 'move-bag', variant: 'small', attrs: `data-uid="${esc(it.uid)}"` }))
        if (found.key !== 'pockets') btns.push(buttonHtml('移到口袋', { act: 'move-pockets', variant: 'small', attrs: `data-uid="${esc(it.uid)}"` }))
        if (found.key !== 'secure') btns.push(buttonHtml('存入安全箱', { act: 'move-secure', variant: 'small', attrs: `data-uid="${esc(it.uid)}"` }))
        selectedHtml = itemCardHtml(tooltipHtml(it), btns.join(''))
      }
    }

    const bagZone = lo.bag.width > 0
      ? gridZoneHtml('背包内格', renderGridHtml(lo.bag, 'bag', 34, this.selectedUid ?? undefined), { badge: `${lo.bag.width}×${lo.bag.height}` })
      : gridZoneHtml('背包内格', emptyStateHtml('未装备背包'), { badge: '--' })
    const carryCount = lo.bag.items.length + lo.pockets.items.length + lo.secure.items.length

    return modalHtml('战术背包与装备 · 整备界面', `
        <div class="inv-left-col">
          <div class="gz-subtitle">装备栏位 <span class="muted">（点击卸下）</span></div>
          ${equipRows}
          ${selectedHtml}
        </div>
        <div class="loot-body-right">
          ${bagZone}
          <div class="inv-carry-row">
            ${gridZoneHtml('口袋', renderGridHtml(lo.pockets, 'pockets', 34, this.selectedUid ?? undefined), { badge: `${lo.pockets.width}×${lo.pockets.height}`, tone: 'pockets' })}
            ${gridZoneHtml('安全箱', renderGridHtml(lo.secure, 'secure', 34, this.selectedUid ?? undefined), { badge: `${lo.secure.width}×${lo.secure.height}`, sub: '阵亡也带回', tone: 'secure' })}
          </div>
        </div>
    `, {
      testId: 'inventory-modal',
      closeHint: '[Tab / Esc] 关闭 ✕',
      footer: `<span>负重 <b>${sum.weight}</b> · 携行物品 <b>${carryCount}</b> 组</span><span>携带总价值 <b>₽${sum.value.toLocaleString()}</b></span>`,
    })
  }

  private onClick(ev: MouseEvent): void {
    const st = this.host.getState()
    if (!this.mode || !st) return
    const target = ev.target as HTMLElement
    if (this.mode.kind === 'settings') {
      if (this.settingsPanel.handleClick(target, { inRaid: true, onClose: () => this.close() })) {
        this.render()
        return
      }
    }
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
