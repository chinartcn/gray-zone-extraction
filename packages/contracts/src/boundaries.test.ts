import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const packagesRoot = resolve(here, '../..')

function walkTs(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walkTs(full))
    else if (entry.endsWith('.ts')) out.push(full)
  }
  return out
}

describe('仓库硬边界自动守卫（负向约束）', () => {
  const pkgDirs = readdirSync(packagesRoot).filter((d) => statSync(join(packagesRoot, d)).isDirectory())

  it('所有 packages/* 源码禁止 import three / 二进制资产 / apps/*', () => {
    for (const pkg of pkgDirs) {
      const srcDir = join(packagesRoot, pkg, 'src')
      const files = walkTs(srcDir)
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        expect(text, `${file} 禁止 import three`).not.toMatch(/from\s+['"]three(\/[^'"]*)?['"]/)
        expect(text, `${file} 禁止 import 二进制资产`).not.toMatch(/from\s+['"][^'"]+\.(glb|gltf|png|jpg|jpeg|wasm|mp3|ogg|wav)['"]/)
        expect(text, `${file} 禁止反向依赖 apps`).not.toMatch(/from\s+['"][^'"]*apps\//)
      }
      const pkgJson = JSON.parse(readFileSync(join(packagesRoot, pkg, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
      for (const dep of Object.keys(pkgJson.dependencies ?? {})) {
        expect(dep, `${pkg} 依赖了禁用运行时包 ${dep}`).not.toMatch(/^three$|^@dimforge|^@react-three/)
      }
    }
  })

  it('contracts 保持零运行时依赖', () => {
    const pkgJson = JSON.parse(readFileSync(join(packagesRoot, 'contracts', 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
    expect(Object.keys(pkgJson.dependencies ?? {})).toHaveLength(0)
  })

  it('GPL 工具链（sculta-3d / hullyeah-3d）不进入 packages/* 与 apps/* 的依赖清单', () => {
    for (const group of [packagesRoot, resolve(packagesRoot, '..', 'apps')]) {
      let entries: string[] = []
      try {
        entries = readdirSync(group).filter((d) => statSync(join(group, d)).isDirectory())
      } catch {
        continue
      }
      for (const name of entries) {
        const pkgJson = JSON.parse(readFileSync(join(group, name, 'package.json'), 'utf8')) as {
          dependencies?: Record<string, string>
          devDependencies?: Record<string, string>
        }
        const allDeps = { ...pkgJson.dependencies, ...pkgJson.devDependencies }
        expect(allDeps['sculta-3d'], `${name} 不应依赖 GPL 运行时工具`).toBeUndefined()
        expect(allDeps['hullyeah-3d'], `${name} 不应依赖 GPL 运行时工具`).toBeUndefined()
      }
    }
  })
})
