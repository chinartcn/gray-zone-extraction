/**
 * 参数化 Sculta 模型生成器（仅在构建期运行）：
 * 基于可复用部件库 sculta-parts.mjs 组合生成 34 个容器模型 + 13 个物品模型的 .sculta 文本源。
 * 直接运行：`node scripts/gen-sculta.mjs`（由 `pnpm assets` 自动先行调用）。
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { bx, bc, cz, cy, cx, tube, m, part, renderSculta, handleV, handleH, hinges, keypad, vents, casters, crossMark, crossTop, hazardBand } from './sculta-parts.mjs'

// ── 共享材质调色板 ──────────────────────────────────────────────────────────
const C = {
  chrome: m('chrome', [0.78, 0.8, 0.82], 0.88, 0.22),
  brass: m('brass', [0.78, 0.6, 0.25], 0.8, 0.28),
  steel: m('steel', [0.46, 0.49, 0.52], 0.65, 0.36),
  darkSteel: m('darksteel', [0.23, 0.25, 0.28], 0.55, 0.44),
  rubber: m('rubber', [0.1, 0.1, 0.11], 0.02, 0.86),
  blackTrim: m('blacktrim', [0.13, 0.14, 0.16], 0.12, 0.6),
  wood: m('wood', [0.56, 0.4, 0.23], 0.0, 0.84),
  woodDark: m('wooddark', [0.38, 0.27, 0.15], 0.0, 0.86),
  white: m('whiteclean', [0.88, 0.89, 0.86], 0.06, 0.58),
  paper: m('paper', [0.92, 0.9, 0.82], 0.0, 0.88),
  medRed: m('medred', [0.82, 0.15, 0.14], 0.12, 0.55),
  screen: m('screenglow', [0.24, 0.84, 0.74], 0.15, 0.24),
  ledGreen: m('ledgreen', [0.28, 0.92, 0.42], 0.1, 0.3),
  ledAmber: m('ledamber', [0.96, 0.64, 0.16], 0.1, 0.3),
  yellow: m('hazardyellow', [0.88, 0.68, 0.16], 0.2, 0.5),
  gold: m('gold', [0.92, 0.73, 0.26], 0.88, 0.24),
}

/** 保险柜通用骨架（可配颜色、转盘、密码盘与饰条） */
function safeParts(w, d, h, bodyMat, doorMat, opts = {}) {
  const yf = d / 2
  const parts = [
    part('body', bc(0, 0, 0, w, d, h), bodyMat, { r: 0.012, segs: 1 }),
    part('doorplate', bc(0, yf + 0.012, 0.05, w - 0.09, 0.026, h - 0.1), doorMat),
    part('hinges', hinges(-w / 2 + 0.035, yf + 0.012, [0.18, h * 0.5, h - 0.18], 0.016, 0.07), C.darkSteel),
  ]
  const dialX = opts.dialX ?? -w * 0.18
  const dialZ = opts.dialZ ?? h * 0.58
  parts.push(part('dial', [cy(dialX, yf + 0.045, dialZ, w * 0.09, 0.045), bc(dialX, yf + 0.075, dialZ - 0.008, 0.022, 0.025, w * 0.28), bc(dialX, yf + 0.075, dialZ - w * 0.09, 0.16, 0.022, 0.018)], C.chrome))
  if (opts.keypad !== false) {
    parts.push(part('keypad', keypad(w * 0.22, yf + 0.026, h * 0.52), C.blackTrim))
  }
  parts.push(part('handlebar', [...handleH(w * 0.24, yf + 0.026, h * 0.34, w * 0.2)], C.chrome))
  if (opts.bandMat) {
    parts.push(part('trimBands', [bc(0, 0, h - 0.045, w + 0.006, d + 0.006, 0.045), bc(0, 0, 0.02, w + 0.006, d + 0.006, 0.045)], opts.bandMat))
  }
  return parts
}

function cabinetDrawers(w, d, h, bodyMat, drawerMat, count, pullTop = 0) {
  const parts = [
    part('carcass', bc(0, 0, 0.03, w, d, h - 0.03), bodyMat, { r: 0.008 }),
    part('plinth', bc(0, 0, 0, w - 0.05, d - 0.04, 0.03), C.blackTrim),
  ]
  const innerH = h - 0.07
  const step = innerH / count
  const faces = []
  const pulls = []
  const labels = []
  for (let i = 0; i < count; i++) {
    const z0 = 0.04 + i * step
    const ext = pullTop > 0 && i === count - 1 ? pullTop : 0
    faces.push(bc(0, d / 2 - 0.01 + ext / 2, z0 + 0.008, w - 0.04, 0.024 + ext, step - 0.016))
    pulls.push(...handleH(0, d / 2 + ext, z0 + step * 0.44, w * 0.34))
    labels.push(bc(0, d / 2 + 0.006 + ext, z0 + step * 0.72, w * 0.3, 0.008, 0.026))
  }
  parts.push(part('drawerfaces', faces, drawerMat))
  parts.push(part('pulls', pulls, C.chrome))
  parts.push(part('labelplates', labels, C.brass))
  return parts
}

/** 各容器生成器：返回 { label, parts } */
const CONTAINERS = [
  {
    modelKey: 'loot/safe_large', source: 'safe_large', label: '大保险', maxHulls: 5,
    build: () => safeParts(0.96, 0.72, 1.15, m('steelbody', [0.22, 0.24, 0.28], 0.62, 0.4), m('doorplate', [0.34, 0.36, 0.4], 0.68, 0.34), { bandMat: C.brass }),
  },
  {
    modelKey: 'loot/safe_small', source: 'safe_small', label: '小保险', maxHulls: 4,
    build: () => safeParts(0.52, 0.42, 0.44, m('steelbody', [0.36, 0.18, 0.2], 0.45, 0.46), m('doorplate', [0.48, 0.24, 0.25], 0.5, 0.4), { keypad: false, bandMat: C.darkSteel }),
  },
  {
    modelKey: 'loot/quarantine_safe', source: 'quarantine_safe', label: '隔离保险箱', maxHulls: 6,
    build: () => {
      const p = safeParts(1.08, 0.82, 1.3, m('ashbody', [0.6, 0.76, 0.75], 0.35, 0.42), m('doorplate', [0.3, 0.44, 0.46], 0.45, 0.38), { bandMat: C.yellow })
      const hz = hazardBand(0, 0.438, 0.08, 0.9, 0.07, 12)
      p.push(part('biohazardstripe', hz.yellow, C.yellow))
      p.push(part('darkstripe', hz.dark, C.blackTrim))
      p.push(part('statuslight', bc(-0.24, 0.438, 1.04, 0.12, 0.03, 0.05), C.ledGreen))
      return p
    },
  },
  {
    modelKey: 'loot/drawer_cabinet', source: 'drawer_cabinet', label: '抽屉柜', maxHulls: 4,
    build: () => cabinetDrawers(0.6, 0.46, 1.05, m('cabinetbody', [0.52, 0.55, 0.5], 0.25, 0.58), m('drawerfront', [0.62, 0.64, 0.58], 0.25, 0.52), 4, 0.1),
  },
  {
    modelKey: 'loot/suitcase', source: 'suitcase', label: '手提箱', maxHulls: 4,
    build: () => {
      const w = 0.62, d = 0.2, h = 0.44
      return [
        part('casebody', bc(0, 0, 0, w, d, h), m('suitcaseleather', [0.42, 0.27, 0.16], 0.05, 0.72), { r: 0.018, segs: 2 }),
        part('lidseam', bc(0, 0, h * 0.52, w + 0.008, d + 0.008, 0.018), C.blackTrim),
        part('cornertrims', [
          bc(-w / 2 + 0.02, 0, 0, 0.04, d + 0.008, h), bc(w / 2 - 0.02, 0, 0, 0.04, d + 0.008, h),
        ], m('cornertrim', [0.56, 0.5, 0.4], 0.45, 0.45)),
        part('topHandle', [
          bx(-0.1, -0.012, h, 0.022, 0.024, 0.06), bx(0.078, -0.012, h, 0.022, 0.024, 0.06), bx(-0.1, -0.012, h + 0.046, 0.2, 0.024, 0.022),
        ], C.rubber),
        part('latches', [bc(-0.17, d / 2 + 0.008, h * 0.52 - 0.025, 0.06, 0.02, 0.055), bc(0.17, d / 2 + 0.008, h * 0.52 - 0.025, 0.06, 0.02, 0.055)], C.chrome),
      ]
    },
  },
  {
    modelKey: 'loot/lab_coat', source: 'lab_coat', label: '实验服', maxHulls: 4,
    build: () => {
      const coat = m('coatfabric', [0.9, 0.91, 0.88], 0.02, 0.86)
      return [
        part('stand', [cz(0, -0.05, 0, 0.22, 0.028, 18), cz(0, -0.05, 0.028, 0.016, 1.64, 10), cx(0, -0.05, 1.64, 0.012, 0.5, 8)], C.chrome),
        part('coatBody', bc(0, -0.01, 0.52, 0.46, 0.11, 0.94), coat, { r: 0.022, segs: 2 }),
        part('sleeves', [bx(-0.31, -0.055, 0.62, 0.12, 0.1, 0.8), bx(0.19, -0.055, 0.62, 0.12, 0.1, 0.8)], coat, { r: 0.02, segs: 2 }),
        part('lapels', [bx(-0.08, 0.048, 1.24, 0.075, 0.016, 0.2), bx(0.005, 0.048, 1.24, 0.075, 0.016, 0.2)], m('collarfabric', [0.82, 0.85, 0.84], 0.02, 0.85)),
        part('pockets', [bc(-0.13, 0.055, 0.7, 0.11, 0.014, 0.12), bc(0.13, 0.055, 0.7, 0.11, 0.014, 0.12)], m('pocketseam', [0.78, 0.81, 0.79], 0.02, 0.86)),
        part('buttons', [0.96, 1.06, 1.16].map((z) => cy(0.01, 0.06, z, 0.01, 0.012, 8)), C.white),
        part('badge', bc(-0.14, 0.055, 1.16, 0.08, 0.01, 0.05), m('badgeblue', [0.2, 0.46, 0.68], 0.2, 0.5)),
      ]
    },
  },
  {
    modelKey: 'loot/hiking_pack', source: 'hiking_pack', label: '登山包', maxHulls: 5,
    build: () => {
      const canvas = m('packcanvas', [0.52, 0.45, 0.25], 0.02, 0.86)
      const strap = m('webbing', [0.17, 0.18, 0.13], 0.05, 0.82)
      return [
        part('packbody', bc(0, 0, 0.04, 0.52, 0.34, 0.64), canvas, { r: 0.05, segs: 2 }),
        part('toplid', bc(0, 0.01, 0.64, 0.55, 0.37, 0.14), m('lidcanvas', [0.38, 0.41, 0.23], 0.02, 0.85), { r: 0.04, segs: 2 }),
        part('sidepockets', [bx(-0.31, -0.11, 0.12, 0.07, 0.22, 0.32), bx(0.24, -0.11, 0.12, 0.07, 0.22, 0.32)], canvas),
        part('straps', [-0.16, 0, 0.16].map((x) => bc(x, 0.178, 0.05, 0.036, 0.016, 0.72)), strap),
        part('buckles', [-0.16, 0, 0.16].map((x) => bc(x, 0.188, 0.42, 0.048, 0.018, 0.055)), C.blackTrim),
        part('matroll', cx(0, -0.02, 0.86, 0.105, 0.58, 14), m('matteal', [0.2, 0.46, 0.44], 0.05, 0.8)),
        part('shoulderstraps', [bx(-0.19, -0.205, 0.08, 0.07, 0.04, 0.6), bx(0.12, -0.205, 0.08, 0.07, 0.04, 0.6)], strap),
      ]
    },
  },
  {
    modelKey: 'loot/med_kit', source: 'med_kit', label: '医疗包', maxHulls: 4,
    build: () => {
      const red = m('medbagred', [0.8, 0.16, 0.16], 0.06, 0.72)
      return [
        part('bagbody', bc(0, 0, 0, 0.5, 0.3, 0.32), red, { r: 0.04, segs: 2 }),
        part('piping', bc(0, 0, 0.145, 0.505, 0.306, 0.028), C.white),
        part('crossfront', crossMark(0, 0.154, 0.19, 0.15), C.white),
        part('crosstop', crossTop(0, 0, 0.324, 0.15), C.white),
        part('handle', [bx(-0.08, -0.014, 0.32, 0.022, 0.028, 0.06), bx(0.058, -0.014, 0.32, 0.022, 0.028, 0.06), bx(-0.08, -0.014, 0.366, 0.16, 0.028, 0.024)], C.rubber),
      ]
    },
  },
  {
    modelKey: 'loot/pc_case', source: 'pc_case', label: '电脑机箱', maxHulls: 4,
    build: () => {
      const w = 0.25, d = 0.48, h = 0.48
      return [
        part('chassis', bc(0, 0, 0.015, w, d, h - 0.015), m('pcmetal', [0.19, 0.21, 0.24], 0.5, 0.42), { r: 0.008 }),
        part('frontbezel', bc(0, d / 2 + 0.008, 0.02, w + 0.004, 0.018, h - 0.03), C.blackTrim),
        part('frontvents', vents(0, d / 2 + 0.026, 0.06, 7, 0.16, 0.042), C.darkSteel),
        part('ledstrip', bc(0, d / 2 + 0.03, h - 0.06, 0.18, 0.008, 0.012), C.screen),
        part('powerbtn', cy(0, d / 2 + 0.03, h - 0.11, 0.016, 0.01, 12), C.ledGreen),
        part('sideglass', bx(w / 2 - 0.002, -0.19, 0.04, 0.008, 0.36, h - 0.1), m('glasspanel', [0.28, 0.42, 0.48], 0.35, 0.22)),
        part('sidefans', [cx(w / 2 + 0.008, -0.06, 0.34, 0.065, 0.012, 16), cx(w / 2 + 0.008, 0.12, 0.34, 0.065, 0.012, 16)], C.darkSteel),
        part('gpubar', bx(w / 2 + 0.004, -0.14, 0.16, 0.012, 0.28, 0.05), m('gpuaccent', [0.76, 0.24, 0.18], 0.4, 0.4)),
        part('feet', casters(w, d), C.rubber),
      ]
    },
  },
  {
    modelKey: 'loot/cash_register', source: 'cash_register', label: '收银台', maxHulls: 4,
    build: () => {
      return [
        part('cashdrawer', bc(0, 0, 0, 0.46, 0.4, 0.13), m('drawermetal', [0.34, 0.36, 0.38], 0.5, 0.45), { r: 0.008 }),
        part('slot', bc(0, 0.202, 0.04, 0.4, 0.008, 0.022), C.blackTrim),
        part('neck', bc(0, -0.07, 0.13, 0.12, 0.1, 0.12), C.darkSteel),
        part('monitor', bc(0, -0.05, 0.23, 0.4, 0.08, 0.2), m('monitorcase', [0.2, 0.22, 0.24], 0.2, 0.5), { r: 0.01 }),
        part('screen', bc(0, -0.006, 0.26, 0.34, 0.008, 0.14), C.screen),
        part('keypad', [bc(0, 0.14, 0.13, 0.28, 0.09, 0.02), ...Array.from({ length: 9 }, (_, i) => bc(-0.1 + (i % 3) * 0.1, 0.11 + Math.floor(i / 3) * 0.026, 0.152, 0.05, 0.02, 0.008))], C.blackTrim),
        part('printerlip', bc(-0.16, -0.06, 0.13, 0.1, 0.16, 0.03), C.steel),
      ]
    },
  },
  {
    modelKey: 'loot/plank_crate', source: 'plank_crate', label: '木制板条箱', maxHulls: 6,
    build: () => {
      const w = 0.84, d = 0.84, h = 0.64
      const slats = []
      const posts = []
      for (let i = 0; i < 4; i++) {
        const z = i * 0.155
        slats.push(bc(0, d / 2 - 0.016, z, w, 0.032, 0.125), bc(0, -d / 2 + 0.016, z, w, 0.032, 0.125))
        slats.push(bx(-w / 2, -d / 2 + 0.04, z, 0.032, d - 0.08, 0.125), bx(w / 2 - 0.032, -d / 2 + 0.04, z, 0.032, d - 0.08, 0.125))
      }
      for (const px of [-w / 2 + 0.03, w / 2 - 0.03]) {
        for (const py of [-d / 2 + 0.03, d / 2 - 0.03]) posts.push(bc(px, py, 0, 0.06, 0.06, h))
      }
      for (const px of [-0.27, -0.09, 0.09, 0.27]) slats.push(bc(px, 0, h - 0.03, 0.16, d - 0.04, 0.03))
      return [
        part('planks', slats, C.wood),
        part('posts', posts, C.woodDark),
        part('nails', [-0.3, 0.3].map((x) => cy(x, d / 2 + 0.002, 0.08, 0.008, 0.006, 8)), C.darkSteel),
      ]
    },
  },
  {
    modelKey: 'loot/sea_container_loot', source: 'sea_container_loot', label: '海运集装箱', maxHulls: 5,
    build: () => {
      const paint = m('paint', [0.64, 0.3, 0.19], 0.3, 0.62)
      const ribs = []
      for (let i = 0; i < 19; i++) {
        const x = -2.7 + i * 0.3
        ribs.push(bx(x - 0.025, 1.2, 0.06, 0.05, 0.03, 2.46), bx(x - 0.025, -1.23, 0.06, 0.05, 0.03, 2.46))
      }
      return [
        part('body', bc(0, 0, 0, 6.06, 2.4, 2.58), paint, { r: 0.01 }),
        part('paintribs', ribs, paint),
        part('cornerposts', [-2.96, 2.96].flatMap((x) => [-1.18, 1.18].map((y) => bc(x, y, 0, 0.14, 0.14, 2.59))), m('cornersteel', [0.36, 0.16, 0.1], 0.45, 0.55)),
        part('enddoors', [bc(3.035, -0.58, 0.06, 0.05, 1.12, 2.44), bc(3.035, 0.58, 0.06, 0.05, 1.12, 2.44)], m('doorpaint', [0.5, 0.23, 0.15], 0.35, 0.58)),
        part('lockingrods', [-0.9, -0.38, 0.38, 0.9].map((y) => cz(3.08, y, 0.1, 0.022, 2.36, 8)), C.chrome),
        part('stencilplates', [bx(-1.6, 1.232, 1.85, 1.5, 0.012, 0.26), bx(0.6, 1.232, 1.85, 0.7, 0.012, 0.26)], m('stencilwhite', [0.88, 0.86, 0.78], 0.05, 0.7)),
      ]
    },
  },
  {
    modelKey: 'loot/customs_lockbox', source: 'customs_lockbox', label: '海关锁柜', maxHulls: 5,
    build: () => {
      const hz = hazardBand(0, 0.318, 0.1, 0.88, 0.07, 12)
      return [
        part('boxbody', bc(0, 0, 0, 0.94, 0.6, 0.64), m('customsblue', [0.2, 0.36, 0.56], 0.35, 0.48), { r: 0.012 }),
        part('lidband', bc(0, 0, 0.56, 0.96, 0.62, 0.08), C.steel),
        part('lidplate', bc(0, 0.02, 0.64, 0.88, 0.52, 0.04), m('lidtop', [0.56, 0.58, 0.6], 0.6, 0.38), { r: 0.006 }),
        part('yellowband', hz.yellow, C.yellow),
        part('blackband', hz.dark, C.blackTrim),
        part('handles', [...handleH(0, 0.31, 0.44, 0.2)], C.chrome),
        part('padlockhasp', bc(0, 0.32, 0.52, 0.09, 0.04, 0.14), C.brass),
        part('padlock', bc(0, 0.345, 0.48, 0.07, 0.03, 0.07), C.chrome),
        part('stencilplate', bc(-0.26, 0.31, 0.32, 0.26, 0.01, 0.12), C.white),
      ]
    },
  },
  {
    modelKey: 'loot/crane_control_box', source: 'crane_control_box', label: '吊机控制箱', maxHulls: 5,
    build: () => {
      return [
        part('post', cz(0, -0.02, 0, 0.055, 0.42, 12), C.darkSteel),
        part('cabinet', bc(0, 0, 0.42, 0.7, 0.44, 0.66), m('cabinetgray', [0.42, 0.45, 0.46], 0.4, 0.48), { r: 0.01 }),
        part('slopedpanel', bc(0, 0.16, 1.06, 0.68, 0.22, 0.06), C.darkSteel),
        part('pushbuttons', [-0.2, -0.07, 0.06].map((x) => cy(x, 0.225, 0.82, 0.028, 0.02, 12)), C.ledGreen),
        part('estop', cy(0.22, 0.228, 0.82, 0.042, 0.03, 14), C.medRed),
        part('joysticks', [-0.15, 0.15].map((x) => [cz(x, 0.2, 1.1, 0.012, 0.12, 8), cz(x, 0.2, 1.22, 0.028, 0.04, 10)]).flat(), C.rubber),
        part('louvers', vents(0, 0.224, 0.5, 5, 0.5, 0.04), C.blackTrim),
        part('warningplate', bc(0, 0.226, 0.94, 0.26, 0.01, 0.09), C.yellow),
      ]
    },
  },
  // ── 雾港站特色 ────────────────────────────────────────────────────────
  {
    modelKey: 'loot/luggage_locker', source: 'luggage_locker', label: '行李寄存柜', maxHulls: 4,
    build: () => {
      const doors = [], handles = []
      for (let c = 0; c < 3; c++) {
        for (let r = 0; r < 4; r++) {
          const x = -0.55 + c * 0.37, z = 0.04 + r * 0.38
          doors.push(bc(x, 0.275, z, 0.34, 0.02, 0.35))
          handles.push(bx(x + 0.11, 0.292, z + 0.14, 0.025, 0.014, 0.06))
        }
      }
      return [
        part('frame', bc(0, 0, 0, 1.2, 0.54, 1.62), m('lockerbody', [0.22, 0.38, 0.5], 0.35, 0.5)),
        part('lockerdoors', doors, m('lockerdoor', [0.28, 0.48, 0.62], 0.35, 0.46)),
        part('lockknobs', handles, C.chrome),
      ]
    },
  },
  {
    modelKey: 'loot/metro_locker', source: 'metro_locker', label: '地铁储物柜', maxHulls: 4,
    build: () => {
      const doors = [-0.22, 0.22].map((x) => bc(x, 0.245, 0.04, 0.41, 0.02, 1.74))
      const v = [-0.22, 0.22].flatMap((x) => [...vents(x, 0.266, 0.2, 4, 0.28), ...vents(x, 0.266, 1.5, 4, 0.28)])
      return [
        part('cabinet', bc(0, 0, 0, 0.88, 0.48, 1.8), m('metrocab', [0.3, 0.42, 0.36], 0.35, 0.52)),
        part('doors', doors, m('metrodoor', [0.38, 0.52, 0.44], 0.35, 0.5)),
        part('vents', v, C.blackTrim),
        part('handles', [bc(-0.06, 0.275, 0.86, 0.03, 0.03, 0.14), bc(0.06, 0.275, 0.86, 0.03, 0.03, 0.14)], C.chrome),
        part('slopedtop', bc(0, 0, 1.8, 0.9, 0.5, 0.04), C.darkSteel),
      ]
    },
  },
  {
    modelKey: 'loot/signal_cabinet', source: 'signal_cabinet', label: '信号控制柜', maxHulls: 4,
    build: () => [
      part('cabinet', bc(0, 0, 0, 0.94, 0.58, 1.5), m('signalgray', [0.46, 0.48, 0.44], 0.4, 0.5)),
      part('doorseam', bc(0, 0.292, 0.06, 0.84, 0.012, 1.36), m('signaldoor', [0.54, 0.56, 0.52], 0.4, 0.48)),
      part('louvers', vents(0, 0.3, 0.18, 9, 0.62, 0.055), C.blackTrim),
      part('signalpanel', bc(0, 0.3, 1.08, 0.66, 0.024, 0.24), C.blackTrim),
      part('signal LEDs', [-0.2, -0.06, 0.08, 0.22].map((x) => cy(x, 0.326, 1.2, 0.03, 0.016, 12)), C.ledAmber),
      part('rotaryswitch', [cy(-0.2, 0.32, 0.98, 0.04, 0.03, 12), bc(0.16, 0.315, 0.94, 0.12, 0.03, 0.16)], C.chrome),
    ].map((p) => (p.name === 'signal LEDs' ? { ...p, name: 'signalleds' } : p)),
  },
  {
    modelKey: 'loot/ticket_machine', source: 'ticket_machine', label: '售票机', maxHulls: 4,
    build: () => [
      part('kioskbody', bc(0, 0, 0, 0.62, 0.6, 1.62), m('transitblue', [0.2, 0.4, 0.64], 0.3, 0.46), { r: 0.012 }),
      part('tophood', bc(0, 0.02, 1.56, 0.66, 0.68, 0.12), m('hoodblue', [0.14, 0.28, 0.48], 0.35, 0.44), { r: 0.015 }),
      part('screenbezel', bc(0, 0.305, 1.02, 0.44, 0.03, 0.38), C.blackTrim),
      part('screen', bc(0, 0.325, 1.08, 0.36, 0.012, 0.26), C.screen),
      part('tray', [bc(0, 0.33, 0.74, 0.34, 0.08, 0.035), bc(0, 0.315, 0.58, 0.22, 0.02, 0.04)], C.steel),
      part('cardstripe', bc(0.18, 0.315, 0.94, 0.08, 0.016, 0.14), C.yellow),
    ],
  },
  // ── 潮岸核电站特色 ────────────────────────────────────────────────────
  {
    modelKey: 'loot/lead_shield_box', source: 'lead_shield_box', label: '铅屏蔽箱', maxHulls: 5,
    build: () => {
      const hz = hazardBand(0, 0.378, 0.06, 0.96, 0.08, 12)
      return [
        part('leadbox', bc(0, 0, 0, 1.04, 0.72, 0.58), m('leadmetal', [0.3, 0.31, 0.34], 0.72, 0.42), { r: 0.015 }),
        part('lidflange', bc(0, 0, 0.5, 1.08, 0.76, 0.1), m('leadflange', [0.22, 0.23, 0.26], 0.75, 0.4)),
        part('yellowband', hz.yellow, C.yellow),
        part('darkband', hz.dark, C.blackTrim),
        part('clamps', [-0.34, 0.34].map((x) => bc(x, 0.39, 0.36, 0.09, 0.05, 0.24)), C.darkSteel),
        part('sidehandles', [...handleH(0, 0.38, 0.3, 0.26)], C.chrome),
        part('radiationdisc', cy(0, 0.39, 0.28, 0.09, 0.016, 20), C.yellow),
      ]
    },
  },
  {
    modelKey: 'loot/nuclear_canister', source: 'nuclear_canister', label: '核料罐', maxHulls: 4,
    build: () => [
      part('canbody', cz(0, 0, 0, 0.34, 1.08, 24), m('cansteel', [0.58, 0.6, 0.62], 0.72, 0.32)),
      part('reinforcingrings', [0.04, 0.36, 0.68, 0.98].map((z) => cz(0, 0, z, 0.365, 0.05, 24)), C.darkSteel),
      part('yellowhazard', cz(0, 0, 0.44, 0.352, 0.18, 24), C.yellow),
      part('lidflange', cz(0, 0, 1.06, 0.38, 0.08, 24), C.steel),
      part('valvewheel', [cz(0, 0, 1.14, 0.03, 0.1, 10), cz(0, 0, 1.22, 0.13, 0.025, 20)], C.medRed),
      part('sidehandles', [-0.36, 0.36].map((x) => tube([[x, -0.08, 0.8], [x + (x < 0 ? -0.06 : 0.06), -0.08, 0.84], [x + (x < 0 ? -0.06 : 0.06), 0.08, 0.84], [x, 0.08, 0.8]], 0.014)), C.chrome),
    ],
  },
  {
    modelKey: 'loot/reactor_service_box', source: 'reactor_service_box', label: '反应堆检修箱', maxHulls: 5,
    build: () => [
      part('chest', bc(0, 0, 0, 0.92, 0.56, 0.62), m('reactoryellow', [0.86, 0.64, 0.14], 0.3, 0.48), { r: 0.012 }),
      part('lidrim', bc(0, 0, 0.6, 0.94, 0.58, 0.07), C.darkSteel),
      part('toprail', [cx(0, -0.16, 0.74, 0.025, 0.8, 10), cx(0, 0.16, 0.74, 0.025, 0.8, 10)], C.steel),
      part('gauges', [cy(-0.24, 0.29, 0.38, 0.065, 0.03, 18), cy(0.24, 0.29, 0.38, 0.065, 0.03, 18)], C.chrome),
      part('gaugefaces', [cy(-0.24, 0.307, 0.38, 0.05, 0.008, 16), cy(0.24, 0.307, 0.38, 0.05, 0.008, 16)], C.white),
      part('latches', [-0.3, 0.3].map((x) => bc(x, 0.3, 0.52, 0.07, 0.03, 0.12)), C.chrome),
      part('handle', handleH(0, 0.3, 0.3, 0.22), C.rubber),
    ],
  },
  {
    modelKey: 'loot/power_dist_cabinet', source: 'power_dist_cabinet', label: '配电柜', maxHulls: 4,
    build: () => [
      part('cabinet', bc(0, 0, 0, 0.88, 0.48, 1.72), m('distgray', [0.66, 0.68, 0.66], 0.4, 0.48), { r: 0.008 }),
      part('doorsplit', bc(0, 0.242, 0.05, 0.012, 0.01, 1.6), C.blackTrim),
      part('meterdials', [-0.2, 0.2].map((x) => cy(x, 0.255, 1.38, 0.085, 0.03, 20)), C.blackTrim),
      part('meterfaces', [-0.2, 0.2].map((x) => cy(x, 0.272, 1.38, 0.068, 0.01, 18)), C.white),
      part('breakergrid', [-0.22, 0, 0.22].flatMap((x) => [0.78, 0.92, 1.06].map((z) => bc(x, 0.258, z, 0.09, 0.03, 0.08))), C.blackTrim),
      part('pilotlights', [-0.24, -0.12, 0, 0.12, 0.24].map((x) => cy(x, 0.255, 1.18, 0.02, 0.02, 10)), C.ledGreen),
      part('warningtag', bc(0, 0.25, 0.42, 0.2, 0.012, 0.18), C.yellow),
    ],
  },
  // ── 灰岸生物特色 ──────────────────────────────────────────────────────
  {
    modelKey: 'loot/cryo_sample_cabinet', source: 'cryo_sample_cabinet', label: '低温样本柜', maxHulls: 4,
    build: () => [
      part('fridgebody', bc(0, 0, 0, 0.72, 0.66, 1.7), m('fridgebodymat', [0.78, 0.82, 0.86], 0.55, 0.32), { r: 0.012 }),
      part('upperdoor', bc(0, 0.335, 0.86, 0.68, 0.03, 0.8), m('doorsteel', [0.86, 0.89, 0.92], 0.62, 0.28), { r: 0.008 }),
      part('lowerdoor', bc(0, 0.335, 0.04, 0.68, 0.03, 0.78), m('frostbluepanel', [0.48, 0.68, 0.82], 0.35, 0.38), { r: 0.008 }),
      part('longhandle', handleV(-0.24, 0.352, 1.26, 0.36), C.chrome),
      part('tempdisplay', bc(0.1, 0.352, 1.46, 0.22, 0.016, 0.1), C.screen),
      part('ledbar', bc(-0.32, 0.352, 0.92, 0.016, 0.012, 0.66), C.ledGreen),
      part('ventbase', vents(0, 0.336, 0.01, 2, 0.6, 0.03), C.blackTrim),
    ],
  },
  {
    modelKey: 'loot/cooler_box', source: 'cooler_box', label: '冷藏箱', maxHulls: 4,
    build: () => [
      part('coolerbody', bc(0, 0, 0, 0.84, 0.5, 0.4), m('coolerblue', [0.2, 0.46, 0.74], 0.08, 0.5), { r: 0.025, segs: 2 }),
      part('lidwhite', bc(0, 0, 0.38, 0.86, 0.52, 0.1), C.white, { r: 0.02, segs: 2 }),
      part('latchfront', bc(0, 0.265, 0.32, 0.1, 0.03, 0.12), C.blackTrim),
      part('sidehandles', [bx(-0.45, -0.1, 0.24, 0.03, 0.2, 0.05), bx(0.42, -0.1, 0.24, 0.03, 0.2, 0.05)], C.white),
      part('medlabel', bc(0, 0.252, 0.14, 0.2, 0.01, 0.1), C.white),
    ],
  },
  {
    modelKey: 'loot/server_rack', source: 'server_rack', label: '服务器机柜', maxHulls: 4,
    build: () => {
      const units = [], leds = []
      for (let i = 0; i < 11; i++) {
        const z = 0.1 + i * 0.155
        units.push(bc(0, 0.432, z, 0.58, 0.016, 0.13))
        for (let k = 0; k < 5; k++) leds.push(bc(-0.22 + k * 0.045, 0.443, z + 0.05, 0.016, 0.008, 0.014))
      }
      return [
        part('rackframe', bc(0, 0, 0, 0.66, 0.84, 1.92), m('rackblack', [0.14, 0.15, 0.18], 0.55, 0.42), { r: 0.008 }),
        part('serverunits', units, m('unitmetal', [0.3, 0.33, 0.38], 0.65, 0.36)),
        part('statusleds', leds, C.ledGreen),
        part('cablevents', vents(0, 0.444, 1.82, 1, 0.5), C.blackTrim),
        part('topantenna', [cz(0.24, -0.3, 1.92, 0.008, 0.24, 8), bc(0, 0, 1.91, 0.56, 0.7, 0.02)], C.darkSteel),
      ]
    },
  },
  // ── 北岸区特色 ────────────────────────────────────────────────────────
  {
    modelKey: 'loot/heavy_tool_cabinet', source: 'heavy_tool_cabinet', label: '重型工具柜', maxHulls: 5,
    build: () => [
      ...cabinetDrawers(0.96, 0.5, 0.92, m('redcabinet', [0.74, 0.16, 0.14], 0.35, 0.45), m('reddrawer', [0.82, 0.2, 0.17], 0.35, 0.42), 5, 0),
      part('casters', casters(0.96, 0.5).map((e) => e), C.rubber),
      part('topmat', bc(0, 0, 0.92, 0.94, 0.48, 0.035), C.rubber),
      part('sidepushhandle', handleV(0.5, -0.12, 0.82, 0.2).concat([bc(0.51, 0, 0.8, 0.04, 0.36, 0.04)]), C.chrome),
    ],
  },
  {
    modelKey: 'loot/machine_tool_box', source: 'machine_tool_box', label: '机床箱', maxHulls: 4,
    build: () => [
      part('machinechest', bc(0, 0, 0, 1.2, 0.6, 0.64), m('machinegreen', [0.22, 0.36, 0.26], 0.4, 0.5), { r: 0.012 }),
      part('cornerirons', [-0.57, 0.57].map((x) => bc(x, 0, 0, 0.06, 0.62, 0.65)), C.darkSteel),
      part('lidribs', [-0.4, -0.2, 0, 0.2, 0.4].map((x) => bc(x, 0, 0.64, 0.05, 0.56, 0.03)), m('lidgreen', [0.18, 0.3, 0.21], 0.4, 0.5)),
      part('latches', [-0.36, 0.36].map((x) => bc(x, 0.31, 0.46, 0.07, 0.03, 0.12)), C.chrome),
      part('handles', handleH(0, 0.31, 0.36, 0.24), C.chrome),
      part('plaque', bc(0, 0.305, 0.2, 0.28, 0.01, 0.1), C.brass),
    ],
  },
  {
    modelKey: 'loot/frozen_hiking_pack', source: 'frozen_hiking_pack', label: '冻僵登山包', maxHulls: 5,
    build: () => {
      const frost = m('frozenfabric', [0.58, 0.72, 0.82], 0.12, 0.55)
      return [
        part('packbody', bc(0, 0, 0.03, 0.54, 0.36, 0.64), frost, { r: 0.05, segs: 2 }),
        part('toplid', bc(0, 0.01, 0.64, 0.56, 0.38, 0.12), m('icelid', [0.44, 0.6, 0.74], 0.15, 0.5), { r: 0.04, segs: 2 }),
        part('snowcap', bc(0, 0.01, 0.75, 0.52, 0.34, 0.09), C.white, { r: 0.03, segs: 2 }),
        part('icicles', [-0.2, -0.08, 0.06, 0.19].map((x) => cz(x, 0.18, 0.02, 0.018, 0.12, 8)), m('iceglass', [0.7, 0.88, 0.98], 0.1, 0.2)),
        part('straps', [-0.14, 0.14].map((x) => bc(x, 0.185, 0.08, 0.034, 0.014, 0.66)), m('froststrap', [0.32, 0.42, 0.5], 0.1, 0.7)),
      ]
    },
  },
  {
    modelKey: 'loot/victim_belongings', source: 'victim_belongings', label: '遇难者遗物', maxHulls: 5,
    build: () => [
      part('fallenpack', bx(-0.42, -0.2, 0.02, 0.56, 0.38, 0.3), m('oldcanvas', [0.46, 0.42, 0.3], 0.05, 0.85), { r: 0.05, segs: 2 }),
      part('helmet', cz(0.28, 0.12, 0.06, 0.17, 0.2, 18), m('helmetsteel', [0.3, 0.34, 0.26], 0.3, 0.6)),
      part('helmetrim', cz(0.28, 0.12, 0.04, 0.2, 0.035, 18), m('helmetrimmat', [0.24, 0.27, 0.2], 0.3, 0.6)),
      part('boots', [bc(-0.1, 0.22, 0, 0.13, 0.3, 0.13), bc(0.08, 0.24, 0, 0.13, 0.3, 0.13)], m('bootleather', [0.24, 0.18, 0.13], 0.05, 0.75)),
      part('snowdrift', bc(0, 0, 0, 0.95, 0.74, 0.05), m('snow', [0.88, 0.92, 0.96], 0.02, 0.7), { r: 0.02 }),
    ],
  },
  // ── 对峙港特色 ────────────────────────────────────────────────────────
  {
    modelKey: 'loot/mona_armory_crate', source: 'mona_armory_crate', label: '连队军械箱', maxHulls: 5,
    build: () => [
      part('milcrate', bc(0, 0, 0, 1.3, 0.66, 0.52), m('armyolive', [0.34, 0.38, 0.22], 0.2, 0.62), { r: 0.012 }),
      part('steelbands', [-0.52, -0.18, 0.18, 0.52].map((x) => bc(x, 0, 0, 0.05, 0.68, 0.53)), m('olivesteel', [0.22, 0.24, 0.18], 0.45, 0.5)),
      part('latches', [-0.32, 0.32].map((x) => bc(x, 0.34, 0.32, 0.07, 0.03, 0.1)), C.darkSteel),
      part('stencil', bc(0, 0.334, 0.18, 0.36, 0.01, 0.12), C.yellow),
      part('handles', [...handleH(-0.46, 0.33, 0.24, 0.12), ...handleH(0.46, 0.33, 0.24, 0.12)], C.darkSteel),
    ],
  },
  {
    modelKey: 'loot/ammo_locker', source: 'ammo_locker', label: '弹药铁柜', maxHulls: 4,
    build: () => [
      part('lockerbody', bc(0, 0, 0, 0.84, 0.46, 1.44), m('ammogreen', [0.24, 0.32, 0.2], 0.4, 0.5), { r: 0.008 }),
      part('doorleaves', [bc(-0.2, 0.235, 0.04, 0.38, 0.016, 1.34), bc(0.2, 0.235, 0.04, 0.38, 0.016, 1.34)], m('ammogreen2', [0.28, 0.36, 0.24], 0.4, 0.5)),
      part('lockingbar', bc(0.05, 0.26, 0.3, 0.04, 0.03, 0.86), C.chrome),
      part('padlock', bc(0.05, 0.28, 0.62, 0.08, 0.04, 0.1), C.brass),
      part('louvers', [-0.2, 0.2].flatMap((x) => vents(x, 0.245, 0.16, 4, 0.26, 0.045)), C.blackTrim),
      part('yellowstrip', bc(0, 0.247, 1.2, 0.76, 0.01, 0.08), C.yellow),
    ],
  },
  {
    modelKey: 'loot/oil_sample_can', source: 'oil_sample_can', label: '油样罐', maxHulls: 5,
    build: () => {
      const cans = [-0.28, -0.08, 0.12].map((x) => cz(x, 0.08, 0.06, 0.095, 0.34, 16))
      const lids = [-0.28, -0.08, 0.12].map((x) => cz(x, 0.08, 0.4, 0.1, 0.03, 16))
      return [
        part('rackbase', bc(0, 0, 0, 0.92, 0.54, 0.06), m('racksteel', [0.3, 0.32, 0.34], 0.5, 0.45)),
        part('samplecans', cans, m('ambercan', [0.58, 0.36, 0.12], 0.45, 0.38)),
        part('canlids', lids, C.blackTrim),
        part('jerrycan', [bc(0.3, -0.1, 0.06, 0.2, 0.3, 0.44), bx(0.26, -0.14, 0.5, 0.08, 0.16, 0.05)], m('fuelred', [0.72, 0.2, 0.14], 0.35, 0.5)),
        part('labelstrip', bc(0, 0.274, 0.01, 0.8, 0.01, 0.035), C.yellow),
      ]
    },
  },
  {
    modelKey: 'loot/smuggler_stash', source: 'smuggler_stash', label: '走私暗格', maxHulls: 5,
    build: () => {
      // 暗格浅盘：四壁 + 底板（内部凹槽放可见金条/货砖），侧向假盖斜放
      const w = 0.9, d = 0.64, h = 0.5, t = 0.05
      const walls = [
        bc(0, d / 2 - t / 2, 0, w, t, h), bc(0, -d / 2 + t / 2, 0, w, t, h),
        bx(-w / 2, -d / 2 + t, 0, t, d - 2 * t, h), bx(w / 2 - t, -d / 2 + t, 0, t, d - 2 * t, h),
        bc(0, 0, 0, w, d, 0.05),
      ]
      const goldBars = []
      for (let i = 0; i < 6; i++) goldBars.push(bc(-0.26 + (i % 3) * 0.13, -0.12 + Math.floor(i / 3) * 0.13, 0.05 + Math.floor(i / 6) * 0.04, 0.1, 0.06, 0.035))
      const packs = [bc(0.2, -0.1, 0.05, 0.22, 0.16, 0.08), bc(0.2, 0.12, 0.05, 0.22, 0.16, 0.08)]
      return [
        part('traywalls', walls, C.woodDark),
        part('goldbars', goldBars, C.gold),
        part('contrabandpacks', packs, m('contrabandpack', [0.72, 0.68, 0.56], 0.05, 0.7)),
        part('falsebottomlid', bc(0.12, -0.44, 0.02, 0.84, 0.12, 0.05), C.wood),
        part('sidehandle', handleH(0, d / 2, 0.24, 0.18), C.darkSteel),
      ]
    },
  },
]

// ── 新物品模型（无碰撞凸包，仅用于图标/检视台） ──────────────────────────────
const ITEMS = [
  {
    modelKey: 'key/old_auth', source: 'key_old_auth', label: '旧权限密钥卡', colliders: false,
    build: () => [
      part('cardbody', bc(0, 0, 0, 0.086, 0.054, 0.005), m('keycardnavy', [0.16, 0.24, 0.4], 0.2, 0.42)),
      part('chip', bc(-0.022, 0.008, 0.005, 0.02, 0.016, 0.002), C.gold),
      part('magstripe', bc(0, 0.02, 0.005, 0.084, 0.01, 0.0015), m('magstripe', [0.1, 0.1, 0.12], 0.2, 0.4)),
      part('authband', bc(0.02, -0.012, 0.005, 0.03, 0.012, 0.0015), C.ledGreen),
    ],
  },
  {
    modelKey: 'key/harbor', source: 'key_harbor', label: '港务密钥', colliders: false,
    build: () => {
      const brass = C.brass
      const bowOuter = cz(-0.048, 0, 0.003, 0.024, 0.006, 20)
      const holeCut = `(${bowOuter} | cut(${cz(-0.048, 0, 0.0, 0.012, 0.012, 16)}))`
      return [
        part('bow', holeCut, brass),
        part('shaft', bc(0.024, 0, 0.003, 0.096, 0.012, 0.006), brass),
        part('teeth', [bx(0.048, -0.016, 0.003, 0.012, 0.014, 0.006), bx(0.064, -0.018, 0.003, 0.01, 0.016, 0.006), bx(0.076, -0.014, 0.003, 0.008, 0.012, 0.006)], brass),
      ]
    },
  },
  {
    modelKey: 'industrial/bearing', source: 'ind_bearing', label: '精密轴承组', colliders: false,
    build: () => {
      const ring = (rOut, rIn, z, h) => `(${cz(0, 0, z, rOut, h, 24)} | cut(${cz(0, 0, z - 0.004, rIn, h + 0.008, 20)}))`
      const balls = Array.from({ length: 8 }, (_, i) => cz(Math.cos((i / 8) * Math.PI * 2) * 0.042, Math.sin((i / 8) * Math.PI * 2) * 0.042, 0.018, 0.01, 0.018, 10))
      return [
        part('outerrace', ring(0.075, 0.054, 0.01, 0.034), C.chrome),
        part('innerrace', ring(0.03, 0.018, 0.01, 0.034), C.chrome),
        part('ballbearings', balls, C.steel),
      ]
    },
  },
  {
    modelKey: 'industrial/coil', source: 'ind_coil', label: '无氧铜线圈', colliders: false,
    build: () => {
      const copper = m('copper', [0.78, 0.4, 0.2], 0.82, 0.3)
      return [
        part('flanges', [cz(0, 0, 0, 0.095, 0.018, 20), cz(0, 0, 0.11, 0.095, 0.018, 20)], C.woodDark),
        part('coil', cz(0, 0, 0.018, 0.078, 0.092, 22), copper),
        part('core', cz(0, 0, 0.128, 0.042, 0.014, 16), C.woodDark),
      ]
    },
  },
  {
    modelKey: 'fuel/canister', source: 'item_fuel_can', label: '精炼航空燃油桶', colliders: false,
    build: () => [
      part('canbody', bc(0, 0, 0, 0.3, 0.18, 0.42), m('jerrycanolive', [0.32, 0.4, 0.22], 0.35, 0.5), { r: 0.014 }),
      part('recesspanel', bc(0, 0.091, 0.08, 0.22, 0.008, 0.24), m('jerrydark', [0.26, 0.32, 0.18], 0.35, 0.52)),
      part('tophandles', [bx(-0.09, -0.012, 0.42, 0.022, 0.024, 0.06), bx(0.068, -0.012, 0.42, 0.022, 0.024, 0.06), bx(-0.09, -0.012, 0.466, 0.18, 0.024, 0.02)], C.darkSteel),
      part('spout', [cz(0.1, 0.04, 0.42, 0.03, 0.05, 12), cz(0.1, 0.04, 0.47, 0.032, 0.018, 12)], C.brass),
    ],
  },
  {
    modelKey: 'tech/hdd', source: 'item_hdd', label: '企业级硬盘', colliders: false,
    build: () => [
      part('drivecase', bc(0, 0, 0, 0.12, 0.16, 0.022), C.steel, { r: 0.003 }),
      part('label', bc(0, -0.01, 0.022, 0.09, 0.1, 0.002), C.paper),
      part('platter', cz(0.01, 0.01, 0.024, 0.032, 0.002, 20), C.chrome),
      part('connector', bc(0, -0.075, 0.004, 0.1, 0.012, 0.01), C.blackTrim),
    ],
  },
  {
    modelKey: 'tech/board', source: 'item_pcb', label: '军用电路板', colliders: false,
    build: () => [
      part('pcb', bc(0, 0, 0, 0.2, 0.16, 0.008), m('pcbgreen', [0.12, 0.42, 0.2], 0.2, 0.5)),
      part('chips', [bc(-0.04, -0.02, 0.008, 0.06, 0.05, 0.012), bc(0.05, 0.03, 0.008, 0.05, 0.04, 0.012), bc(0.04, -0.045, 0.008, 0.04, 0.025, 0.014)], C.blackTrim),
      part('goldpins', Array.from({ length: 10 }, (_, i) => bc(-0.08 + i * 0.018, 0.076, 0.008, 0.012, 0.01, 0.004)), C.gold),
      part('caps', [-0.07, 0.08].map((x) => cz(x, 0.05, 0.008, 0.012, 0.026, 10)), C.chrome),
    ],
  },
  {
    modelKey: 'tech/radio', source: 'item_radio', label: '北岸战术电台', colliders: false,
    build: () => [
      part('radiobody', bc(0, 0, 0, 0.2, 0.12, 0.24), m('radioolive', [0.3, 0.34, 0.22], 0.3, 0.56), { r: 0.01 }),
      part('speaker', bc(-0.03, 0.061, 0.1, 0.1, 0.008, 0.09), C.blackTrim),
      part('knobs', [cy(0.06, 0.066, 0.2, 0.02, 0.02, 12), cy(0.06, 0.066, 0.14, 0.016, 0.02, 12)], C.darkSteel),
      part('antenna', cz(-0.07, -0.03, 0.24, 0.006, 0.28, 8), C.rubber),
      part('screen', bc(-0.03, 0.064, 0.205, 0.08, 0.008, 0.03), C.screen),
    ],
  },
  {
    modelKey: 'bio/vial', source: 'item_vial', label: '灰潮血清样本', colliders: false,
    build: () => [
      part('glassvial', cz(0, 0, 0, 0.022, 0.11, 18), m('vialcyan', [0.3, 0.86, 0.86], 0.1, 0.18)),
      part('cap', cz(0, 0, 0.11, 0.024, 0.026, 16), m('capblue', [0.16, 0.34, 0.72], 0.3, 0.4)),
      part('labelband', cz(0, 0, 0.035, 0.0226, 0.036, 18), C.white),
    ],
  },
  {
    modelKey: 'bio/culture', source: 'item_culture', label: '低温菌株培养组', colliders: false,
    build: () => {
      const dishes = [], media = []
      for (let i = 0; i < 3; i++) {
        dishes.push(cz(0, 0, 0.014 + i * 0.036, 0.11, 0.032, 24))
        media.push(cz(0, 0, 0.018 + i * 0.036, 0.098, 0.016, 22))
      }
      return [
        part('tray', bc(0, 0, 0, 0.26, 0.26, 0.014), m('traywhite', [0.88, 0.9, 0.9], 0.05, 0.6)),
        part('dishes', dishes, m('petridish', [0.76, 0.92, 0.96], 0.1, 0.2)),
        part('culturemedium', media, m('mediumcyan', [0.32, 0.78, 0.68], 0.05, 0.4)),
      ]
    },
  },
  {
    modelKey: 'valuable/ashcoast_core', source: 'item_ashcoast_core', label: '灰岸核心舱', colliders: false,
    build: () => [
      part('corebody', cz(0, 0, 0.04, 0.13, 0.3, 8), m('coremetal', [0.24, 0.28, 0.32], 0.65, 0.34)),
      part('corewindow', cz(0, 0, 0.13, 0.134, 0.11, 24), m('coreglow', [0.24, 0.95, 0.88], 0.2, 0.2)),
      part('topcap', cz(0, 0, 0.34, 0.15, 0.04, 8), C.chrome),
      part('bottomcap', cz(0, 0, 0, 0.15, 0.04, 8), C.chrome),
      part('yellowband', cz(0, 0, 0.26, 0.134, 0.035, 8), C.yellow),
      part('handles', [-0.14, 0.14].map((x) => bc(x, 0, 0.17, 0.02, 0.12, 0.04)), C.brass),
    ].map((p) => p.name === 'bottomcap' || p.name === 'corebody' ? p : p),
  },
  {
    modelKey: 'smug/box', source: 'item_smug_box', label: '走私违禁货盒', colliders: false,
    build: () => [
      part('smugbox', bc(0, 0, 0, 0.28, 0.18, 0.12), m('smugblack', [0.18, 0.18, 0.22], 0.5, 0.44), { r: 0.008 }),
      part('lidlip', bc(0, 0, 0.1, 0.284, 0.184, 0.024), C.darkSteel),
      part('goldclasp', bc(0, 0.09, 0.08, 0.04, 0.014, 0.045), C.gold),
      part('redseal', bc(-0.08, 0.09, 0.04, 0.05, 0.01, 0.04), C.medRed),
    ],
  },
  {
    modelKey: 'info/manifest', source: 'item_manifest', label: '港务机密舱单', colliders: false,
    build: () => [
      part('clipboard', bc(0, 0, 0, 0.2, 0.28, 0.01), m('boardbrown', [0.46, 0.3, 0.18], 0.05, 0.75), { r: 0.004 }),
      part('papersheet', bc(0, -0.01, 0.01, 0.18, 0.24, 0.006), C.paper),
      part('clip', bc(0, 0.11, 0.016, 0.08, 0.03, 0.014), C.chrome),
      part('lines', [0.06, 0.02, -0.02, -0.06].map((y) => bc(0, y, 0.016, 0.14, 0.008, 0.002)), m('inkdark', [0.2, 0.24, 0.3], 0, 0.8)),
    ],
  },
]

/** 导出供 build-assets.mjs 合并进 MODEL_REGISTRY 的模型规格（单源事实） */
export const GENERATED_MODEL_SPECS = [
  ...CONTAINERS.map((c) => ({
    modelKey: c.modelKey,
    source: c.source,
    colliders: true,
    maxHulls: c.maxHulls ?? 5,
    comment: c.label,
  })),
  ...ITEMS.map((i) => ({
    modelKey: i.modelKey,
    source: i.source,
    colliders: false,
    comment: i.label,
  })),
]

export function writeGeneratedSculta(targetDir) {
  for (const c of CONTAINERS) {
    writeFileSync(join(targetDir, `${c.source}.sculta`), renderSculta(c.label, c.build()))
  }
  for (const i of ITEMS) {
    writeFileSync(join(targetDir, `${i.source}.sculta`), renderSculta(i.label, i.build()))
  }
  return CONTAINERS.length + ITEMS.length
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const here = dirname(fileURLToPath(import.meta.url))
  const dir = join(here, '..', 'models')
  const count = writeGeneratedSculta(dir)
  console.log(`[gen-sculta] 已生成 ${count} 个参数化 .sculta 源文件`)
}
