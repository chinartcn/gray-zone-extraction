/** 统一线性 SVG 图标：触控按键、设置分类与操作按钮，替代纯文字标签 */
export type IconName =
  | 'fire' | 'ads' | 'jump' | 'crouch' | 'sprint' | 'reload'
  | 'interact' | 'swap' | 'inventory' | 'map' | 'med' | 'more'
  | 'settings' | 'close' | 'check' | 'copy' | 'paste' | 'reset'
  | 'fireFollow' | 'controls' | 'touch' | 'hud' | 'video' | 'audio' | 'save'
  | 'key' | 'share' | 'sensitivity' | 'volume' | 'display' | 'health'
  | 'forward' | 'back' | 'left' | 'right' | 'wheel'

const PATHS: Record<IconName, string> = {
  fire: '<path d="M12 3c1.8 3.2 4.6 5.1 4.6 9.2A4.6 4.6 0 0 1 12 17a4.6 4.6 0 0 1-4.6-4.8C7.4 9.6 8.8 8 9.8 6.9c.2 1.8 1 2.5 1.7 2.8C11.1 7.2 11.4 5 12 3Z"/><path d="M12 21c2.8 0 5-2.1 5-4.8"/>',
  ads: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  jump: '<path d="M12 19V5M6 11l6-6 6 6"/><path d="M5 21h14"/>',
  crouch: '<circle cx="12" cy="5.5" r="2"/><path d="M12 8.5v5l-3.5 3.5V20M12 13.5l3.5 3.5V20M7 13.5l5-1.5 5 1.5"/>',
  sprint: '<path d="M3 12h11M10 7l5 5-5 5"/><path d="M16 7h5M16 12h5M16 17h5"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 6.2"/><path d="M20 4v7h-7"/>',
  interact: '<path d="M4 10.5 12 6l8 4.5v8L12 19l-8-3.5v-8Z"/><path d="M4 10.5 12 15l8-4.5M12 15v4"/>',
  swap: '<path d="M4 8h14M15 4l4 4-4 4"/><path d="M20 16H6M9 12l-4 4 4 4"/>',
  inventory: '<path d="M7 8V6a5 5 0 0 1 10 0v2"/><rect x="4" y="8" width="16" height="13" rx="2"/><path d="M9 12h6M9 16h6"/>',
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v14l-6 2.5L9 18l-6 2.5v-14Z"/><path d="M9 4v14M15 6.5v14"/>',
  med: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z"/>',
  more: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.5 4.5l1.7 1.7M17.8 17.8l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.5 19.5l1.7-1.7M17.8 6.2l1.7-1.7"/><circle cx="12" cy="12" r="7.2"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  check: '<path d="M4 12.5 9.5 18 20 6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  paste: '<path d="M9 4h6v3H9z"/><rect x="5" y="7" width="14" height="13" rx="2"/><path d="M9 12h6M9 16h4"/>',
  reset: '<path d="M4 11a8 8 0 1 1 2.3 6.2"/><path d="M4 4v7h7"/>',
  fireFollow: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><path d="M8 20c-1.4-1.6-2-3-2-4.4a3 3 0 0 1 6 0c0 1.4-.6 2.8-2 4.4"/><path d="M13 16h6"/>',
  controls: '<rect x="2.5" y="7" width="19" height="11" rx="4"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16.5" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="18.5" cy="14" r="1" fill="currentColor" stroke="none"/>',
  touch: '<path d="M9 12V6a1.7 1.7 0 0 1 3.4 0v5"/><path d="M12.4 11V4.7a1.7 1.7 0 0 1 3.4 0V11"/><path d="M15.8 11V6.7a1.7 1.7 0 0 1 3.4 0v7.1c0 4-2.6 7.2-6.4 7.2h-1c-2.5 0-4.1-1.2-5.3-3.3L4.7 14a1.7 1.7 0 0 1 2.8-1.9L9 14"/>',
  hud: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/><circle cx="16" cy="14" r="2"/>',
  video: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  audio: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  save: '<path d="M5 3h11l3 3v15H5V3Z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12 20 3M17 6l2.5 2.5M15 8l2.5 2.5"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.3 10.8 7.4-4.3M8.3 13.2l7.4 4.3"/>',
  sensitivity: '<path d="M4 8h16M4 16h16"/><circle cx="9" cy="8" r="2.2"/><circle cx="15" cy="16" r="2.2"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
  display: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  health: '<path d="M12 20s-7-4.4-7-9.5A3.9 3.9 0 0 1 12 7.6 3.9 3.9 0 0 1 19 10.5C19 15.6 12 20 12 20Z"/><path d="M9 12h2l1-2 1.4 4 1.1-2H17"/>',
  forward: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  back: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  wheel: '<circle cx="12" cy="12" r="8"/><path d="M12 4v8M12 12l5.6 5.6"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
}

export function iconSvg(name: IconName, size = 24, cls = ''): string {
  return `<svg class="gz-icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`
}
