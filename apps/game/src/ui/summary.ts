import { getItemDef } from '@gray-zone/items'
import type { RaidSettlementSummary } from '@gray-zone/raid'
import { esc, iconFor, itemTierClass } from './format'
import { buttonHtml, emptyStateHtml, statTileHtml } from './components'

function itemTile(itemId: string, count: number): string {
  const badge = count > 1 ? `<span class="lt-cnt">×${count}</span>` : ''
  try {
    const def = getItemDef(itemId)
    return `<div class="loot-tile ${itemTierClass(itemId)}" title="${esc(def.name)}">${badge}<img src="${iconFor(itemId)}" alt=""/><span class="lt-name">${esc(def.name)}</span></div>`
  } catch {
    return `<div class="loot-tile">${badge}<span class="lt-name">${esc(itemId)}</span></div>`
  }
}

function groupedTiles(ids: string[]): string {
  if (ids.length === 0) return emptyStateHtml('无')
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return `<div class="loot-card-grid">${[...counts.entries()].map(([id, n]) => itemTile(id, n)).join('')}</div>`
}

export function showSummaryModal(
  parent: HTMLElement,
  summary: RaidSettlementSummary,
  elapsedSec: number,
  carriedOutItems: string[],
  lostItems: string[],
  onReturn: () => void,
): void {
  const wrap = document.createElement('div')
  wrap.className = 'summary-wrap'
  wrap.dataset.testid = 'summary-screen'
  const mins = Math.floor(elapsedSec / 60)
  const secs = Math.floor(elapsedSec % 60)
  const r = summary.result
  const title = r.success ? '撤离成功' : summary.status === 'mia' ? '行动超时 · MIA' : '阵亡 · KIA'

  wrap.innerHTML = `
    <div class="summary-card ${r.success ? '' : 'fail'}">
      <h1>${title}</h1>
      <div class="summary-sub">${r.success ? '你活着离开了灰区，带出的战利品已写入仓库。' : '除安全箱内物品外，其余携带装备与物资已遗落在战局中。'}（对局 ID：${esc(r.raidId)}）</div>
      <div class="sum-grid">
        ${statTileHtml('存活时长', `${mins}分${String(secs).padStart(2, '0')}秒`)}
        ${statTileHtml('击杀敌人', String(summary.kills))}
        ${statTileHtml('造成伤害', String(summary.damageDealt))}
        ${statTileHtml('带出估值', `₽${summary.extractedLootValue.toLocaleString()}`)}
        ${statTileHtml('遗失估值', `₽${summary.lostValueEstimate.toLocaleString()}`)}
      </div>
      <div class="sum-lists">
        <div class="sum-list">
          <h4>✔ 成功带出（carriedOut，含安全箱，共 ${r.carriedOut.length} 件/组）</h4>
          <div class="chip-list">${groupedTiles(carriedOutItems)}</div>
        </div>
        <div class="sum-list lost">
          <h4>✘ 遗失在战局（lost，共 ${r.lost.length} 件/组）</h4>
          <div class="chip-list">${groupedTiles(lostItems)}</div>
        </div>
      </div>
      <div class="sum-notes">${summary.notes.map((n) => `· ${esc(n)}`).join('<br/>')}</div>
      <div style="display:flex;justify-content:flex-end;gap:10px">
        ${buttonHtml('返回藏身处整备 ▸', { testId: 'return-hideout-btn', variant: 'primary' })}
      </div>
    </div>
  `
  wrap.querySelector('button')!.addEventListener('click', () => {
    wrap.remove()
    onReturn()
  })
  parent.appendChild(wrap)
}
