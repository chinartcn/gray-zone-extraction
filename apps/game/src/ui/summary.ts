/**
 * 结算流程两页（按 结算界面说明.txt）：
 * 页一「撤离成功」简洁页：水平绿色光带 scaleX 0→1 快速展开，居中发光大标题 + 极简时长块，右下「下一步」。
 * 页二「完整结算」名片勋章页：左侧主面板（大数值 + 两组次级数据 + 三枚金边三角勋章），
 * 右侧倾斜名片卡（人物剪影 + 三枚三角勋章 + 信息条），右下「返回大厅」。
 * 两页 CTA 同位置同尺寸，无回退入口。
 */
import type { RaidSettlementSummary } from '@gray-zone/raid'
import { CARD_DEFS, MEDAL_DEFS, OPERATORS, rankOf, type MetaState } from './meta/metaStore'
import { bgLayerHtml, characterSilhouetteHtml, ctaHtml, esc, triMedalSvg } from './meta/shell'

export interface SummaryFlowOptions {
  meta: MetaState
  newMedals?: string[]
  onReturn: () => void
}

export function showSummaryModal(
  parent: HTMLElement,
  summary: RaidSettlementSummary,
  elapsedSec: number,
  _carriedOutItems: string[],
  _lostItems: string[],
  onReturn: () => void,
  opts?: Partial<SummaryFlowOptions>,
): void {
  const meta = opts?.meta
  const newMedals = opts?.newMedals ?? []
  const finish = opts?.onReturn ?? onReturn
  const wrap = document.createElement('div')
  wrap.className = 'rf-summary'
  wrap.dataset.testid = 'summary-screen'
  const r = summary.result
  const success = r.success
  const title = success ? '撤离成功' : summary.status === 'mia' ? '行动超时' : '行动终止'
  const mins = Math.floor(elapsedSec / 60)
  const secs = Math.floor(elapsedSec % 60)
  const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  const rank = meta ? rankOf(meta) : null
  const op = meta ? (OPERATORS.find((o) => o.id === meta.operatorId) ?? OPERATORS[0]!) : OPERATORS[0]!
  const card = meta ? (CARD_DEFS.find((c) => c.id === meta.cardId) ?? CARD_DEFS[0]!) : CARD_DEFS[0]!
  const medalNames = MEDAL_DEFS.filter((d) => meta?.medals.includes(d.id)).map((d) => d.name)
  const medalSlots = newMedals.length ? newMedals : medalNames.slice(-3)
  const triSlot = (name?: string) => `<div class="rf-s2-medal-slot" title="${esc(name ?? '未解锁勋章')}">${triMedalSvg(name ? 'gold' : 'gold', Boolean(name), 36)}</div>`

  // ── 页一：简洁结论页 ────────────────────────────────────────────────
  wrap.innerHTML = `
    ${bgLayerHtml('summary-bg')}
    <div class="rf-s1-band"></div>
    <div class="rf-s1-title${success ? '' : ' fail'}">${esc(title)}</div>
    <div class="rf-s1-box">
      <div class="rf-k">${success ? '带出估值' : '行动结果'}</div>
      <div class="rf-time">${success ? `₽${summary.extractedLootValue.toLocaleString('en-US')}` : timeStr}</div>
      <div class="rf-k">${success ? `存活 ${timeStr} · 击杀 ${summary.kills}` : '除安全箱外物资已遗失'}</div>
    </div>
    <div class="rf-watermark">旧港区 · 雾港市封锁区</div>
    ${ctaHtml('下一步', 'summary-next-btn', 'summary-next')}
  `

  const nextBtn = wrap.querySelector('[data-testid="summary-next-btn"]')!
  nextBtn.addEventListener('click', () => {
    // ── 页二：完整结算（名片 + 勋章） ────────────────────────────────
    wrap.innerHTML = `
      ${bgLayerHtml()}
      <div class="rf-s2-left">
        <div class="rf-k" style="color:var(--rf-muted);letter-spacing:.18em">${success ? 'EXTRACTION COMPLETE' : 'OPERATION ENDED'}</div>
        <h2 class="${success ? '' : 'fail'}">${esc(title)}</h2>
        <div class="rf-sub">${success ? '你活着离开了灰区，带出的战利品已写入仓库。' : '除安全箱内物品外，其余携带装备与物资已遗落在战局中。'}</div>
        <div class="rf-metric big">${summary.extractedLootValue.toLocaleString('en-US')}</div>
        <div class="rf-k">带出估值（₽） · 对局 ID ${esc(r.raidId)}</div>
        <div class="rf-s2-cols">
          <div><div class="rf-metric" style="font-size:26px">${summary.kills}</div><div class="rf-k">击杀敌人</div></div>
          <div><div class="rf-metric" style="font-size:26px">${summary.damageDealt}</div><div class="rf-k">造成伤害</div></div>
        </div>
        <div class="rf-s2-medals">${[0, 1, 2].map((i) => triSlot(medalSlots[i])).join('')}</div>
        <div class="rf-k" style="margin-top:8px">${newMedals.length ? `本局新解锁勋章：${esc(newMedals.join('、'))}` : `存活 ${timeStr} · 遗失估值 ₽${summary.lostValueEstimate.toLocaleString()}`}</div>
      </div>
      <div class="rf-s2-card">
        <div class="rf-s2-card-inner">
          <div style="position:absolute;left:10px;top:10px" class="rf-pill">${esc(card.name)}</div>
          ${characterSilhouetteHtml({ accent: op.accent, className: 'rf-s2-fig' })}
          <div class="rf-medals-row">${[0, 1, 2].map((i) => triMedalSvg('gold', Boolean(medalSlots[i]), 24)).join('')}</div>
        </div>
        <div class="rf-s2-card-foot">
          <div class="rf-metric" style="font-size:14px">${esc(op.name)} · ${esc(op.codename)}</div>
          <div class="rf-k" style="margin-top:4px">${rank ? esc(rank.tier.name) : '灰区新兵'} · 积分 ${meta?.rankScore ?? 0}</div>
        </div>
      </div>
      <div class="rf-s2-extra">${esc(summary.notes[0] ?? '')}</div>
      <div class="rf-watermark">灰潮纪元 · 临渊封锁带</div>
      ${ctaHtml('返回大厅', 'return-hideout-btn', 'summary-return')}
    `
    wrap.querySelector('[data-testid="return-hideout-btn"]')!.addEventListener('click', () => {
      wrap.remove()
      finish()
    })
  })
  parent.appendChild(wrap)
}
