import { getItemDef, tryGetItemDef, type MedSpec } from '@gray-zone/items'
import type { GridContainer, GridItem, Loadout } from '@gray-zone/inventory'
import { loadoutWeight } from '@gray-zone/inventory'
import { BODY_PARTS, BODY_PART_NAMES, PART_BASE_HP, hasBleeding, isPainRelieved } from '@gray-zone/combat'

let iconProvider: ((itemId: string) => string | undefined) | null = null
let fallbackIconFn: ((itemId: string) => string) | null = null

export function setIconProvider(fn: (itemId: string) => string | undefined, fallback: (itemId: string) => string): void {
  iconProvider = fn
  fallbackIconFn = fallback
}

export function iconFor(itemId: string): string {
  const custom = iconProvider?.(itemId)
  if (custom) return custom
  return fallbackIconFn ? fallbackIconFn(itemId) : ''
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * 物品稀有度/品质色边（借鉴 2D 版物品卡分级）：
 * tier-weapon 青蓝武器、 tier-rare 紫色高阶装备/贵重品、 tier-high 金色房卡/顶级稀有物、默认翡翠绿灰物资。
 */
export function itemTierClass(itemId: string): string {
  const def = tryGetItemDef(itemId)
  if (!def) return ''
  if (def.category === 'key' || (def.category === 'valuable' && def.baseValue >= 18000) || def.id === 'key_customs') {
    return 'tier-high'
  }
  if (def.category === 'weapon') return 'tier-weapon'
  if (def.category === 'valuable' && def.baseValue >= 6000) return 'tier-rare'
  if (def.protection && def.protection.armorClass >= 4) return 'tier-rare'
  return ''
}

/** 装备栏小卡片的耐久/弹量状态（进度条比例 0-1 + 文案） */
export function equipCondition(it: GridItem): { text: string; ratio: number } {
  const def = getItemDef(it.itemId)
  if (def.protection && it.durability !== undefined) {
    const max = Math.max(1, def.protection.maxDurability)
    return { text: `耐久 ${Math.round(it.durability)}/${max}`, ratio: Math.max(0, Math.min(1, it.durability / max)) }
  }
  if (def.weapon) {
    const mag = Math.max(1, def.weapon.magazine)
    const ammo = it.ammoLoaded ?? 0
    return { text: `弹量 ${ammo}/${mag}`, ratio: Math.max(0, Math.min(1, ammo / mag)) }
  }
  return { text: catName(def.category), ratio: 1 }
}

export function itemBadgeText(it: GridItem): string {
  const def = getItemDef(it.itemId)
  if (def.category === 'ammo') return `×${it.count}`
  if (def.weapon) return `${it.ammoLoaded ?? 0}`
  if (def.stackMax > 1 && it.count > 1) return `×${it.count}`
  return ''
}

export function itemSubText(it: GridItem): string {
  const def = getItemDef(it.itemId)
  if (def.protection && it.durability !== undefined) return `${Math.round(it.durability)}/${def.protection.maxDurability}`
  if (def.weapon) return `${it.ammoLoaded ?? 0}/${def.weapon.magazine}`
  return def.name
}

/** 把 GridContainer 渲染成绝对定位的 CSS 网格（父元素需 position:relative 或在 .grid-wrap 内） */
export function renderGridHtml(grid: GridContainer, gridKey: string, cellPx = 38, selectedUid?: string, opts?: { dimUids?: ReadonlySet<string> }): string {
  const w = Math.max(1, grid.width)
  const h = Math.max(1, grid.height)
  const totalW = w * cellPx
  const totalH = h * cellPx
  let html = `<div class="inv-grid" data-grid="${esc(gridKey)}" data-cols="${grid.width}" data-rows="${grid.height}" style="width:${totalW}px;height:${totalH}px">`
  // 空背景网格线（canvas/svg 省节点）
  html += `<svg width="${totalW}" height="${totalH}" style="position:absolute;left:0;top:0">`
  for (let x = 1; x < grid.width; x++) html += `<line x1="${x * cellPx}" y1="0" x2="${x * cellPx}" y2="${totalH}" stroke="rgba(105,130,100,0.2)" stroke-width="1"/>`
  for (let y = 1; y < grid.height; y++) html += `<line x1="0" y1="${y * cellPx}" x2="${totalW}" y2="${y * cellPx}" stroke="rgba(105,130,100,0.2)" stroke-width="1"/>`
  html += `</svg>`

  for (const it of grid.items) {
    const iw = (it.rotated ? getItemDef(it.itemId).height : getItemDef(it.itemId).width) * cellPx
    const ih = (it.rotated ? getItemDef(it.itemId).width : getItemDef(it.itemId).height) * cellPx
    const pad = 2
    const badge = itemBadgeText(it)
    const dur = it.durability !== undefined ? Math.round(it.durability) : ''
    const dimCls = opts?.dimUids?.has(it.uid) ? ' dimmed' : ''
    html += `<div class="g-item ${itemTierClass(it.itemId)}${dimCls} ${selectedUid === it.uid ? 'selected' : ''}" data-uid="${esc(it.uid)}" data-item="${esc(it.itemId)}" data-source="${esc(gridKey)}" title="${esc(getItemDef(it.itemId).name)}" style="left:${it.x * cellPx + pad / 2}px;top:${it.y * cellPx + pad / 2}px;width:${iw - pad}px;height:${ih - pad}px">`
    html += `<img src="${iconFor(it.itemId)}" alt="${esc(getItemDef(it.itemId).name)}"/>`
    if (dur !== '') html += `<span class="dur">${dur}</span>`
    if (badge) html += `<span class="cnt">${badge}</span>`
    html += `</div>`
  }
  html += `</div>`
  return html
}

export function tooltipHtml(it: GridItem): string {
  const def = getItemDef(it.itemId)
  const lines: string[] = []
  lines.push(`<div class="kv"><span>分类 / 尺寸</span><b>${catName(def.category)} · ${def.width}×${def.height}格</b></div>`)
  lines.push(`<div class="kv"><span>单件价值 / 重量</span><b>₽${def.baseValue.toLocaleString()} · ${def.weight}kg</b></div>`)
  if (it.count > 1) lines.push(`<div class="kv"><span>堆叠数量</span><b>×${it.count}（共 ₽${(def.baseValue * it.count).toLocaleString()}）</b></div>`)
  if (def.weapon) {
    const w = def.weapon
    lines.push(`<div class="kv"><span>口径 / 射速</span><b>${w.calibre} · ${w.rpm} RPM (${fireModeName(w.fireMode)})</b></div>`)
    lines.push(`<div class="kv"><span>基础肉伤 / 散布</span><b>${w.damage} · ${(w.spread * 1000).toFixed(1)}mrad</b></div>`)
    lines.push(`<div class="kv"><span>弹匣 / 当前弹量</span><b>${w.magazine} / ${it.ammoLoaded ?? 0}</b></div>`)
  }
  if (def.ammo) {
    lines.push(`<div class="kv"><span>穿透 / 伤害倍率</span><b>${def.ammo.penetration} / ${def.ammo.damageMult.toFixed(2)}</b></div>`)
  }
  if (def.protection) {
    lines.push(`<div class="kv"><span>防护等级 / 耐久</span><b>${def.protection.armorClass}级 · ${Math.round(it.durability ?? 0)}/${def.protection.maxDurability}</b></div>`)
    lines.push(`<div class="kv"><span>覆盖部位</span><b>${def.protection.covers.map((c) => BODY_PART_NAMES[c as keyof typeof BODY_PART_NAMES] ?? c).join('、')}</b></div>`)
  }
  if (def.med) {
    const m = def.med
    lines.push(`<div class="kv"><span>治疗量 / 耗时</span><b>${m.healAmount} HP / ${m.useTimeSec}s</b></div>`)
    const tags: string[] = []
    if (m.stopsBleeding) tags.push('止血')
    if (m.repairsBlackLimb) tags.push('修复黑肢')
    if (m.painReliefSec > 0) tags.push(`止痛 ${m.painReliefSec}s`)
    lines.push(`<div>功能：${tags.join(' · ') || '治疗'}</div>`)
  }
  if (def.backpack) lines.push(`<div class="kv"><span>背包格容量</span><b>${def.backpack.gridWidth}×${def.backpack.gridHeight}</b></div>`)
  lines.push(`<div style="margin-top:5px;color:#9fb296;font-size:11px">${esc(def.description)}</div>`)
  return `<h4>${esc(def.name)}</h4>${lines.join('')}`
}

export function catName(cat: string): string {
  const m: Record<string, string> = { weapon: '武器', ammo: '弹药', armor: '护甲', helmet: '头盔', backpack: '背包', meds: '医疗', valuable: '贵重品', key: '门禁钥匙' }
  return m[cat] ?? cat
}

export function fireModeName(f: string): string {
  const m: Record<string, string> = { auto: '全自动', semi: '半自动', bolt: '栓动', burst: '点射' }
  return m[f] ?? f
}

export function totalHp(h: Loadout | { parts: Record<string, { hp: number }> }): number {
  if (!('parts' in h)) return 0
  return Object.values(h.parts).reduce((s, p) => s + p.hp, 0)
}

export const MAX_TOTAL_HP = BODY_PARTS.reduce((s, p) => s + PART_BASE_HP[p], 0)

export function quickMedMap(lo: Loadout): Record<string, { uid: string; name: string } | null> {
  const result: Record<string, { uid: string; name: string } | null> = { '4': null, '5': null, '6': null, '7': null }
  const wantKind: Record<string, string> = { '4': 'bandage', '5': 'ifak', '6': 'surgical', '7': 'painkiller' }
  for (const k of ['4', '5', '6', '7']) {
    const items = [...lo.pockets.items, ...lo.bag.items, ...lo.secure.items]
    const found = items.find((it) => getItemDef(it.itemId).med?.kind === (wantKind[k] as MedSpec['kind']))
    if (found) result[k] = { uid: found.uid, name: getItemDef(found.itemId).name }
  }
  return result
}

export function reserveAmmoText(lo: Loadout, calibre: string): string {
  let sum = 0
  for (const g of [lo.pockets, lo.bag, lo.secure]) {
    for (const it of g.items) {
      const spec = getItemDef(it.itemId).ammo
      if (spec && spec.calibre === calibre) sum += it.count
    }
  }
  return String(sum)
}

export function renderHealthPanel(h: import('@gray-zone/combat').HealthState, stamina: number, nowSec: number, compact = false): string {
  const partPos: Record<string, { x: number; y: number; w: number; h: number; rx?: number; labelX: number; labelY: number }> = {
    head: { x: 44, y: 4, w: 24, h: 24, rx: 8, labelX: 56, labelY: 20 },
    thorax: { x: 36, y: 32, w: 40, h: 36, rx: 3, labelX: 56, labelY: 53 },
    stomach: { x: 40, y: 70, w: 32, h: 24, rx: 3, labelX: 56, labelY: 85 },
    leftArm: { x: 14, y: 34, w: 18, h: 56, rx: 4, labelX: 23, labelY: 62 },
    rightArm: { x: 80, y: 34, w: 18, h: 56, rx: 4, labelX: 89, labelY: 62 },
    leftLeg: { x: 37, y: 98, w: 17, h: 72, rx: 4, labelX: 45, labelY: 134 },
    rightLeg: { x: 58, y: 98, w: 17, h: 72, rx: 4, labelX: 66, labelY: 134 },
  }
  let svg = `<svg class="body-svg" viewBox="0 0 112 176">`
  const rows: string[] = []
  for (const p of BODY_PARTS) {
    const st = h.parts[p]
    const ratio = Math.max(0, st.hp / st.maxHp)
    const fill = st.hp <= 0 ? '#1f1f1f' : ratio < 0.3 ? '#c93b3b' : ratio < 0.6 ? '#d4a237' : '#5da664'
    const stroke = st.bleeding ? '#ff3b3b' : '#2b3b2b'
    const sw = st.bleeding ? 2.5 : 1.2
    const pos = partPos[p]!
    svg += `<rect x="${pos.x}" y="${pos.y}" width="${pos.w}" height="${pos.h}" rx="${pos.rx ?? 4}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
    if (!compact) {
      rows.push(`<div class="part-row"><span>${BODY_PART_NAMES[p]}</span><b style="color:${st.hp <= 0 ? '#ff5c5c' : st.bleeding ? '#ff8080' : '#dbe5d4'}">${Math.max(0, Math.round(st.hp))}/${st.maxHp}${st.bleeding ? ' 🩸' : ''}</b></div>`)
    }
  }
  svg += `</svg>`
  if (compact) return svg
  const total = Object.values(h.parts).reduce((s, p) => s + Math.max(0, p.hp), 0)
  const hpRatio = total / MAX_TOTAL_HP
  const bleed = hasBleeding(h)
  const pain = isPainRelieved(h, nowSec)
  const painActive = Object.values(h.parts).some((p) => p.hp < p.maxHp * 0.6) && pain
  return `${svg}<div class="vital-bars">
    <div class="hp-total">${Math.round(total)}<small> / ${MAX_TOTAL_HP} HP</small></div>
    <div class="bar-track"><div class="bar-fill" style="width:${(hpRatio * 100).toFixed(1)}%;background:${hpRatio < 0.35 ? '#d64b4b' : '#77c46b'}"></div></div>
    <div style="font-size:10px;color:#9fb098;margin-bottom:3px">体力 ${Math.round(stamina)}</div>
    <div class="bar-track"><div class="bar-fill stamina" style="width:${stamina.toFixed(1)}%"></div></div>
    <div style="margin-top:6px">${rows.join('')}</div>
    <div class="status-tags">
      ${bleed ? '<span class="stag">出血中</span>' : ''}
      ${painActive ? '<span class="stag pain">止痛生效</span>' : ''}
      ${!bleed && !painActive ? '<span class="stag good">状态稳定</span>' : ''}
    </div>
  </div>`
}

export function loadoutSummary(lo: Loadout): { weight: string; value: number } {
  const value = [...lo.pockets.items, ...lo.bag.items, ...lo.secure.items].reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0)
  return { weight: `${loadoutWeight(lo).toFixed(1)} kg`, value }
}

export function containerValue(grid: { items: GridItem[] }): number {
  return grid.items.reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0)
}
