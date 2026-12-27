/**
 * 示例视觉骨架：深绿黑渐变 + 斜向光束 + 水平荧光绿光带 + 顶栏 4 标识/10 图标 +
 * 底部标签条 + 右下角同位置 CTA + 几何角色剪影 / 金边三角勋章 / 圆形徽章 SVG。
 */
export function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}

export interface TopBarOptions {
  back?: boolean
  activeIcon?: number
  onIcon?: string // data-act 前缀，默认 'nav'
}

/** 10 个小图标：大厅 / 地图 / 个人主页 / 勋章 / 名片 / CAT / 段位 / 快捷配装 / 设置 / 键位 */
const TOP_ICONS: { id: string; label: string; svg: string }[] = [
  { id: 'lobby', label: '大厅', svg: '<path d="M3 11 12 4l9 7v9H3z"/><path d="M9 20v-6h6v6"/>' },
  { id: 'maps', label: '地图选择', svg: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>' },
  { id: 'profile', label: '个人主页', svg: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>' },
  { id: 'medals', label: '勋章', svg: '<path d="M12 3 21 19H3z"/><path d="M12 9l3 6H9z"/>' },
  { id: 'cards', label: '名片', svg: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="9" r="2.4"/><path d="M8 17h8"/>' },
  { id: 'cat', label: 'CAT 干员', svg: '<path d="M12 2 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6z"/><path d="M9 12l2 2 4-4"/>' },
  { id: 'rank', label: '段位', svg: '<path d="M12 3 3 9l3 11h12l3-11z"/><path d="M12 3v17M3 9l9 4 9-4"/>' },
  { id: 'quickkit', label: '快捷配装', svg: '<path d="M4 7h16M4 12h16M4 17h16"/><path d="M8 5v4M16 10v4M10 15v4"/>' },
  { id: 'settings', label: '设置', svg: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>' },
  { id: 'keybinds', label: '键位分享码', svg: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h4M6 14h2M14 10h4M16 14h2"/>' },
]

export function topBarHtml(opts: TopBarOptions = {}): string {
  const active = opts.activeIcon ?? 8
  const prefix = opts.onIcon ?? 'nav'
  const icons = TOP_ICONS.map((ic, i) => `
    <button type="button" class="rf-top-ic${i === active ? ' active' : ''}" data-act="${prefix}-${ic.id}" data-testid="top-${ic.id}" title="${esc(ic.label)}" aria-label="${esc(ic.label)}">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ic.svg}</svg>
    </button>`).join('')
  return `<header class="rf-top">
    <div class="rf-top-left">
      <button type="button" class="rf-brand-box${opts.back ? ' back' : ''}" data-act="${prefix}-lobby" title="大厅" aria-label="返回大厅">
        ${opts.back ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 4 7 12l8 8"/></svg>' : ''}
      </button>
      <span class="rf-bar-pill"></span><span class="rf-bar-pill"></span><span class="rf-bar-pill"></span>
    </div>
    <div class="rf-top-right">${icons}</div>
  </header>`
}

export function bgLayerHtml(extraClass = ''): string {
  return `<div class="rf-bg ${extraClass}" aria-hidden="true">
    <div class="rf-beam-a"></div><div class="rf-beam-b"></div><div class="rf-sheen"></div>
    <div class="rf-grain"></div>
    <div class="rf-line-top"></div><div class="rf-line-bottom"></div>
  </div>`
}

export interface BottomTab {
  id: string
  label: string
  icon?: string
}

export function bottomTabsHtml(tabs: BottomTab[], activeIndex: number, tailText = '雾港市 · 临渊封锁带', onAct = 'nav'): string {
  return `<footer class="rf-bottom">
    <div class="rf-tabs">
      ${tabs.map((t, i) => `<button type="button" class="rf-tab${i === activeIndex ? ' active' : ''}" data-act="${onAct}-${t.id}" data-testid="tab-${t.id}">${esc(t.label)}</button>`).join('')}
    </div>
    <div class="rf-tab-note">${esc(tailText)}</div>
  </footer>`
}

export function ctaHtml(label: string, testId?: string, act = 'launch'): string {
  return `<button type="button" class="rf-cta" data-act="${act}" ${testId ? `data-testid="${testId}"` : ''} aria-label="${esc(label)}"><span>${esc(label)}</span></button>`
}

/** 几何角色剪影（大厅 / 个人主页 / 名片共用，不含滤镜） */
export function characterSilhouetteHtml(opts: { accent?: string; gun?: boolean; className?: string } = {}): string {
  const accent = opts.accent ?? '#6BE38B'
  return `<div class="rf-figure ${opts.className ?? ''}" style="--rf-accent:${accent}" aria-hidden="true">
    <svg viewBox="0 0 420 560" preserveAspectRatio="xMidYMax meet">
      <ellipse cx="210" cy="118" rx="54" ry="64" fill="#1B3026"/>
      <path d="M148 74 Q210 40 272 74 L272 94 L148 94 Z" fill="#233D30"/>
      <rect x="176" y="188" width="68" height="8" rx="2" fill="${accent}" opacity="0.75"/>
      <path d="M154 204 H266 Q290 204 292 232 L318 540 H102 L128 232 Q130 204 154 204 Z" fill="#1A2E25"/>
      <rect x="168" y="266" width="84" height="54" rx="10" fill="#223B2F"/>
      <rect x="148" y="360" width="34" height="122" rx="14" fill="#223B2F"/>
      <rect x="238" y="360" width="34" height="122" rx="14" fill="#223B2F"/>
      <rect x="152" y="486" width="46" height="8" rx="4" fill="${accent}" opacity="0.35"/>
      <rect x="222" y="486" width="46" height="8" rx="4" fill="${accent}" opacity="0.35"/>
      ${opts.gun === false ? '' : `<g transform="rotate(-14 210 350)">
        <path d="M60 336 L356 336 L356 352 L60 352 Z" fill="#15251D" stroke="#3B5D49" stroke-width="2"/>
        <rect x="130" y="350" width="48" height="34" rx="3" fill="#16271F" stroke="#3B5D49" stroke-width="2"/>
        <rect x="255" y="326" width="30" height="24" rx="2" fill="#1B2E24" stroke="#3B5D49" stroke-width="2"/>
        <rect x="100" y="330" width="34" height="28" rx="2" fill="none" stroke="#3B5D49" stroke-width="2"/>
      </g>`}
    </svg>
  </div>`
}

/** 金边三角勋章 SVG */
export function triMedalSvg(tier: 'gold' | 'silver' | 'bronze' = 'gold', filled = true, size = 34): string {
  const color = tier === 'gold' ? '#E8B84B' : tier === 'silver' ? '#A9C4B4' : '#B58454'
  const inner = filled ? `<path d="M12 7.5 18.5 19H5.5z" fill="${color}" fill-opacity="0.28"/>` : ''
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3 21.5 20H2.5z" ${filled ? '' : 'stroke-opacity="0.45"'}/>${inner}
    ${filled && tier === 'gold' ? '<path d="M12 10.5 13.2 13.1 16 13.4 13.9 15.3 14.5 18 12 16.6 9.5 18 10.1 15.3 8 13.4 10.8 13.1z" fill="#E8B84B" fill-opacity="0.75" stroke="none"/>' : ''}
  </svg>`
}

/** 个人主页金边圆形徽章 SVG */
export function roundCrestSvg(rankCode = 'I', size = 86): string {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" fill="none" aria-hidden="true">
    <circle cx="50" cy="50" r="44" stroke="#E8B84B" stroke-width="2.2"/>
    <circle cx="50" cy="50" r="37" stroke="#E8B84B" stroke-width="0.8" stroke-opacity="0.55"/>
    <path d="M50 18 78 68H22z" stroke="#E8B84B" stroke-width="2" fill="#E8B84B" fill-opacity="0.14"/>
    <path d="M50 33 64 58H36z" fill="#E8B84B" fill-opacity="0.3" stroke="#E8B84B" stroke-width="1"/>
    <path d="M50 4 53 13 62 13 55 19 58 28 50 23 42 28 45 19 38 13 47 13z" fill="#E8B84B"/>
    <path d="M12 62 Q6 76 20 86 M88 62 Q94 76 80 86" stroke="#E8B84B" stroke-width="2" stroke-linecap="round"/>
    <circle cx="50" cy="50" r="31" stroke="#E8B84B" stroke-width="0.6" stroke-dasharray="3 5" opacity="0.6"/>
    <text x="50" y="93" text-anchor="middle" fill="#E8B84B" font-size="9" font-family="monospace" letter-spacing="2">${esc(rankCode)}</text>
  </svg>`
}

/** 地图卡几何缩略图（按地图 id 生成不同港口剪影） */
export function mapThumbSvg(mapId: string): string {
  if (mapId === 'old_port') {
    return `<svg viewBox="0 0 220 84" preserveAspectRatio="none" aria-hidden="true">
      <rect width="220" height="84" fill="#12231B"/>
      <rect x="0" y="52" width="220" height="32" fill="#1A3B45"/>
      <rect x="18" y="24" width="14" height="28" fill="#2C4A3A"/><rect x="44" y="12" width="18" height="40" fill="#2C4A3A"/>
      <rect x="74" y="30" width="12" height="22" fill="#2C4A3A"/><rect x="96" y="18" width="22" height="34" fill="#2C4A3A"/>
      <path d="M126 48 L126 8 L172 8 L172 48" stroke="#4D7A5D" stroke-width="3" fill="none"/>
      <rect x="22" y="34" width="16" height="9" fill="#3D5A69"/><rect x="40" y="34" width="16" height="9" fill="#5D4240"/>
      <rect x="58" y="34" width="16" height="9" fill="#3D5A69"/><rect x="22" y="44" width="16" height="9" fill="#5D4240"/>
      <path d="M0 64 H220" stroke="#6BE38B" stroke-opacity="0.45" stroke-width="1"/>
    </svg>`
  }
  return `<svg viewBox="0 0 220 84" preserveAspectRatio="none" aria-hidden="true">
    <rect width="220" height="84" fill="#12231B"/>
    <path d="M0 62 60 24 100 54 150 20 220 62V84H0z" fill="#1D3328"/>
    <path d="M60 24 78 38 42 38z M150 20 168 37 132 37z" fill="#294738"/>
    <rect x="0" y="66" width="220" height="18" fill="#162921"/>
  </svg>`
}
