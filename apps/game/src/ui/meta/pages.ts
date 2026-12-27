/**
 * 局外页面：大厅 / 地图选择 / 快捷配装 / 个人主页 + 衍生页（勋章 / 名片 / CAT / 段位）。
 * 统一采用 r.zip 示例的深绿荧光骨架、固定右下角 CTA 与 SVG 图标。
 */
import { MAP_LIST, type MapMeta } from '@gray-zone/maps'
import { getItemDef } from '@gray-zone/items'
import type { ProfileData } from '@gray-zone/raid'
import {
  applyQuickKit, CARD_DEFS, MEDAL_DEFS, OPERATORS, QUICK_KITS, RANK_TIERS,
  rankOf, unlockedMedals, type MetaState,
} from './metaStore'
import {
  bgLayerHtml, bottomTabsHtml, characterSilhouetteHtml, ctaHtml, esc,
  mapThumbSvg, roundCrestSvg, topBarHtml, triMedalSvg,
} from './shell'

export type MetaPage = 'lobby' | 'maps' | 'quickkit' | 'profile' | 'medals' | 'cards' | 'cat' | 'rank'

export interface MetaPageContext {
  getProfile: () => ProfileData
  setProfile: (p: ProfileData) => void
  getMeta: () => MetaState
  setMeta: (m: MetaState) => void
  notify: (msg: string, bad?: boolean) => void
  openStash: () => void
  openTrader: () => void
  openSettings: (tab?: 'controls' | 'keybinds') => void
  autoKit: () => void
  startRaid: () => void
  spawns: { name: string; position: [number, number, number] }[]
  selectedMapId: string
  setSelectedMapId: (id: string) => void
  spawnIndex: number
  setSpawnIndex: (i: number) => void
  setPage: (page: MetaPage) => void
}

const LOBBY_TABS = [
  { id: 'lobby', label: '藏身处' }, { id: 'maps', label: '地图' },
  { id: 'quickkit', label: '配装' }, { id: 'profile', label: '作战' }, { id: 'stash', label: '仓库' },
]

function money(n: number): string {
  return `₽${Math.round(n).toLocaleString('en-US')}`
}

function weaponSvg(): string {
  return `<svg viewBox="0 0 320 70" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <path d="M22 26 H268 V38 H22 Z" fill="#1E3629" stroke="#335845" stroke-width="1.5"/>
    <rect x="88" y="38" width="34" height="24" rx="2" fill="#1A2E23" stroke="#335845" stroke-width="1.5"/>
    <rect x="214" y="20" width="38" height="10" rx="2" fill="#1B3126" stroke="#335845" stroke-width="1.5"/>
    <rect x="48" y="22" width="34" height="16" rx="2" fill="none" stroke="#335845" stroke-width="1.5"/>
    <path d="M18 32 H304" stroke="#6BE38B" stroke-width="1.5" stroke-opacity="0.7"/>
  </svg>`
}

function heroPanelHtml(opts: { back: boolean; activeIcon: number; title?: string }): string {
  return `${bgLayerHtml()}${topBarHtml({ back: opts.back, activeIcon: opts.activeIcon })}
  ${opts.title ? `<div class="rf-page-head"><h2>${esc(opts.title)}</h2><div class="rf-underline"></div></div>` : ''}`
}

function sideTabsHtml(active: MetaPage): string {
  const items: { id: MetaPage | 'stash'; label: string; svg: string }[] = [
    { id: 'profile', label: '个人主页', svg: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>' },
    { id: 'medals', label: '勋章', svg: '<path d="M12 3 21 19H3z"/>' },
    { id: 'cards', label: '名片', svg: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="9" r="2"/>' },
    { id: 'cat', label: 'CAT 干员', svg: '<path d="M12 2 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6z"/>' },
    { id: 'rank', label: '段位', svg: '<path d="M12 3 3 9l3 11h12l3-11z"/>' },
    { id: 'stash', label: '仓库', svg: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 10h18M10 3v18"/>' },
  ]
  return `<div class="rf-side-tabs">${items.map((it) => `<button type="button" class="rf-side-tab${active === it.id ? ' active' : ''}" data-act="nav-${it.id}" title="${esc(it.label)}" aria-label="${esc(it.label)}">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${it.svg}</svg>
  </button>`).join('')}</div>`
}

function bottomNav(activeId: string, tail = '雾港市 · 临渊封锁带'): string {
  return bottomTabsHtml(LOBBY_TABS, Math.max(0, LOBBY_TABS.findIndex((t) => t.id === activeId)), tail)
}

/** 大厅：按 大厅参考.png 布局 */
function lobbyHtml(ctx: MetaPageContext): string {
  const p = ctx.getProfile()
  const m = ctx.getMeta()
  const r = rankOf(m)
  const op = OPERATORS.find((o) => o.id === m.operatorId) ?? OPERATORS[0]!
  const medals = unlockedMedals(m, p)
  const winRate = p.stats.raids > 0 ? Math.round((p.stats.extractions / p.stats.raids) * 100) : 0

  return `<div class="rf-screen rf-lobby">
    ${heroPanelHtml({ back: false, activeIcon: 9 })}
    <div class="rf-area">
      <div class="rf-hero">${characterSilhouetteHtml({ accent: op.accent })}</div>

      <div class="rf-left">
        <div class="rf-card rf-banner">
          <div class="rf-banner-art">${triMedalSvg('gold', true, 64)}</div>
          <div class="rf-banner-body">
            <div class="rf-title" style="margin:0">${esc(r.tier.name)}</div>
            <div class="rf-skel-line" style="width:92%"></div>
            <div class="rf-skel-line" style="width:76%"></div>
            <div class="rf-skel-line" style="width:84%"></div>
            <button type="button" class="rf-banner-btn" data-act="nav-quickkit">快捷配装</button>
          </div>
        </div>
        <div class="rf-k" style="margin:8px 0 0 4px">段位积分 ${m.rankScore} · 勋章 ${medals.length}/${MEDAL_DEFS.length}</div>
        <div class="rf-card rf-info">
          <div class="rf-sub">撤离率 <b style="color:var(--rf-green)">${winRate}%</b> · 行动 ${p.stats.raids} 次</div>
          <div class="rf-sub" style="margin-top:4px">资产估值 ${money(p.money + p.stash.items.reduce((s, i) => s + getItemDef(i.itemId).baseValue * i.count, 0))}</div>
          <div class="rf-bar" style="margin-top:10px"><i style="width:${Math.round(r.progress * 100)}%"></i></div>
        </div>
      </div>

      <div class="rf-right">
        <div class="rf-card rf-op-card" data-act="nav-profile" style="cursor:pointer">
          <div class="rf-op-circle">${esc(op.name.slice(0, 1))}</div>
          <div class="rf-op-lines">
            <div class="rf-k">${esc(op.codename)}</div>
            <div class="rf-metric" style="font-size:13px">${esc(op.name)} · ${esc(r.tier.name)}</div>
            <div class="rf-k">${esc(op.role)}</div>
          </div>
        </div>
        <div class="rf-card rf-list-item" data-act="nav-stash" data-testid="open-stash-btn">
          <div class="rf-list-ic">▤</div>
          <div class="rf-list-lines">
            <div class="rf-k" style="color:var(--rf-text)">仓库 · ${p.stash.items.length} 组物资</div>
            <div class="rf-k">点击整理与管理装备</div>
          </div>
        </div>
        <div class="rf-card rf-list-item" data-act="nav-trader" data-testid="open-trader-btn">
          <div class="rf-list-ic">₽</div>
          <div class="rf-list-lines">
            <div class="rf-k" style="color:var(--rf-text)">交易行 · 物资补给</div>
            <div class="rf-k">出售战利品与采购装备</div>
          </div>
        </div>
        <div class="rf-card rf-list-item" data-act="auto-kit" data-testid="auto-kit-btn">
          <div class="rf-list-ic">⚡</div>
          <div class="rf-list-lines">
            <div class="rf-k" style="color:var(--rf-text)">一键战备 · 快速整备</div>
            <div class="rf-k">从仓库自动装配最优装备</div>
          </div>
        </div>
        <div class="rf-card rf-log-card">
          ${['撤离记录', `成功 ${p.stats.extractions} · 击杀 ${p.stats.kills}`,
            `最佳单局 ${money(m.bestLootValue)}`, `当前连撤 ${m.streak} 次`, `赛季段位 ${r.tier.name}`,
            `累计伤害 ${m.totalDamage}`].map((line, i) => `<div class="${i === 0 ? 'rf-k' : 'rf-skel-line'}" style="${i === 0 ? 'color:var(--rf-accent)' : `width:${95 - i * 7}%`}">${i === 0 ? esc(line) : ''}</div>`).join('')}
        </div>
      </div>
    </div>
    ${bottomNav('lobby', '微光回收队 · 雾港市')}
    ${ctaHtml('开始行动', 'start-raid-btn')}
    <div class="rf-watermark">灰潮纪元 · 临渊封锁带</div>
  </div>`
}

/** 地图选择：按 地图选择页.png 布局 */
function mapsHtml(ctx: MetaPageContext): string {
  const cur = MAP_LIST.find((x) => x.id === ctx.selectedMapId) ?? MAP_LIST[0]
  const tiles = [
    ...MAP_LIST,
    ...[
      { id: 'lock_1', name: '灰岸隔离带', subtitle: '封锁中 · 高污染区', difficulty: '极高', zones: [], playable: false, region: '雾港市北岸', positioning: '资料待回收', botCountHint: 0 },
      { id: 'lock_2', name: '深潮能源站', subtitle: '封锁中 · 深潮核心', difficulty: '极高', zones: [], playable: false, region: '外海平台', positioning: '资料待回收', botCountHint: 0 },
      { id: 'lock_3', name: '北岸重工', subtitle: '封锁中 · 重装防线', difficulty: '高', zones: [], playable: false, region: '北岸工业带', positioning: '资料待回收', botCountHint: 0 },
      { id: 'lock_4', name: '旧城商业街', subtitle: '封锁中 · 巷战区', difficulty: '中', zones: [], playable: false, region: '雾港市区', positioning: '资料待回收', botCountHint: 0 },
      { id: 'lock_5', name: '潮汐船坞', subtitle: '封锁中 · 水下船坞', difficulty: '高', zones: [], playable: false, region: '南湾', positioning: '资料待回收', botCountHint: 0 },
    ] as unknown as MapMeta[],
  ].slice(0, 6)

  const modes = ['普通', '封锁', '夜袭', '高危', '双人', '演练']
  const tileHtml = (t: MapMeta) => `<button type="button" class="rf-map-tile${t.id === ctx.selectedMapId ? ' selected' : ''}${t.playable ? '' : ' locked'}"
      data-map-id="${esc(t.id)}" data-testid="map-card-${esc(t.id)}" ${t.playable ? '' : 'disabled'}>
      <div class="rf-map-thumb">${mapThumbSvg(t.id)}${t.id === ctx.selectedMapId ? '<div class="rf-map-check">✓</div>' : ''}</div>
      <div class="rf-map-foot"><div style="min-width:0">
        <div class="rf-map-name">${esc(t.name)}</div>
        <div class="rf-map-sub">${esc(t.subtitle)}</div>
      </div><span class="rf-pill${t.playable ? '' : ' gold'}">${t.playable ? esc(t.difficulty) : '封锁'}</span></div>
    </button>`

  return `<div class="rf-screen rf-maps">
    ${heroPanelHtml({ back: true, activeIcon: 1, title: '地图选择' })}
    <div class="rf-area">
      <div class="rf-map-grid">${tiles.map(tileHtml).join('')}</div>
      <div class="rf-card rf-detail">
        <div class="rf-title">${cur ? esc(cur.name) : '旧港区'}</div>
        <div class="rf-k">${cur ? esc(cur.region) : ''} · ${cur ? esc(cur.positioning) : ''}</div>
        <div class="rf-detail-map">${mapThumbSvg(cur?.id ?? 'old_port')}
          <div style="position:absolute;left:8px;top:8px" class="rf-pill">${cur ? `${cur.zones.length} 大分区` : ''}</div>
          <div style="position:absolute;right:10px;bottom:8px" class="rf-k">封锁等级 ${cur ? esc(cur.difficulty) : ''}</div>
        </div>
        <div class="rf-bar"><i style="width:${cur?.playable ? 100 : 32}%"></i></div>
        <div class="rf-sub">${cur ? esc(cur.playNotes?.[0] ?? '') : ''}</div>
        <div class="rf-sub">部署点：${ctx.spawns.length} 处 · 预计敌情约 ${cur?.botCountHint ?? 0} 人</div>
        <div class="rf-detail-stats">
          ${([['行动次数', String(ctx.getProfile().stats.raids)], ['成功撤离', String(ctx.getProfile().stats.extractions)],
            ['部署点', `${ctx.spawnIndex + 1}/${ctx.spawns.length}`], ['难度', cur?.difficulty ?? '入门']] as [string, string][])
            .map(([k, v]) => `<div class="rf-detail-stat"><div class="rf-k">${esc(k)}</div><div class="rf-metric" style="font-size:14px;margin-top:4px">${esc(v)}</div></div>`).join('')}
        </div>
        <div class="rf-modes">${modes.map((m, i) => `<button type="button" class="rf-mode${i === 0 ? ' active' : ''}" data-act="map-mode" data-idx="${i}">${m}</button>`).join('')}</div>
      </div>
    </div>
    ${bottomNav('maps')}
    ${ctaHtml('开始行动', 'start-raid-btn')}
    <div class="rf-watermark">旧港区 · 雾港市港口封锁区</div>
  </div>`
}

/** 快捷配装：按 快捷配装.png 布局 */
function quickkitHtml(ctx: MetaPageContext): string {
  const p = ctx.getProfile()
  const m = ctx.getMeta()
  const kit = QUICK_KITS.find((k) => k.id === m.kitId) ?? QUICK_KITS[0]!
  const slots: [string, string | null][] = [
    ['主武器', p.loadout.primary ? getItemDef(p.loadout.primary.itemId).name : null],
    ['副武器', p.loadout.secondary ? getItemDef(p.loadout.secondary.itemId).name : null],
    ['防弹衣', p.loadout.armor ? getItemDef(p.loadout.armor.itemId).name : null],
    ['头盔', p.loadout.helmet ? getItemDef(p.loadout.helmet.itemId).name : null],
    ['背包', p.loadout.backpack ? getItemDef(p.loadout.backpack.itemId).name : null],
    ['安全箱', `${p.loadout.secure.items.length} 件`],
    ['口袋', `${p.loadout.pockets.items.length} 件`],
    ['背囊', `${p.loadout.bag.items.length} 件`],
  ]
  const invList = [kit.primary, kit.secondary, kit.armor, kit.helmet, kit.backpack, kit.ammo, ...kit.meds]
  const cellHtml = (id: string) => `<div class="rf-inv-cell filled"><span style="color:var(--rf-green)">◆</span><span>${esc(getItemDef(id).name.slice(0, 8))}</span></div>`

  return `<div class="rf-screen rf-kit">
    ${heroPanelHtml({ back: true, activeIcon: 7, title: '快捷配装' })}
    <div class="rf-area">
      <div class="rf-col rf-col-a">
        <div class="rf-title">当前装备</div>
        <div class="rf-gear-body">
          <div class="rf-gear-side">${slots.slice(0, 4).map(([k, v]) => `<div class="rf-slot-tile" data-act="nav-stash"><div class="rf-k">${esc(k)}</div><div class="rf-slot-name">${esc(v ?? '未装备')}</div></div>`).join('')}</div>
          <div class="rf-gear-fig">${characterSilhouetteHtml({ accent: '#6BE38B', gun: false })}</div>
          <div class="rf-gear-side">${slots.slice(4).map(([k, v]) => `<div class="rf-slot-tile" data-act="nav-stash"><div class="rf-k">${esc(k)}</div><div class="rf-slot-name">${esc(v ?? '空')}</div></div>`).join('')}</div>
        </div>
        <div class="rf-bar" style="margin-top:6px"><i style="width:${Math.min(100, Math.round((p.loadout.bag.items.length / Math.max(1, p.loadout.bag.width * p.loadout.bag.height)) * 100))}%"></i></div>
      </div>
      <div class="rf-col rf-col-b">
        <div class="rf-title">配装预设</div>
        <div class="rf-kit-list">${QUICK_KITS.map((k, i) => `<button type="button" class="rf-kit-item${k.id === kit.id ? ' selected' : ''}" data-act="pick-kit" data-id="${esc(k.id)}">
          <div class="rf-kit-medal">${triMedalSvg(i >= 2 ? 'gold' : i === 1 ? 'bronze' : 'silver', true, 28)}</div>
          <div class="rf-kit-meta"><b>${esc(m.kitNames[i] ?? k.name)}</b><small>${esc(k.desc)}</small>
            <div class="rf-bar"><i style="width:${70 + i * 8}%"></i></div></div>
        </button>`).join('')}</div>
      </div>
      <div class="rf-col rf-col-c">
        <div class="rf-title">${esc(kit.name)} · 装备清单</div>
        <div class="rf-weapon-preview">${weaponSvg()}</div>
        <div class="rf-inv-grid">${invList.map(cellHtml).join('')}${Array.from({ length: 16 - invList.length }, () => '<div class="rf-inv-cell">·</div>').join('')}</div>
      </div>
      <div class="rf-foot-strip">
        ${['配装估值', '弹药口径', '医疗配置'].map((t) => `<div class="rf-foot-box">${esc(t)}</div>`).join('')}
      </div>
    </div>
    ${bottomNav('quickkit')}
    ${ctaHtml('套用配装', 'apply-kit-btn', 'apply-kit')}
    <div class="rf-watermark">快捷配装 · 一键整备</div>
  </div>`
}

/** 个人主页：按 个人主页.png 布局 */
function profileHtml(ctx: MetaPageContext): string {
  const p = ctx.getProfile()
  const m = ctx.getMeta()
  const r = rankOf(m)
  const op = OPERATORS.find((o) => o.id === m.operatorId) ?? OPERATORS[0]!
  const medals = unlockedMedals(m, p)
  const topMedals = medals.slice(0, 5)
  const card = CARD_DEFS.find((c) => c.id === m.cardId) ?? CARD_DEFS[0]!
  const cols: [string, string][] = [
    ['干员', op.name], ['代号', op.codename], ['段位', r.tier.name], ['名片', card.name],
    ['行动', String(p.stats.raids)], ['撤离', String(p.stats.extractions)], ['击杀', String(p.stats.kills)], ['连撤', String(m.bestStreak)],
  ]
  return `<div class="rf-screen rf-profile">
    ${heroPanelHtml({ back: true, activeIcon: 2 })}
    ${sideTabsHtml('profile')}
    <div class="rf-area">
      <div class="rf-left-col">
        <div class="rf-card rf-hero-card">
          <div class="rf-crest">${roundCrestSvg(r.tier.code, 84)}</div>
          <div class="rf-stat-cols">${cols.map(([k, v]) => `<div class="rf-stat-col"><span class="rf-k">${esc(k)}</span><b>${esc(v)}</b><div class="rf-skel-line" style="width:80%"></div></div>`).join('')}</div>
          <div style="position:absolute;left:14px;right:14px;bottom:10px" class="rf-bar"><i style="width:${Math.round(r.progress * 100)}%"></i></div>
        </div>
        <div class="rf-card rf-equip-card">
          <div class="rf-k" style="color:var(--rf-accent)">当前主力与荣誉</div>
          <div class="rf-equip-row">
            <div class="rf-weapon-glyph">${weaponSvg()}</div>
            <div class="rf-tri-slot">${triMedalSvg('gold', true, 34)}</div>
            <div style="flex:1;display:flex;flex-direction:column;gap:7px">
              <div class="rf-k" style="color:var(--rf-text)">${esc(p.loadout.primary ? getItemDef(p.loadout.primary.itemId).name : '未装备主武器')}</div>
              <div class="rf-bar"><i style="width:${Math.min(100, Math.round((medals.length / MEDAL_DEFS.length) * 100))}%"></i></div>
              <div class="rf-k">勋章 ${medals.length}/${MEDAL_DEFS.length} · 段位积分 ${m.rankScore}</div>
            </div>
          </div>
        </div>
        <div class="rf-mini-grid">${Array.from({ length: 5 }, (_, i) => `<div class="rf-mini-box">${topMedals[i] ? triMedalSvg(topMedals[i]!.tier, true, 24) : '<span style="opacity:.4">△</span>'}</div>`).join('')}</div>
      </div>
      <div class="rf-right-fig">${characterSilhouetteHtml({ accent: op.accent })}</div>
      <button type="button" class="rf-round-medal" data-act="nav-medals" title="勋章系统">${triMedalSvg('gold', true, 30)}</button>
      <div class="rf-bottom-tabs">
        ${[['主页', 'nav-profile'], ['勋章', 'nav-medals'], ['名片', 'nav-cards'], ['干员', 'nav-cat'], ['段位', 'nav-rank']]
          .map(([label, act], i) => `<button type="button" class="rf-tab${i === 0 ? ' active' : ''}" data-act="${act}">${label}</button>`).join('')}
      </div>
    </div>
    ${bottomNav('profile')}
    ${ctaHtml('开始行动', 'start-raid-btn')}
    <div class="rf-watermark">${esc(op.codename)} · ${esc(card.name)}</div>
  </div>`
}

/** 勋章展厅（衍生页面） */
function medalsHtml(ctx: MetaPageContext): string {
  const p = ctx.getProfile()
  const m = ctx.getMeta()
  const owned = new Set(m.medals)
  const count = unlockedMedals(m, p).length
  return `<div class="rf-screen rf-grid-page">
    ${heroPanelHtml({ back: true, activeIcon: 3, title: '勋章系统' })}
    ${sideTabsHtml('medals')}
    <div class="rf-body" style="left:5.6%;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:minmax(120px,1fr)">
      ${MEDAL_DEFS.map((d) => {
        const ok = owned.has(d.id)
        const [cur, max] = d.progress(m, p)
        return `<div class="rf-medal-card${ok ? ' unlocked' : ''}" style="opacity:${ok ? 1 : .62}">
          <div class="rf-medal-top"><div style="width:44px;height:44px;display:grid;place-items:center">${triMedalSvg(d.tier, ok, 40)}</div>
            <div style="min-width:0"><h4>${esc(d.name)}</h4><span class="rf-pill${ok ? '' : ' gold'}">${ok ? '已解锁' : d.tier === 'gold' ? '金章' : d.tier === 'silver' ? '银章' : '铜章'}</span></div></div>
          <p>${esc(d.desc)}</p>
          <div class="rf-bar${d.tier === 'gold' ? ' gold' : ''}" style="width:100%"><i style="width:${Math.round((cur / max) * 100)}%"></i></div>
          <span class="rf-k">${ok ? '达成' : `${cur} / ${max}`}</span>
        </div>`
      }).join('')}
    </div>
    ${bottomNav('profile', `已解锁 ${count} / ${MEDAL_DEFS.length} 枚勋章`)}
    <div class="rf-watermark">勋章记录随真实战绩自动更新</div>
  </div>`
}

/** 名片库（衍生页面） */
function cardsHtml(ctx: MetaPageContext): string {
  const p = ctx.getProfile()
  const m = ctx.getMeta()
  return `<div class="rf-screen rf-grid-page">
    ${heroPanelHtml({ back: true, activeIcon: 4, title: '名片系统' })}
    ${sideTabsHtml('cards')}
    <div class="rf-body" style="left:5.6%;grid-template-columns:repeat(4,minmax(0,1fr));align-items:stretch">
      ${CARD_DEFS.map((c) => {
        const ok = c.unlock(m, p)
        const active = c.id === m.cardId
        return `<div class="rf-card-preview${active ? ' selected' : ''}${ok ? '' : ' locked'}" data-act="pick-card" data-id="${esc(c.id)}" style="--rf-accent:${c.accent}">
          <div class="rf-card-art">
            ${characterSilhouetteHtml({ accent: c.accent, gun: false, className: '' })}
            <div class="rf-medals-row">${[0, 1, 2].map(() => triMedalSvg('gold', ok, 22)).join('')}</div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <div style="min-width:0"><div class="rf-metric" style="font-size:13px">${esc(c.name)}</div><div class="rf-k">${esc(c.desc)}</div></div>
            ${active ? '<span class="rf-pill">使用中</span>' : ok ? '<span class="rf-pill gold">可用</span>' : '<span class="rf-k">未解锁</span>'}
          </div>
          <div class="rf-k">${esc(c.unlockText)}</div>
        </div>`
      }).join('')}
    </div>
    ${bottomNav('profile', `当前名片 · ${esc(CARD_DEFS.find((c) => c.id === m.cardId)?.name ?? '')}`)}
    <div class="rf-watermark">名片展示于个人主页与结算页</div>
  </div>`
}

/** CAT 干员系统（衍生页面，至少 1 个角色） */
function catHtml(ctx: MetaPageContext): string {
  const p = ctx.getProfile()
  const m = ctx.getMeta()
  const active = OPERATORS.find((o) => o.id === m.operatorId) ?? OPERATORS[0]!
  return `<div class="rf-screen rf-grid-page">
    ${heroPanelHtml({ back: true, activeIcon: 5, title: 'CAT 干员档案' })}
    ${sideTabsHtml('cat')}
    <div class="rf-body" style="left:5.6%;grid-template-columns:34% 1fr;grid-auto-rows:1fr">
      <div style="display:flex;flex-direction:column;gap:10px;overflow-y:auto">
        ${OPERATORS.map((op) => {
          const ok = op.unlock(m, p)
          return `<div class="rf-operator-card${op.id === active.id ? ' selected' : ''}${ok ? '' : ' locked'}" data-act="pick-operator" data-id="${esc(op.id)}" style="--rf-accent:${op.accent}">
            <div style="display:flex;align-items:center;gap:10px">
              <div class="rf-op-circle" style="border-color:${op.accent};color:${op.accent}">${esc(op.name.slice(0, 1))}</div>
              <div><div class="rf-metric" style="font-size:14px">${esc(op.name)}</div><div class="rf-k">${esc(op.codename)}</div></div>
              ${op.id === active.id ? '<span class="rf-pill" style="margin-left:auto">出战中</span>' : ok ? '<span class="rf-pill gold" style="margin-left:auto">可切换</span>' : ''}
            </div>
            <div class="rf-k">${esc(op.role)}</div>
            ${ok ? '' : `<div class="rf-k" style="color:var(--rf-gold)">${esc(op.unlockText)}</div>`}
          </div>`
        }).join('')}
      </div>
      <div class="rf-card" style="position:relative;padding:18px 22px;overflow:hidden">
        <div class="rf-pill" style="--rf-accent:${active.accent}">${esc(active.codename)}</div>
        <div class="rf-metric" style="font-size:32px;margin:8px 0 2px;color:${active.accent}">${esc(active.name)}</div>
        <div class="rf-sub" style="margin-bottom:14px">${esc(active.role)}</div>
        <div style="width:52%;position:relative;z-index:2">
          <div class="rf-k" style="color:var(--rf-accent);margin-bottom:6px">档案</div>
          <div class="rf-sub" style="color:var(--rf-text);line-height:1.9">${esc(active.bio)}</div>
          <div class="rf-k" style="color:var(--rf-accent);margin:14px 0 6px">CAT 特长</div>
          <div class="rf-sub" style="color:var(--rf-text)">${esc(active.trait)}</div>
        </div>
        <div style="position:absolute;right:0;bottom:0;width:46%;height:92%;opacity:.85">
          ${characterSilhouetteHtml({ accent: active.accent })}
        </div>
      </div>
    </div>
    ${bottomNav('profile', `CAT 干员 · ${esc(active.name)}`)}
    <div class="rf-watermark">微光回收队 / 深潮能源 · 干员登记</div>
  </div>`
}

/** 段位系统（衍生页面） */
function rankHtml(ctx: MetaPageContext): string {
  const m = ctx.getMeta()
  const r = rankOf(m)
  return `<div class="rf-screen rf-grid-page">
    ${heroPanelHtml({ back: true, activeIcon: 6, title: '段位系统 · 赛季档案' })}
    ${sideTabsHtml('rank')}
    <div class="rf-body" style="left:5.6%;grid-template-columns:44% 1fr;grid-auto-rows:1fr">
      <div class="rf-rank-hero" style="flex-direction:column;justify-content:center;text-align:center;gap:10px">
        <div class="rf-rank-crest">${roundCrestSvg(r.tier.code, 118)}</div>
        <div class="rf-metric" style="font-size:26px;color:${r.tier.color}">${esc(r.tier.name)}</div>
        <div class="rf-k">${m.rankScore} 积分 · ${r.next ? `距 ${esc(r.next.name)} 还差 ${r.next.minScore - m.rankScore}` : '已达最高段位'}</div>
        <div class="rf-bar gold" style="width:100%"><i style="width:${Math.round(r.progress * 100)}%"></i></div>
        <div class="rf-sub">成功撤离 +40 起，按击杀与带出估值加成；失败扣除 15 分。</div>
      </div>
      <div class="rf-card" style="padding:14px 18px;display:flex;flex-direction:column;gap:8px;overflow-y:auto">
        <div class="rf-title">段位阶梯 · 灰潮赛季 I</div>
        ${RANK_TIERS.map((t, i) => `<div style="display:flex;align-items:center;gap:12px;padding:7px 10px;border:1px solid ${i === r.index ? 'var(--rf-accent)' : 'var(--rf-line-soft)'};border-radius:6px;background:${i === r.index ? 'rgba(107,227,139,.08)' : '#12231A'}">
          <div style="width:30px;display:grid;place-items:center">${triMedalSvg(i >= 4 ? 'gold' : i >= 2 ? 'silver' : 'bronze', i <= r.index, 24)}</div>
          <div style="flex:1"><div class="rf-metric" style="font-size:13px;color:${t.color}">${esc(t.name)}</div><div class="rf-k">${esc(t.code)} · ${t.minScore} 分</div></div>
          ${i === r.index ? '<span class="rf-pill">当前</span>' : i < r.index ? '<span class="rf-k">已达成</span>' : '<span class="rf-k">未达成</span>'}
        </div>`).join('')}
      </div>
    </div>
    ${bottomNav('profile', `当前段位 · ${esc(r.tier.name)}`)}
    <div class="rf-watermark">灰潮赛季 I · 旧港区排位</div>
  </div>`
}

export function renderMetaPage(page: MetaPage, ctx: MetaPageContext): string {
  switch (page) {
    case 'lobby': return lobbyHtml(ctx)
    case 'maps': return mapsHtml(ctx)
    case 'quickkit': return quickkitHtml(ctx)
    case 'profile': return profileHtml(ctx)
    case 'medals': return medalsHtml(ctx)
    case 'cards': return cardsHtml(ctx)
    case 'cat': return catHtml(ctx)
    case 'rank': return rankHtml(ctx)
  }
}

/** 返回 true 表示该点击已被页面消费 */
export function handleMetaPageClick(target: HTMLElement, page: MetaPage, ctx: MetaPageContext): boolean {
  const mapBtn = target.closest('[data-map-id]') as HTMLElement | null
  if (mapBtn) {
    const id = mapBtn.dataset['mapId']
    const m = MAP_LIST.find((x) => x.id === id)
    if (!m) return true
    if (!m.playable) { ctx.notify(`${m.name} 尚在封锁中，暂未开放`, true); return true }
    ctx.setSelectedMapId(m.id)
    return true
  }

  const el = target.closest('[data-act]') as HTMLElement | null
  if (!el) return false
  const act = el.dataset['act'] ?? ''
  if (act === 'launch') { ctx.startRaid(); return true }
  if (act === 'auto-kit') { ctx.autoKit(); return true }
  if (act === 'apply-kit') {
    const kit = QUICK_KITS.find((k) => k.id === ctx.getMeta().kitId) ?? QUICK_KITS[0]!
    ctx.setProfile(applyQuickKit(ctx.getProfile(), kit))
    ctx.notify(`已套用「${kit.name}」`)
    return true
  }
  if (act === 'pick-kit') {
    const id = el.dataset['id']
    const kit = QUICK_KITS.find((k) => k.id === id)
    if (!kit) return true
    ctx.setMeta({ ...ctx.getMeta(), kitId: kit.id })
    return true
  }
  if (act === 'pick-card') {
    const id = el.dataset['id']
    const def = CARD_DEFS.find((c) => c.id === id)
    if (!def) return true
    if (!def.unlock(ctx.getMeta(), ctx.getProfile())) { ctx.notify(`尚未解锁：${def.unlockText}`, true); return true }
    ctx.setMeta({ ...ctx.getMeta(), cardId: def.id })
    ctx.notify(`名片已切换为「${def.name}」`)
    return true
  }
  if (act === 'pick-operator') {
    const id = el.dataset['id']
    const op = OPERATORS.find((o) => o.id === id)
    if (!op) return true
    if (!op.unlock(ctx.getMeta(), ctx.getProfile())) { ctx.notify(`尚未解锁：${op.unlockText}`, true); return true }
    ctx.setMeta({ ...ctx.getMeta(), operatorId: op.id })
    ctx.notify(`出战干员已切换为「${op.name}」`)
    return true
  }
  if (act === 'map-mode') {
    ctx.notify('作战模式已设为：普通（演示）')
    return true
  }

  const navMap: Record<string, () => void> = {
    'nav-lobby': () => ctx.setPage('lobby'),
    'nav-maps': () => ctx.setPage('maps'),
    'nav-quickkit': () => ctx.setPage('quickkit'),
    'nav-profile': () => ctx.setPage('profile'),
    'nav-medals': () => ctx.setPage('medals'),
    'nav-cards': () => ctx.setPage('cards'),
    'nav-cat': () => ctx.setPage('cat'),
    'nav-rank': () => ctx.setPage('rank'),
    'nav-stash': () => ctx.openStash(),
    'nav-trader': () => ctx.openTrader(),
    'nav-settings': () => ctx.openSettings('controls'),
    'nav-keybinds': () => ctx.openSettings('keybinds'),
    'tab-stash': () => ctx.openStash(),
    'tab-lobby': () => ctx.setPage('lobby'),
    'tab-maps': () => ctx.setPage('maps'),
    'tab-quickkit': () => ctx.setPage('quickkit'),
    'tab-profile': () => ctx.setPage('profile'),
  }
  if (navMap[act]) { navMap[act]!(); return true }
  // 顶栏/侧栏的同名动作兜底
  const short = act.replace(/^(nav|tab)-/, '')
  if (navMap[`nav-${short}`]) { navMap[`nav-${short}`]!(); return true }
  void page
  return false
}
