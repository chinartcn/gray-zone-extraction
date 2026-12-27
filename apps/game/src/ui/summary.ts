import { getItemDef } from '@gray-zone/items'
import type { RaidSettlementSummary } from '@gray-zone/raid'
import { esc, iconFor } from './format'

function itemChip(itemId: string, count: number): string {
  const badge = count > 1 ? ` <b style="color:#e3c98b;margin-left:2px">×${count}</b>` : ''
  try {
    const def = getItemDef(itemId)
    return `<span class="chip"><img src="${iconFor(itemId)}" alt=""/>${esc(def.name)}${badge}</span>`
  } catch {
    return `<span class="chip">${esc(itemId)}${badge}</span>`
  }
}

function groupedChips(ids: string[]): string {
  if (ids.length === 0) return '<span style="font-size:12px;color:#8fa089">无</span>'
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return [...counts.entries()].map(([id, n]) => itemChip(id, n)).join('')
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
        <div class="sum-stat"><div class="k">存活时长</div><div class="v">${mins}分${String(secs).padStart(2, '0')}秒</div></div>
        <div class="sum-stat"><div class="k">击杀敌人</div><div class="v">${summary.kills}</div></div>
        <div class="sum-stat"><div class="k">造成伤害</div><div class="v">${summary.damageDealt}</div></div>
        <div class="sum-stat"><div class="k">带出估值</div><div class="v">₽${summary.extractedLootValue.toLocaleString()}</div></div>
        <div class="sum-stat"><div class="k">遗失估值</div><div class="v">₽${summary.lostValueEstimate.toLocaleString()}</div></div>
      </div>
      <div class="sum-lists">
        <div class="sum-list">
          <h4>✔ 成功带出（carriedOut，含安全箱，共 ${r.carriedOut.length} 件/组）</h4>
          <div class="chip-list">${groupedChips(carriedOutItems)}</div>
        </div>
        <div class="sum-list lost">
          <h4>✘ 遗失在战局（lost，共 ${r.lost.length} 件/组）</h4>
          <div class="chip-list">${groupedChips(lostItems)}</div>
        </div>
      </div>
      <div class="sum-notes">${summary.notes.map((n) => `· ${esc(n)}`).join('<br/>')}</div>
      <div style="display:flex;justify-content:flex-end;gap:10px">
        <button class="btn primary" data-testid="return-hideout-btn">返回藏身处整备 ▸</button>
      </div>
    </div>
  `
  wrap.querySelector('button')!.addEventListener('click', () => {
    wrap.remove()
    onReturn()
  })
  parent.appendChild(wrap)
}
