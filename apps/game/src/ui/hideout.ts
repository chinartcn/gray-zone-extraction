import { getItemDef, TRADER_STOCK } from '@gray-zone/items'
import type { EquipSlot, GridItem, Loadout } from '@gray-zone/inventory'
import {
  buyFromTrader,
  equipFromStash,
  moveLoadoutGridItemToStash,
  moveStashItemToLoadout,
  sellAllValuablesInStash,
  sellStashItem,
  stowLoadoutToStash,
  unequipToStash,
  autoKitFromStash,
  type ProfileData,
} from '@gray-zone/raid'
import { bestEquipSlot, moveBetweenCarryGrids } from '../engine/loadoutOps'
import { catName, esc, iconFor, itemSubText, renderGridHtml, tooltipHtml } from './format'
import { buttonHtml, emptyStateHtml, itemCardHtml, panelHtml, statTileHtml, tabsHtml } from './components'

export interface HideoutHost {
  getProfile: () => ProfileData
  setProfile: (p: ProfileData, reason?: string) => void
  onStartRaid: (spawnIndex: number, seed?: string) => void
  onPreviewModel: (modelKey: string, label: string) => void
  onResetSave: () => void
  notify: (msg: string, bad?: boolean) => void
  spawns: { name: string; position: [number, number, number] }[]
}

type Sel = { kind: 'stash' | 'bag' | 'pockets' | 'secure'; uid: string } | null

const EQUIP_SLOTS: { key: EquipSlot; label: string }[] = [
  { key: 'primary', label: '主武器' },
  { key: 'secondary', label: '副武器' },
  { key: 'armor', label: '防弹衣' },
  { key: 'helmet', label: '头盔' },
  { key: 'backpack', label: '背包' },
]

export class HideoutScreen {
  readonly root: HTMLElement
  private selected: Sel = null
  private confirmReset = false
  private spawnIndex = 0
  private mobileTab: 'gear' | 'stash' | 'trader' = 'gear'

  constructor(parent: HTMLElement, private host: HideoutHost) {
    this.root = document.createElement('div')
    this.root.className = 'hideout'
    this.root.dataset.testid = 'hideout'
    parent.appendChild(this.root)
    this.root.addEventListener('click', (ev) => this.onClick(ev))
    this.render()
  }

  show(): void {
    this.root.style.display = 'flex'
    this.render()
  }

  hide(): void {
    this.root.style.display = 'none'
  }

  private currentModelPreview(): { modelKey: string; label: string } {
    const p = this.host.getProfile()
    if (this.selected) {
      const it = this.findSelectedItem(p)
      if (it) return { modelKey: getItemDef(it.itemId).modelKey, label: getItemDef(it.itemId).name }
    }
    const pri = p.loadout.primary ?? p.loadout.secondary
    if (pri) return { modelKey: getItemDef(pri.itemId).modelKey, label: getItemDef(pri.itemId).name }
    return { modelKey: 'loot/military_crate', label: '军用物资箱' }
  }

  private findSelectedItem(p: ProfileData): GridItem | null {
    if (!this.selected) return null
    const g = this.selected.kind === 'stash' ? p.stash : p.loadout[this.selected.kind]
    return g.items.find((i) => i.uid === this.selected!.uid) ?? null
  }

  render(): void {
    const p = this.host.getProfile()
    const survival = p.stats.raids > 0 ? Math.round((p.stats.extractions / p.stats.raids) * 100) : 0
    const lo = p.loadout

    const slotsHtml = EQUIP_SLOTS.map(({ key, label }) => {
      const it = lo[key]
      return `<div class="equip-slot ${it ? '' : 'empty'}" data-eqslot="${key}" title="${it ? '点击卸下回仓库' : '空栏位'}">
        <div class="slot-label">${label}</div>
        ${it ? `<img src="${iconFor(it.itemId)}" alt=""/><div><div class="es-name">${esc(getItemDef(it.itemId).name)}</div><div class="es-sub">${esc(itemSubText(it))}</div></div>` : '<div class="es-name">空</div>'}
      </div>`
    }).join('')

    // 详情面板（统一走 itemCardHtml 组件）
    let detailHtml = itemCardHtml('点击仓库物品：装备、放入口袋/背包/安全箱或出售。<br/>点击左侧已装备栏位可将其卸回仓库。<br/><span style="color:#e3c98b">安全箱（2×2）在阵亡/超时后依然保留其中物品。</span>')
    const selItem = this.findSelectedItem(p)
    if (selItem && this.selected) {
      const def = getItemDef(selItem.itemId)
      const btns: string[] = []
      if (this.selected.kind === 'stash') {
        if (def.category === 'weapon' || def.category === 'armor' || def.category === 'helmet' || def.category === 'backpack') {
          btns.push(buttonHtml('装备', { act: 'equip-stash', variant: 'small primary' }))
        }
        btns.push(buttonHtml('放入背包', { act: 'to-bag', variant: 'small' }))
        btns.push(buttonHtml('放入口袋', { act: 'to-pockets', variant: 'small' }))
        btns.push(buttonHtml('放入安全箱', { act: 'to-secure', variant: 'small' }))
        btns.push(buttonHtml(`出售 ₽${Math.round(def.baseValue * 0.85 * selItem.count).toLocaleString()}`, { act: 'sell-one', variant: 'small danger' }))
      } else {
        btns.push(buttonHtml('存入仓库', { act: 'to-stash', variant: 'small primary' }))
        if (this.selected.kind !== 'secure') btns.push(buttonHtml('移到安全箱', { act: 'mv-secure', variant: 'small' }))
        if (this.selected.kind !== 'bag') btns.push(buttonHtml('移到背包', { act: 'mv-bag', variant: 'small' }))
        if (this.selected.kind !== 'pockets') btns.push(buttonHtml('移到口袋', { act: 'mv-pockets', variant: 'small' }))
      }
      detailHtml = itemCardHtml(tooltipHtml(selItem), btns.join(''))
    }

    const traderHtml = TRADER_STOCK.map((id) => {
      const d = getItemDef(id)
      const defQty = d.category === 'ammo' ? 60 : 1
      return `<div class="trader-row">
        <img src="${iconFor(id)}" alt=""/>
        <div class="tr-name">${esc(d.name)}<small>${catName(d.category)} · 单价 ₽${d.baseValue.toLocaleString()}</small></div>
        <input type="number" min="1" max="300" value="${defQty}" data-buyqty="${esc(id)}" style="width:48px;background:#121812;color:#eee;border:1px solid #445;padding:3px;font-size:11px"/>
        ${buttonHtml('购买', { variant: 'small', attrs: `data-buy="${esc(id)}"` })}
      </div>`
    }).join('')

    const carryGrids = (['bag', 'pockets', 'secure'] as const).map((k) => {
      const title = k === 'bag' ? `背包 (${lo.bag.width}×${lo.bag.height})` : k === 'pockets' ? '口袋 4×2' : '安全箱 2×2'
      return `<div><div class="gz-subtitle">${title}</div>${lo[k].width > 0 ? renderGridHtml(lo[k], `lo-${k}`, 32, this.selected?.kind === k ? this.selected.uid : undefined) : emptyStateHtml('无背包')}</div>`
    }).join('')

    const statsHtml = [
      statTileHtml('行动', String(p.stats.raids)),
      statTileHtml('撤离', String(p.stats.extractions)),
      statTileHtml('撤离率', `${survival}%`),
      statTileHtml('击杀', String(p.stats.kills)),
      statTileHtml('累计带出价值', `₽${p.stats.totalLootValue.toLocaleString()}`),
    ].join('')

    this.root.innerHTML = `
      <div class="ho-header">
        <div class="ho-brand"><h1>灰区突围</h1><div class="sub">GRAY ZONE EXTRACTION · 藏身处 / 整备大厅</div></div>
        <div class="ho-stats ho-stats-grid">${statsHtml}</div>
        <div class="ho-head-actions">
          <span class="ho-money" data-testid="money">₽${p.money.toLocaleString()}</span>
          <select data-testid="spawn-select" id="spawn-select" class="ho-select">
            ${this.host.spawns.map((s, i) => `<option value="${i}" ${i === this.spawnIndex ? 'selected' : ''}>出生点：${esc(s.name)}</option>`).join('')}
          </select>
          ${buttonHtml('进入战局 ▸', { act: 'start', testId: 'start-raid-btn', variant: 'primary' })}
        </div>
      </div>
      <div class="ho-actions">
        ${buttonHtml('⚡ 一键战备配装', { act: 'auto-kit', testId: 'auto-kit-btn' })}
        ${buttonHtml('一键卸下存入仓库', { act: 'stow', testId: 'stow-btn' })}
        ${buttonHtml('出售仓库贵重品', { act: 'sell-val', testId: 'sell-val-btn' })}
        <span style="flex:1"></span>
        ${buttonHtml(this.confirmReset ? '确认清空存档重来？' : '重置存档', { act: 'reset', testId: 'reset-save-btn', variant: 'danger' })}
      </div>
      ${tabsHtml([{ id: 'gear', label: '出战装备' }, { id: 'stash', label: '仓库物资' }, { id: 'trader', label: '商人补给' }], this.mobileTab)}
      <div class="ho-main" data-mobile-tab="${this.mobileTab}">
        ${panelHtml('出战装备', `
          <div style="display:flex;gap:8px;flex-wrap:wrap">${slotsHtml}</div>
          <div id="preview-wrap"><canvas id="preview-canvas" width="620" height="380"></canvas><div id="preview-label"></div></div>
          <div style="padding:0 2px">${detailHtml}</div>
        `, { muted: '点击查看 3D · 点击卸下', bodyStyle: 'display:flex;flex-direction:column' })}
        ${panelHtml('仓库 · 口袋 · 背包 · 安全箱', `
          <div class="ho-storage-grid">
            <div class="ho-carry-box">
              <div class="gz-subtitle">随身携行（带入下一局）</div>
              <div style="display:flex;flex-direction:column;gap:8px">${carryGrids}</div>
            </div>
            <div>
              <div class="gz-subtitle">仓库 (${p.stash.items.length} 格占用) <span class="muted">— 点击物品选择操作</span></div>
              <div class="ho-stash-scroll">
                ${renderGridHtml(p.stash, 'stash', 36, this.selected?.kind === 'stash' ? this.selected.uid : undefined)}
              </div>
            </div>
          </div>
        `, { muted: '左：携带中 | 右：仓库（滚轮浏览）' })}
        ${panelHtml('商人 · 军火与补给', traderHtml, { muted: '按需购买入仓库' })}
      </div>
      <div class="ho-footer">
        <span>键鼠操作：WASD 移动 · Shift 冲刺 · C 蹲伏 · 空格 跳跃 · 左键 射击 · 右键 机瞄 · R 换弹 · 1/2 切枪 · 4-7 药品 · F 搜刮/互动 · Tab 背包 · M 地图</span>
        <span>模型：Sculta 文本建模（GPL 构建工具链） · 贴图：Poly Haven CC0 · 物理：Rapier</span>
      </div>
    `

    const sel = this.root.querySelector('#spawn-select') as HTMLSelectElement
    sel.addEventListener('change', () => {
      this.spawnIndex = Number(sel.value) || 0
    })

    const pv = this.currentModelPreview()
    this.host.onPreviewModel(pv.modelKey, pv.label)
  }

  private onClick(ev: MouseEvent): void {
    const t = ev.target as HTMLElement
    const tabEl = t.closest('[data-tab]') as HTMLElement | null
    if (tabEl) {
      const tab = tabEl.dataset['tab']
      if (tab === 'gear' || tab === 'stash' || tab === 'trader') {
        this.mobileTab = tab
        this.render()
      }
      return
    }
    const actEl = t.closest('[data-act]') as HTMLElement | null
    const p = this.host.getProfile()

    if (actEl) {
      const act = actEl.dataset['act']
      if (act !== 'reset') this.confirmReset = false
      if (act === 'start') {
        this.host.onStartRaid(this.spawnIndex)
        return
      }
      if (act === 'auto-kit') {
        const r = this.hostSafeAutoKit(p)
        this.host.setProfile(r.profile, 'autoKit')
        this.host.notify(r.message)
        this.render()
        return
      }
      if (act === 'stow') {
        const r = stowLoadoutToStash(p)
        this.host.setProfile(r.profile, 'stow')
        this.host.notify(`已把 ${r.movedCount} 件装备/物品收回仓库（请重新配装或一键战备）`)
        this.render()
        return
      }
      if (act === 'sell-val') {
        const r = sellAllValuablesInStash(p)
        this.host.setProfile(r.profile, 'sellVal')
        this.host.notify(r.soldCount > 0 ? `售出 ${r.soldCount} 件贵重品，获得 ₽${r.earned.toLocaleString()}` : '仓库里没有可出售的贵重品')
        this.render()
        return
      }
      if (act === 'reset') {
        if (this.confirmReset) {
          this.confirmReset = false
          this.host.onResetSave()
        } else {
          this.confirmReset = true
        }
        this.render()
        return
      }

      // 物品详情操作
      if (this.selected) {
        const selKind = this.selected.kind
        const uid = this.selected.uid
        if (act === 'equip-stash') {
          const it = this.findSelectedItem(p)
          const slot = it ? bestEquipSlot(it.itemId, p.loadout) : null
          if (slot) {
            const r = equipFromStash(p, uid, slot)
            if (r.ok) {
              this.host.setProfile(r.profile)
              this.selected = null
            } else this.host.notify('装备失败：请检查携带空间或旧装备位置', true)
          }
        } else if (act === 'to-bag' || act === 'to-pockets' || act === 'to-secure') {
          const dest = act.slice(3) as 'bag' | 'pockets' | 'secure'
          const r = moveStashItemToLoadout(p, uid, dest)
          if (!r.ok) this.host.notify('背包空间不足（或没有装备背包）', true)
          else {
            this.host.setProfile(r.profile)
            this.selected = null
          }
        } else if (act === 'sell-one') {
          const r = sellStashItem(p, uid)
          if (r.ok) {
            this.host.setProfile(r.profile)
            this.selected = null
            this.host.notify(r.message)
          }
        } else if (act === 'to-stash' && selKind !== 'stash') {
          const r = moveLoadoutGridItemToStash(p, selKind, uid)
          if (r.ok) {
            this.host.setProfile(r.profile)
            this.selected = null
          } else this.host.notify('仓库已满，放不下该物品', true)
        } else if (act?.startsWith('mv-')) {
          const to = act.slice(3) as 'bag' | 'pockets' | 'secure'
          const res = moveBetweenCarryGrids(loAsLoadout(p.loadout), selKind as 'bag' | 'pockets' | 'secure', to, uid)
          if (res.ok) {
            this.host.setProfile({ ...p, loadout: res.loadout })
            this.selected = null
          } else this.host.notify(res.message, true)
        }
      }
      this.render()
      return
    }

    // 商人购买按钮
    const buyBtn = t.closest('[data-buy]') as HTMLElement | null
    if (buyBtn) {
      const itemId = buyBtn.dataset['buy']!
      const input = this.root.querySelector(`[data-buyqty="${itemId}"]`) as HTMLInputElement
      const qty = Math.max(1, Math.floor(Number(input?.value ?? 1)) || 1)
      const r = buyFromTrader(p, itemId, qty)
      if (r.ok) {
        this.host.setProfile(r.profile)
        this.host.notify(r.message)
      } else this.host.notify(r.message, true)
      this.render()
      return
    }

    // 装备栏卸下
    const eqSlot = t.closest('[data-eqslot]') as HTMLElement | null
    if (eqSlot) {
      const slot = eqSlot.dataset['eqslot'] as EquipSlot
      const r = unequipToStash(p, slot)
      if (r.ok) {
        this.host.setProfile(r.profile)
        this.host.notify('已卸回仓库')
      } else this.host.notify('无法卸下：仓库空间不足或背包未清空', true)
      this.render()
      return
    }

    // 网格物品选择
    const gItem = t.closest('.g-item') as HTMLElement | null
    if (gItem) {
      const source = gItem.dataset['source'] ?? ''
      const uid = gItem.dataset['uid']!
      if (source === 'stash') this.selected = { kind: 'stash', uid }
      else if (source.startsWith('lo-')) this.selected = { kind: source.slice(3) as 'bag' | 'pockets' | 'secure', uid }
      this.confirmReset = false
      this.render()
    }
  }

  private hostSafeAutoKit(p: ProfileData): { profile: ProfileData; message: string } {
    return autoKitFromStash(p)
  }
}

function loAsLoadout(lo: Loadout): Loadout {
  return lo
}
