/**
 * 交易行全屏弹窗：沿用 2D 版暗色面板风格与 StashPanel 同级的浮层结构。
 * 主页只保留底栏「交易行」入口，购买/出售列表只在打开交易行时出现。
 */
import { getItemDef, TRADER_STOCK } from '@gray-zone/items'
import {
  buyFromTrader,
  sellAllValuablesInStash,
  sellStashItem,
  sellUnitPrice,
  type ProfileData,
} from '@gray-zone/raid'
import { escHtml } from './grid/gridComponents'
import { deltaBg, deltaColor, deltaGlyph, fullName, itemGlyph, itemImage, itemType } from './grid/itemMeta'

export interface TraderOverlayHost {
  getProfile: () => ProfileData
  setProfile: (p: ProfileData) => void
  notify: (msg: string, bad?: boolean) => void
  onClose: () => void
}

function thumbHtml(itemId: string): string {
  const img = itemImage(itemId)
  const c = deltaColor(itemId)
  const bg = deltaBg(itemId)
  if (img) {
    return `<div style="width:64px;height:38px;display:flex;align-items:center;justify-content:center;background:${bg};border:1px solid ${c};border-radius:2px;overflow:hidden;">
      <img src="${escHtml(img)}" alt="" style="max-width:60px;max-height:34px;object-fit:contain;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.7));" />
    </div>`
  }
  return `<div style="width:36px;height:38px;display:grid;place-items:center;background:${bg};border:1px solid ${c};border-radius:2px;color:${c};font-weight:700;font-size:16px;">${itemGlyph(itemId) || deltaGlyph(itemType(itemId))}</div>`
}

export class TraderOverlay {
  readonly root: HTMLDivElement
  private _isOpen = false

  constructor(container: HTMLElement, private host: TraderOverlayHost) {
    this.root = document.createElement('div')
    this.root.className = 'stash-screen trader-screen gz2d'
    this.root.style.display = 'none'
    this.root.dataset['testid'] = 'trader-screen'
    container.appendChild(this.root)

    this.root.addEventListener('click', this.onClick)
    window.addEventListener('keydown', this.onKeyDown, true)
  }

  get isOpen(): boolean {
    return this._isOpen
  }

  open(): void {
    this._isOpen = true
    this.root.style.display = ''
    this.renderShell()
    this.renderLists()
  }

  close(): void {
    if (!this._isOpen) return
    this._isOpen = false
    this.root.style.display = 'none'
    this.host.onClose()
  }

  private renderShell(): void {
    this.root.innerHTML = `<div class="spanel" data-testid="trader-panel">
      <header class="sp-head">
        <span class="badge">TRADER</span>
        <span class="head-hint">交易行 · 购买物资入仓库 / 出售仓库闲置物品</span>
        <div class="head-right">
          <div class="total"><span class="total-label">持有资金</span><span class="total-value" data-region="trader-money">₽0</span></div>
          <button type="button" class="close-btn" data-act="close-trader" data-testid="close-trader-btn" aria-label="关闭交易行">✕</button>
        </div>
      </header>
      <div class="trader-body">
        <section class="tr-col buy">
          <div class="stash-head">
            <span class="sh-title">商人货架 · 买入</span>
            <span class="sh-page">共 ${TRADER_STOCK.length} 件商品 · 左侧填数量</span>
          </div>
          <div class="tr-list" data-region="tr-buy-list"></div>
        </section>
        <section class="tr-col sell">
          <div class="stash-head">
            <span class="sh-title">仓库物品 · 卖出</span>
            <div class="sh-actions">
              <button type="button" class="sh-btn" data-act="sell-valuables" title="一键出售仓库内全部贵重杂物">出售全部贵重品</button>
            </div>
          </div>
          <div class="tr-list" data-region="tr-sell-list"></div>
        </section>
      </div>
    </div>`
  }

  private renderLists(): void {
    const p = this.host.getProfile()
    const moneyEl = this.root.querySelector('[data-region="trader-money"]')
    if (moneyEl) moneyEl.textContent = `₽${p.money.toLocaleString()}`

    const buyList = this.root.querySelector('[data-region="tr-buy-list"]') as HTMLElement | null
    if (buyList) {
      const top = buyList.scrollTop
      buyList.innerHTML = TRADER_STOCK.map((id) => {
        const def = getItemDef(id)
        const price = def.baseValue
        const poor = p.money < price
        return `<div class="tr-row">
          <div class="tr-thumb">${thumbHtml(id)}</div>
          <div class="tr-info">
            <span class="tr-name">${escHtml(fullName(id))}</span>
            <span class="tr-sub">${def.width}×${def.height} · 单价 <span class="tr-price">₽${price.toLocaleString()}</span></span>
          </div>
          <input type="number" class="tr-qty" min="1" max="99" value="1" data-buyqty="${escHtml(id)}" aria-label="购买 ${escHtml(def.name)} 数量" />
          <button type="button" class="tr-btn" data-buy="${escHtml(id)}" data-testid="buy-${escHtml(id)}" ${poor ? 'style="opacity:0.55"' : ''}>购买</button>
        </div>`
      }).join('')
      buyList.scrollTop = top
    }

    const sellList = this.root.querySelector('[data-region="tr-sell-list"]') as HTMLElement | null
    if (sellList) {
      const top = sellList.scrollTop
      if (p.stash.items.length === 0) {
        sellList.innerHTML = `<div class="grid-empty-hint">仓库空空如也</div>`
      } else {
        sellList.innerHTML = p.stash.items.map((it) => {
          const def = getItemDef(it.itemId)
          return `<div class="tr-row">
            <div class="tr-thumb">${thumbHtml(it.itemId)}</div>
            <div class="tr-info">
              <span class="tr-name">${escHtml(fullName(it.itemId))} ×${it.count}</span>
              <span class="tr-sub">${def.width}×${def.height} · 回收 <span class="tr-price">₽${sellUnitPrice(it).toLocaleString()}</span></span>
            </div>
            <button type="button" class="tr-btn sell" data-sell-uid="${escHtml(it.uid)}">出售</button>
          </div>`
        }).join('')
      }
      sellList.scrollTop = top
    }
  }

  private onClick = (e: MouseEvent): void => {
    if (!this._isOpen) return
    const t = e.target as HTMLElement | null
    if (!t) return
    if (t.classList.contains('trader-screen')) { this.close(); return }

    const actEl = t.closest('[data-act]') as HTMLElement | null
    if (actEl) {
      const act = actEl.dataset['act']
      if (act === 'close-trader') { this.close(); return }
      if (act === 'sell-valuables') {
        const p = this.host.getProfile()
        const r = sellAllValuablesInStash(p)
        if (r.soldCount > 0) {
          this.host.setProfile(r.profile)
          this.host.notify(`已出售 ${r.soldCount} 组贵重品，获得 ₽${r.earned.toLocaleString()}`)
          this.renderLists()
        } else {
          this.host.notify('仓库里没有贵重品', true)
        }
        return
      }
    }

    const buyBtn = t.closest('[data-buy]') as HTMLElement | null
    if (buyBtn) {
      const id = buyBtn.dataset['buy']!
      const qtyInput = this.root.querySelector(`[data-buyqty="${id}"]`) as HTMLInputElement | null
      const qty = Math.max(1, Math.min(99, Math.floor(Number(qtyInput?.value || '1')) || 1))
      const r = buyFromTrader(this.host.getProfile(), id, qty)
      if (r.ok) {
        this.host.setProfile(r.profile)
        this.host.notify(r.message)
        this.renderLists()
      } else {
        this.host.notify(r.message, true)
      }
      return
    }

    const sellBtn = t.closest('[data-sell-uid]') as HTMLElement | null
    if (sellBtn) {
      const r = sellStashItem(this.host.getProfile(), sellBtn.dataset['sellUid']!)
      if (r.ok) {
        this.host.setProfile(r.profile)
        this.host.notify(r.message)
        this.renderLists()
      } else {
        this.host.notify(r.message, true)
      }
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this._isOpen || e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.close()
  }
}
