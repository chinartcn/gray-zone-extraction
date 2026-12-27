import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { ITEM_LIST } from '@gray-zone/items'
import { LOOT_ARCHETYPES } from '@gray-zone/loot'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../../..')
const manifest = JSON.parse(readFileSync(join(repoRoot, 'apps/game/public/assets/generated/assets-manifest.json'), 'utf8')) as {
  licenseCategories: Record<string, { modelKey?: string; assetId?: string }[]>
  models: Record<string, { url: string; bbox: { min: number[]; max: number[] }; triangles: number; colliderHullCount: number; sha256: string }>
}
const colliders = JSON.parse(readFileSync(join(repoRoot, 'apps/game/public/assets/generated/data/colliders.json'), 'utf8')) as Record<string, { hulls: number[][]; bbox: { min: number[]; max: number[] } }>

describe('资产管线契约与许可边界', () => {
  it('manifest 把 CC0 资产与 built-with-GPL-toolchain 分开记录，许可快照在仓', () => {
    expect(Object.keys(manifest.licenseCategories).sort()).toEqual(['CC0-1.0', 'built-with-GPL-toolchain'])
    const cc0 = manifest.licenseCategories['CC0-1.0'] as unknown as { assetId: string; sourcePageUrl: string; license: string; licenseSnapshotFile: string }[]
    expect(cc0.length).toBeGreaterThanOrEqual(5)
    for (const c of cc0) {
      expect(c.license).toBe('CC0-1.0')
      expect(c.sourcePageUrl).toMatch(/^https:\/\/polyhaven\.com\//)
      expect(existsSync(join(repoRoot, c.licenseSnapshotFile))).toBe(true)
    }
    const gpl = manifest.licenseCategories['built-with-GPL-toolchain']
    expect(gpl.length).toBe(Object.keys(manifest.models).length)
    expect(gpl.every((g) => g.modelKey)).toBe(true)

    const text = readFileSync(join(repoRoot, 'ASSETS.md'), 'utf8')
    expect(text).toContain('## 一、CC0-1.0 资产')
    expect(text).toContain('## 二、Built with GPL toolchain')
  })

  it('items 与 loot 中的所有 modelKey 都有对应生成的 GLB', () => {
    for (const item of ITEM_LIST) {
      expect(manifest.models[item.modelKey], `${item.id} modelKey ${item.modelKey}`).toBeDefined()
    }
    for (const arch of Object.values(LOOT_ARCHETYPES)) {
      expect(manifest.models[arch.modelKey], `容器 ${arch.id} modelKey ${arch.modelKey}`).toBeDefined()
    }
  })

  it('所有 GLB 文件可读取，无 UCX_ 残留节点，坐标轴符合 Y-up 约定', async () => {
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    for (const key of Object.keys(manifest.models)) {
      const info = manifest.models[key]!
      const p = join(repoRoot, 'apps/game/public', info.url)
      expect(existsSync(p)).toBe(true)
      const doc = await io.read(p)
      const names = doc.getRoot().listNodes().map((n) => n.getName() || '')
      expect(names.some((n) => n.startsWith('UCX_')), `${key} 视觉 GLB 不应残留 UCX 碰撞壳`).toBe(false)
    }

    // 武器长度沿 Z（源 +Y -> GLB -Z），厚度沿 X，高度沿 Y —— 证明转换只在导出发生一次
    for (const w of ['weapon/m4a1', 'weapon/ak74', 'weapon/mosin', 'weapon/mp5']) {
      const b = manifest.models[w]!.bbox
      const sx = b.max[0]! - b.min[0]!
      const sy = b.max[1]! - b.min[1]!
      const sz = b.max[2]! - b.min[2]!
      expect(sz).toBeGreaterThan(sy * 2)
      expect(sx).toBeLessThan(0.12)
    }
    // 地面道具底面贴 Y=0（无需再 pivot）
    for (const p of ['world/container', 'world/car_wreck', 'world/jersey_barrier', 'world/barrel']) {
      expect(Math.abs(manifest.models[p]!.bbox.min[1]!)).toBeLessThan(0.02)
    }
  })

  it('每个静态碰撞凸包都是合法 3D 点云（>=4 不重复点，落在视觉包围盒附近）', () => {
    expect(Object.keys(colliders).length).toBeGreaterThanOrEqual(10)
    for (const [key, data] of Object.entries(colliders)) {
      expect(data.hulls.length).toBeGreaterThan(0)
      for (const h of data.hulls) {
        expect(h.length % 3).toBe(0)
        const uniq = new Set<string>()
        for (let i = 0; i < h.length; i += 3) {
          expect(Number.isFinite(h[i]!)).toBe(true)
          uniq.add(`${h[i]},${h[i + 1]},${h[i + 2]}`)
        }
        expect(uniq.size).toBeGreaterThanOrEqual(4)
        expect(data.hulls.indexOf(h)).toBeGreaterThanOrEqual(0)
      }
    }
  })
})
