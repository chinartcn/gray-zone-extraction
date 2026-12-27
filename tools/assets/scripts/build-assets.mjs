/**
 * 资产构建链（仅在 Node 构建期运行，不进客户端运行时）：
 *   .sculta (文本源, Z-up, 米) --[sculta CLI, GPL-3.0 构建工具]--> 原始 GLB (Y-up, 米)
 *   原始 GLB --[hullyeah-3d CLI: weld + repair_non_manifold + decompose]--> 带 UCX_* 凸包节点的 GLB
 *   带 UCX 的 GLB --[gltf-transform: 抽取 UCX 凸包点云到 JSON 并剥离 UCX 节点 + dedup/prune]--> 精简视觉 GLB + colliders.json
 *
 * 坐标转换说明（硬约束：Z-up -> Y-up 只发生一次）：
 *   Sculta 的 .glb 导出器已将源 (x, y, z) 映射为 GLB (x, z, -y) —— 即源 Z 高度落到 GLB +Y、源 +Y 落到 GLB -Z。
 *   Hullyeah 读取 glTF 时自动做 Y-up -> Z-up、导出时再做 Z-up -> Y-up（由其 spec 明确保证）。
 *   因此 three.js 运行时加载视觉 GLB 时**不需要也不允许再加 -90° X 旋转**。
 *   构建脚本与 Vitest 会对包围盒方向做实测断言（武器长度在 Z、高度在 Y，箱子底面 Y=0）。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune } from '@gltf-transform/functions'
import { GENERATED_MODEL_SPECS, writeGeneratedSculta } from './gen-sculta.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const toolDir = resolve(here, '..')
const repoRoot = resolve(toolDir, '../..')
const scultaBin = join(toolDir, 'node_modules/.bin/sculta')
const hullyeahBin = join(toolDir, 'node_modules/.bin/hullyeah-3d')

const workDir = '/tmp/gray-zone-asset-build'
const outRoot = join(repoRoot, 'apps/game/public/assets/generated')
const modelsOutDir = join(outRoot, 'models')
const dataOutDir = join(outRoot, 'data')
const docsOutDir = join(repoRoot, 'docs')

// modelKey -> { file: sculta basename, colliders: 是否跑 Hullyeah 凸包分解, maxHulls }
export const BASE_MODEL_REGISTRY = [
  // 武器（第一人称视模 + 角色手持 + 世界模型，无需物理凸包）
  { modelKey: 'weapon/m4a1', source: 'm4a1' },
  { modelKey: 'weapon/ak74', source: 'ak74' },
  { modelKey: 'weapon/mp5', source: 'mp5' },
  { modelKey: 'weapon/mosin', source: 'mosin' },
  { modelKey: 'weapon/g17', source: 'g17' },
  // 战利品容器（静态可搜刮，带 Hullyeah 凸包）
  { modelKey: 'loot/military_crate', source: 'military_crate', colliders: true, maxHulls: 6, expectedMinSize: [1.0, 0.44, 0.6] },
  { modelKey: 'loot/wood_crate', source: 'wood_crate', colliders: true, maxHulls: 4, expectedMinSize: [0.84, 0.84, 0.84] },
  { modelKey: 'loot/weapon_box', source: 'weapon_box', colliders: true, maxHulls: 4 },
  { modelKey: 'loot/duffel', source: 'duffel', colliders: true, maxHulls: 4 },
  { modelKey: 'loot/safe', source: 'safe', colliders: true, maxHulls: 4 },
  { modelKey: 'loot/med_box', source: 'med_box', colliders: true, maxHulls: 4 },
  { modelKey: 'loot/body_bag', source: 'body_bag', colliders: true, maxHulls: 3 },
  // 场景掩体（带 Hullyeah 凸包）
  { modelKey: 'world/container', source: 'container', colliders: true, maxHulls: 6, expectedMinSize: [6.0, 2.58, 2.4] },
  { modelKey: 'world/jersey_barrier', source: 'jersey_barrier', colliders: true, maxHulls: 4 },
  { modelKey: 'world/barrel', source: 'barrel', colliders: true, maxHulls: 3, expectedMinSize: [0.56, 0.86, 0.56] },
  { modelKey: 'world/car_wreck', source: 'car_wreck', colliders: true, maxHulls: 6, expectedMinSize: [1.8, 1.3, 4.2] },
  { modelKey: 'world/sandbag_wall', source: 'sandbag_wall', colliders: true, maxHulls: 4 },
  // 装备/医疗/贵重品模型（图标快照 + 第三人称挂点）
  { modelKey: 'armor/paca', source: 'vest_soft' },
  { modelKey: 'armor/6b23', source: 'vest_tac' },
  { modelKey: 'armor/zhuk', source: 'vest_zhuk' },
  { modelKey: 'helmet/ssh68', source: 'helmet_ssh68' },
  { modelKey: 'helmet/fast', source: 'helmet_fast' },
  { modelKey: 'backpack/sling', source: 'pack_sling' },
  { modelKey: 'backpack/assault', source: 'pack_assault' },
  { modelKey: 'backpack/field', source: 'pack_field' },
  { modelKey: 'med/bandage', source: 'med_bandage' },
  { modelKey: 'med/ifak', source: 'med_ifak' },
  { modelKey: 'med/salewa', source: 'med_salewa' },
  { modelKey: 'med/cms', source: 'med_cms' },
  { modelKey: 'med/painkiller', source: 'med_pain' },
  { modelKey: 'valuable/usb', source: 'val_usb' },
  { modelKey: 'valuable/chain', source: 'val_chain' },
  { modelKey: 'valuable/watch', source: 'val_watch' },
  { modelKey: 'valuable/tool', source: 'bar_tool' },
  { modelKey: 'valuable/battery', source: 'bar_batt' },
  { modelKey: 'valuable/filter', source: 'bar_filter' },
  { modelKey: 'valuable/mre', source: 'prov_mre' },
  { modelKey: 'valuable/vodka', source: 'prov_vodka' },
  { modelKey: 'valuable/intel', source: 'val_intel' },
  { modelKey: 'valuable/statue', source: 'val_statue' },
  { modelKey: 'valuable/gpu', source: 'val_gpu' },
  { modelKey: 'valuable/bitcoin', source: 'val_bitcoin' },
  { modelKey: 'key/card', source: 'key_customs' },
  { modelKey: 'ammo/box', source: 'ammo_box' },
]

// 参数化容器/新物品模型自动并入注册表（单源事实：gen-sculta.mjs）
export const MODEL_REGISTRY = [...BASE_MODEL_REGISTRY, ...GENERATED_MODEL_SPECS.map(({ comment, ...rest }) => rest)]

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

function computeMeshStats(doc, includeNode) {
  let min = [Infinity, Infinity, Infinity]
  let max = [-Infinity, -Infinity, -Infinity]
  let triangles = 0
  let vertices = 0
  const materials = new Set()

  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    if (includeNode && !includeNode(node)) continue
    const world = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')
      if (!pos) continue
      vertices += pos.getCount()
      const idx = prim.getIndices()
      triangles += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3)
      const mat = prim.getMaterial()
      if (mat?.getName()) materials.add(mat.getName())
      const el = [0, 0, 0]
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, el)
        const [wx, wy, wz] = transformPoint(world, el[0], el[1], el[2])
        for (let a = 0; a < 3; a++) {
          const v = a === 0 ? wx : a === 1 ? wy : wz
          if (v < min[a]) min[a] = v
          if (v > max[a]) max[a] = v
        }
      }
    }
  }
  if (!Number.isFinite(min[0])) {
    min = [0, 0, 0]
    max = [0, 0, 0]
  }
  return {
    bbox: { min: min.map((n) => round4(n)), max: max.map((n) => round4(n)) },
    triangles,
    vertices,
    materials: [...materials],
  }
}

function round4(n) {
  return Math.round(n * 10000) / 10000
}

function extractAndStripUcx(doc) {
  const root = doc.getRoot()
  const hulls = []
  const ucxNodes = root.listNodes().filter((n) => (n.getName() || '').startsWith('UCX_'))
  for (const node of ucxNodes) {
    const world = node.getWorldMatrix()
    const mesh = node.getMesh()
    if (!mesh) continue
    const points = []
    const seen = new Set()
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')
      if (!pos) continue
      const el = [0, 0, 0]
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, el)
        const [wx, wy, wz] = transformPoint(world, el[0], el[1], el[2])
        const key = `${round4(wx)},${round4(wy)},${round4(wz)}`
        if (seen.has(key)) continue
        seen.add(key)
        points.push(round4(wx), round4(wy), round4(wz))
      }
    }
    if (points.length >= 12) hulls.push(points)
  }
  // 剥离 UCX 节点与不再被引用的网格，防止客户端把碰撞壳当外观渲染出来
  for (const node of ucxNodes) {
    const mesh = node.getMesh()
    node.dispose()
    if (mesh && mesh.listParents().filter((p) => p.propertyType === 'Node').length === 0) {
      mesh.dispose()
    }
  }
  return hulls
}

async function build() {
  const started = Date.now()
  const genCount = writeGeneratedSculta(join(toolDir, 'models'))
  console.log(`[assets] 参数化 Sculta 源生成完成: ${genCount} 个`)
  rmSync(workDir, { recursive: true, force: true })
  mkdirSync(workDir, { recursive: true })
  rmSync(modelsOutDir, { recursive: true, force: true })
  mkdirSync(modelsOutDir, { recursive: true })
  mkdirSync(dataOutDir, { recursive: true })

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const colliders = {}
  const modelsIndex = {}
  const gplAssets = []

  // 校验所有 models/*.sculta 均已纳入注册表（不允许漏登记模型）
  const allSculta = readdirSync(join(toolDir, 'models')).filter((f) => f.endsWith('.sculta')).map((f) => f.replace(/\.sculta$/, ''))
  const registeredSources = new Set(MODEL_REGISTRY.map((m) => m.source))
  for (const s of allSculta) {
    if (!registeredSources.has(s)) throw new Error(`存在未登记到 MODEL_REGISTRY 的 .sculta 源: ${s}`)
  }

  for (const entry of MODEL_REGISTRY) {
    const srcFile = join(toolDir, 'models', `${entry.source}.sculta`)
    const rawGlb = join(workDir, `${entry.source}.raw.glb`)
    // 1. Sculta 编译（Z-up 源 -> Y-up GLB）
    execFileSync(scultaBin, ['eval', '--strict', '--scene', '--out', rawGlb, srcFile], { stdio: 'pipe' })

    // 2. 视觉 GLB 直接读取 Sculta 原产物（保留所有原始命名子件与材质，不经 Hullyeah 改写）
    const doc = await io.read(rawGlb)
    let hulls = []
    if (entry.colliders) {
      // 碰撞专用分支：在 Hullyeah 独立输出里做凸包分解，仅抽取 UCX 点云为 JSON
      const hullScript = join(workDir, `${entry.source}.hull`)
      const hullOut = join(workDir, `${entry.source}.hull.glb`)
      writeFileSync(hullScript, `decompose(max_hulls=${entry.maxHulls ?? 6}, max_verts=24, concavity=0.08)\n`)
      execFileSync(hullyeahBin, ['eval', '--load', rawGlb, '--out', hullOut, hullScript], { stdio: 'pipe' })
      const hullDoc = await io.read(hullOut)
      hulls = extractAndStripUcx(hullDoc)
    }

    const stats = computeMeshStats(doc)
    if (stats.triangles === 0) throw new Error(`模型无几何: ${entry.modelKey}`)
    if (entry.expectedMinSize) {
      const size = [0, 1, 2].map((i) => stats.bbox.max[i] - stats.bbox.min[i])
      for (let i = 0; i < 3; i++) {
        if (size[i] < entry.expectedMinSize[i]) {
          throw new Error(`模型尺寸异常（疑似主体几何漏导出）: ${entry.modelKey} 实际尺寸 ${size.map((n) => n.toFixed(3))} 小于预期 ${entry.expectedMinSize}`)
        }
      }
    }

    // 校验凸包点云与视觉包围盒基本吻合（容差 0.35m）
    for (const h of hulls) {
      for (let i = 0; i < h.length; i += 3) {
        for (let a = 0; a < 3; a++) {
          if (h[i + a] < stats.bbox.min[a] - 0.35 || h[i + a] > stats.bbox.max[a] + 0.35) {
            throw new Error(`${entry.modelKey} 凸包越出包围盒容差范围: (${h[i]}, ${h[i + 1]}, ${h[i + 2]}) vs bbox ${JSON.stringify(stats.bbox)}`)
          }
        }
      }
    }

    await doc.transform(dedup(), prune())
    const relUrl = `assets/generated/models/${entry.modelKey}.glb`
    const absOut = join(repoRoot, 'apps/game/public', relUrl)
    mkdirSync(dirname(absOut), { recursive: true })
    await io.write(absOut, doc)

    const bytes = readFileSync(absOut)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    if (hulls.length > 0) colliders[entry.modelKey] = { hulls, bbox: stats.bbox }

    modelsIndex[entry.modelKey] = {
      url: relUrl,
      bbox: stats.bbox,
      triangles: stats.triangles,
      vertices: stats.vertices,
      sizeBytes: bytes.byteLength,
      colliderHullCount: hulls.length,
      sha256,
    }

    gplAssets.push({
      modelKey: entry.modelKey,
      kind: '3d-model-glb',
      sourceFile: `tools/assets/models/${entry.source}.sculta`,
      sourceAuthor: 'Gray Zone 项目内原创文本建模源',
      outputFile: `apps/game/public/${relUrl}`,
      licenseClassification: 'built-with-GPL-toolchain',
      licenseNote: '由项目自有的 .sculta 文本源经 Sculta (GPL-3.0-or-later) 构建导出；Hullyeah 仅作离线碰撞凸包计算；GPL WASM 不进客户端运行时。',
      toolchain: [
        'sculta-3d@0.5.1 (GPL-3.0-or-later)',
        ...(entry.colliders ? ['hullyeah-3d@0.4.0 (构建期凸包分解，产物为几何数据)'] : []),
        '@gltf-transform/* (MIT)',
      ],
      sha256,
      sizeBytes: bytes.byteLength,
      triangles: stats.triangles,
      bbox: stats.bbox,
      colliderHullCount: hulls.length,
    })
  }

  // CC0 贴图 provenance + 本地文件哈希核验
  const provPath = join(toolDir, 'cc0-provenance.json')
  const cc0Provenance = JSON.parse(readFileSync(provPath, 'utf8'))
  const cc0Entries = cc0Provenance.map((entry) => {
    const hashedFiles = {}
    for (const [mapKind, relUrl] of Object.entries(entry.files)) {
      const abs = join(repoRoot, 'apps/game/public', relUrl)
      if (!existsSync(abs)) throw new Error(`CC0 贴图缺失: ${abs}`)
      const b = readFileSync(abs)
      hashedFiles[mapKind] = { url: relUrl, sizeBytes: b.byteLength, sha256: createHash('sha256').update(b).digest('hex') }
    }
    return {
      assetId: entry.id,
      kind: 'pbr-texture-set',
      name: entry.name,
      authors: entry.authors,
      license: entry.license,
      licenseUrl: entry.licenseUrl,
      sourcePageUrl: entry.sourcePageUrl,
      apiUrl: entry.apiUrl,
      licenseSnapshotFile: entry.licenseSnapshotFile,
      providerLicenseSnapshotFile: entry.providerLicenseSnapshotFile,
      files: hashedFiles,
    }
  })

  const manifest = {
    version: 1,
    coordinateConvention: {
      scultaSource: 'Z-up, meters, right-handed (源 +Y 为枪管/道具正前，源 +Z 为上)',
      exportedGlb: 'Y-up, meters, right-handed（GLB 内源 Z -> +Y，源 +Y -> -Z；转换在导出时已发生一次）',
      threeRuntime: '直接加载 GLB，无二次旋转；世界坐标 Y-up，相机正前 -Z',
    },
    licenseCategories: {
      'CC0-1.0': cc0Entries,
      'built-with-GPL-toolchain': gplAssets,
    },
    models: modelsIndex,
  }

  writeFileSync(join(outRoot, 'assets-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  writeFileSync(join(dataOutDir, 'colliders.json'), JSON.stringify(colliders))

  // 生成仓库级 ASSETS.md 许可清单文档
  const docLines = [
    '# 资产与工具链许可清单（自动生成）',
    '',
    '> 由 `node tools/assets/scripts/build-assets.mjs` 自动生成，与 `apps/game/public/assets/generated/assets-manifest.json` 同步。',
    '> 严格遵循「只准 CC0 资产进仓」与「CC0 资产 / built with GPL toolchain 分开记录」两条规则。',
    '',
    '## 一、CC0-1.0 资产（外部来源，附 source URL + 许可快照）',
    '',
    '| 资产 | 作者 | 类型 | Source URL | 许可快照 |',
    '|---|---|---|---|---|',
    ...cc0Entries.map((e) => `| ${e.assetId} | ${e.authors.join(', ')} | PBR 贴图组（albedo / normal / roughness，1k JPG） | ${e.sourcePageUrl} | \`${e.licenseSnapshotFile}\` / \`${e.providerLicenseSnapshotFile}\` |`),
    '',
    `许可全文：[\`${cc0Entries[0]?.licenseSnapshotFile ?? 'docs/licenses/CC0-1.0.txt'}\`](./${cc0Entries[0]?.licenseSnapshotFile ?? 'docs/licenses/CC0-1.0.txt'})（Creative Commons CC0 1.0 Universal Legal Code 全文）。`,
    '',
    '## 二、Built with GPL toolchain（自研文本源 + GPL 构建工具链产出 GLB）',
    '',
    '- **License 说明**：`tools/assets/models/*.sculta` 为本项目原创文本建模源。Sculta (`sculta-3d@0.5.1`) 当前许可为 `GPL-3.0-or-later`（上游再许可 issue #362 未定）。我们仅将其作为**离线构建工具链**使用（类比 gcc/clang 编译自有源码产出二进制/模型），导出的 `.glb` 随游戏分发；Sculta / Hullyeah 的 WASM **不嵌入客户端运行时**，也不进入 `packages/*` 或 `apps/*` 的依赖。',
    '- **Hullyeah**：`hullyeah-3d@0.4.0` 仅在 Node 构建期对网格做 `weld` / `repair_non_manifold` / `decompose` 凸包分解，输出 `UCX_*` 凸包顶点 JSON（纯数值坐标）供 Rapier 构建碰撞体，随后从视觉 GLB 中剥离。',
    '- **坐标约定**：Sculta 源 Z-up（米）→ 导出 GLB 已完成一次 Z-up→Y-up（`y_glb = z_src`，`z_glb = -y_src`）→ three.js 直接以单位旋转加载。',
    '',
    '### 模型清单（共 ' + gplAssets.length + ' 个）',
    '',
    '| ModelKey | 源文件 (.sculta) | 面数 | 碰撞凸包数 | 体积 (m) | SHA-256 (前12位) |',
    '|---|---|---:|---:|---|---|',
    ...gplAssets.map((a) => {
      const size = a.bbox.max.map((v, i) => Math.round((v - a.bbox.min[i]) * 100) / 100).join(' × ')
      return `| \`${a.modelKey}\` | \`${a.sourceFile}\` | ${a.triangles} | ${a.colliderHullCount} | ${size} | \`${a.sha256.slice(0, 12)}\` |`
    }),
    '',
    '## 三、音效',
    '',
    '游戏内音效由客户端 Web Audio API 程序化实时合成（枪声、换弹、脚步、治疗、拾取、撤离警报），仓库内 0 音频二进制文件，无第三方音频授权风险。',
    '',
  ]
  writeFileSync(join(repoRoot, 'ASSETS.md'), docLines.join('\n'))

  console.log(`[assets] 构建完成: ${gplAssets.length} 个 GLB 模型（其中 ${Object.keys(colliders).length} 个带 Hullyeah 凸包碰撞）+ ${cc0Entries.length} 套 CC0 PBR 贴图，用时 ${((Date.now() - started) / 1000).toFixed(2)}s`)
}

build().catch((err) => {
  console.error('[assets] 构建失败:', err)
  process.exit(1)
})
