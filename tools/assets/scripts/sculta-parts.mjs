/**
 * 可复用 Sculta 部件库（纯构建期 Node 模块，不进客户端）：
 * 约定：Sculta 源 Z-up，底面 z=0，正面朝 +Y（导出 GLB 后正面为 -Z），单位米。
 * 颜色以 sRGB 值传入（Sculta 导出时自动转线性）。
 */

export const n = (v) => Math.round(v * 10000) / 10000
export const tup = (x, y, z) => `(${n(x)}, ${n(y)}, ${n(z)})`

export const m = (name, color, metallic = 0.1, roughness = 0.6) => ({ name, color, metallic, roughness })
export const matPipe = (s) =>
  `mat("${s.name}", color=${tup(...s.color)}, metallic=${s.metallic}, roughness=${s.roughness})`

/** 左下角 (x, y, z) + 尺寸 (w, d, h) 的长方体 */
export const bx = (x, y, z, w, d, h) =>
  `box(${n(w)}, ${n(d)}, ${n(h)}, at=${tup(x + w / 2, y + d / 2, z + h / 2)})`

/** 以 x,y 为中心、底面在 z 的长方体 */
export const bc = (cx, cy, z, w, d, h) => bx(cx - w / 2, cy - d / 2, z, w, d, h)

/** 绕 z 轴圆柱：x,y 为中心，底面 z */
export const cz = (x, y, z, r, h, segs = 16) =>
  `cyl(${n(r)}, ${n(h)}, segs=${segs}, axis=z, at=${tup(x, y, z + h / 2)})`

/** 绕 y 轴圆柱（前后向转盘/旋钮）：x,z 为中心，y 为中心深度 */
export const cy = (x, y, z, r, len, segs = 18) =>
  `cyl(${n(r)}, ${n(len)}, segs=${segs}, axis=y, at=${tup(x, y, z)})`

/** 绕 x 轴圆柱（横向滚轮/睡垫）：y,z 为中心，x 为中心位置 */
export const cx = (x, y, z, r, len, segs = 14) =>
  `cyl(${n(r)}, ${n(len)}, segs=${segs}, axis=x, at=${tup(x, y, z)})`

export const tube = (pts, r) =>
  `tube([${pts.map(([x, y, z]) => tup(x, y, z)).join(', ')}], r=${n(r)})`

/** 打包成带材质与可选倒角的命名部件 */
export function part(name, exprs, mat, bevel) {
  return {
    name,
    exprs: Array.isArray(exprs) ? exprs : [exprs],
    ...(mat ? { mat } : {}),
    ...(bevel ? { bevel } : {}),
  }
}

export function renderSculta(comment, parts) {
  const lines = [`# ${comment}`, '# 自动由 tools/assets/scripts/gen-sculta.mjs 生成（源 Z-up，底面 z=0，正面 +Y）']
  for (const p of parts) {
    const body = p.exprs.length === 1 ? p.exprs[0] : `add([${p.exprs.join(', ')}])`
    const withBevel = p.bevel ? `${body} | bevel(all, ${n(p.bevel.r)}, segs=${p.bevel.segs ?? 1})` : body
    lines.push(`${p.name} = ${withBevel}${p.mat ? ` | ${matPipe(p.mat)}` : ''}`)
  }
  return lines.join('\n') + '\n'
}

// ── 可复用组件 ────────────────────────────────────────────────────────────

export const handleV = (x, yFront, zCenter, len = 0.14) => [
  bx(x - 0.008, yFront, zCenter - len / 2, 0.016, 0.034, 0.018),
  bx(x - 0.008, yFront, zCenter + len / 2 - 0.018, 0.016, 0.034, 0.018),
  bx(x - 0.008, yFront + 0.026, zCenter - len / 2, 0.016, 0.016, len),
]

export const handleH = (xCenter, yFront, z, len = 0.18) => [
  bx(xCenter - len / 2, yFront, z - 0.008, 0.018, 0.032, 0.016),
  bx(xCenter + len / 2 - 0.018, yFront, z - 0.008, 0.018, 0.032, 0.016),
  bx(xCenter - len / 2, yFront + 0.024, z - 0.008, len, 0.014, 0.016),
]

export const hinges = (x, yFront, zs, r = 0.014, h = 0.06) =>
  zs.map((z) => cz(x, yFront + 0.004, z - h / 2, r, h, 10))

export const keypad = (cxPos, yFront, zBottom) => [
  bx(cxPos - 0.055, yFront, zBottom, 0.11, 0.02, 0.13),
  ...Array.from({ length: 6 }, (_, i) => bx(cxPos - 0.042 + (i % 3) * 0.028, yFront + 0.02, zBottom + 0.014 + Math.floor(i / 3) * 0.03, 0.022, 0.006, 0.02)),
  bx(cxPos - 0.038, yFront + 0.02, zBottom + 0.096, 0.076, 0.008, 0.024),
]

export const vents = (cxPos, yFront, zStart, count, w, gap = 0.03) =>
  Array.from({ length: count }, (_, i) => bx(cxPos - w / 2, yFront, zStart + i * gap, w, 0.012, 0.014))

export const casters = (w, d) => {
  const out = []
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      out.push(cx(sx * (w / 2 - 0.06), sy * (d / 2 - 0.05), 0.035, 0.035, 0.028, 10))
    }
  }
  return out
}

export const crossMark = (cxPos, yFront, czPos, size = 0.14) => [
  bx(cxPos - size / 2, yFront, czPos - size * 0.17, size, 0.008, size * 0.34),
  bx(cxPos - size * 0.17, yFront, czPos - size / 2, size * 0.34, 0.008, size),
]

export const crossTop = (cxPos, cyPos, zTop, size = 0.12) => [
  bx(cxPos - size / 2, cyPos - size * 0.17, zTop, size, size * 0.34, 0.006),
  bx(cxPos - size * 0.17, cyPos - size / 2, zTop, size * 0.34, size, 0.006),
]

export const hazardBand = (cxPos, yFront, zBottom, totalW, h = 0.06, segs = 10) => {
  const yellow = []
  const dark = []
  const w = totalW / segs
  for (let i = 0; i < segs; i++) {
    ;(i % 2 === 0 ? yellow : dark).push(bx(cxPos - totalW / 2 + i * w, yFront, zBottom, w + 0.001, 0.008, h))
  }
  return { yellow, dark }
}
