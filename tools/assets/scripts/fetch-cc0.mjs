/**
 * 从 Poly Haven（全部 CC0-1.0）拉取 1k JPG 材质贴图（albedo / OpenGL normal / roughness）。
 * 已存在文件自动跳过（离线可重复构建）；生成 tools/assets/cc0-provenance.json 记录出处与许可。
 */
import { mkdir, writeFile, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../../..')
const outDir = join(repoRoot, 'apps/game/public/assets/cc0')

export const CC0_TEXTURE_IDS = [
  'concrete_floor_worn_001',
  'asphalt_02',
  'concrete_wall_007',
  'blue_metal_plate',
  'wood_planks_grey',
]

async function exists(p) {
  try {
    await access(p, constants.F_OK)
    return true
  } catch {
    return false
  }
}

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Fetch failed ${res.status}: ${url}`)
  return res.json()
}

async function download(url, dest) {
  if (await exists(dest)) return false
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(dest, buf)
  return true
}

async function main() {
  await mkdir(outDir, { recursive: true })
  await mkdir(join(repoRoot, 'docs/licenses'), { recursive: true })

  const provenance = []
  for (const id of CC0_TEXTURE_IDS) {
    const info = await fetchJson(`https://api.polyhaven.com/info/${id}`)
    const files = await fetchJson(`https://api.polyhaven.com/files/${id}`)
    const maps = [
      ['albedo', files.Diffuse?.['1k']?.jpg?.url],
      ['normal', files.nor_gl?.['1k']?.jpg?.url],
      ['roughness', files.Rough?.['1k']?.jpg?.url],
    ]
    const localFiles = {}
    for (const [kind, url] of maps) {
      if (!url) throw new Error(`Missing 1k jpg map ${kind} for ${id}`)
      const filename = `${id}_${kind}_1k.jpg`
      const dest = join(outDir, filename)
      const downloaded = await download(url, dest)
      console.log(`${downloaded ? 'downloaded' : 'cached    '} ${filename}`)
      localFiles[kind] = `assets/cc0/${filename}`
    }
    const authors = Object.keys(info.authors ?? {})
    provenance.push({
      id,
      name: info.name ?? id,
      authors,
      sourcePageUrl: `https://polyhaven.com/a/${id}`,
      apiUrl: `https://api.polyhaven.com/info/${id}`,
      license: 'CC0-1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      licenseSnapshotFile: 'docs/licenses/CC0-1.0.txt',
      providerLicenseSnapshotFile: 'docs/licenses/polyhaven-license-snapshot.txt',
      files: localFiles,
    })
  }

  await writeFile(join(here, '../cc0-provenance.json'), JSON.stringify(provenance, null, 2) + '\n')
  console.log('Wrote cc0-provenance.json with', provenance.length, 'CC0 texture sets')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
