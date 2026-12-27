/**
 * 浏览器本地缓存引导：
 * 1. 注册同源 Service Worker（GitHub Pages 子路径下 scope 限定在 './'）。
 * 2. SW 就绪后，把本次会话已加载的入口 JS/CSS、模型 GLB、PBR 贴图、清单 JSON 写入 Cache Storage。
 *    这样即便是「第一次」访问后立刻刷新，大文件也直接从本地缓存命中，不再从 github.io 重新下载。
 */
export function setupLocalAssetCache(extraUrls: () => string[]): void {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator) || !('caches' in window)) return
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return

  const doRegister = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then(async (reg) => {
        await navigator.serviceWorker.ready
        const runWarm = () => { void warmLocalCache(extraUrls()) }
        // 等首屏资源加载空闲后再预热，避免抢占开局带宽
        setTimeout(runWarm, 800)
        // 当 SW 因版本更新接管页面时，不强制刷新用户当前页面
        void reg
      })
      .catch((err) => console.warn('Service Worker 注册失败:', err))
  }
  if (document.readyState === 'complete') doRegister()
  else window.addEventListener('load', doRegister, { once: true })
}

async function warmLocalCache(extra: string[]): Promise<void> {
  try {
    const urls = new Set<string>(['./', ...extra])
    // 入口 hash JS/CSS 也在本次会话加载完成，补进本地缓存
    for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
      if (e.name.startsWith(location.origin) && /\/assets\/[^/]+\.(js|css)$/.test(e.name)) {
        urls.add(e.name)
      }
    }
    const absUrls = [...urls].map((u) => new URL(u, location.href).href)
    const cache = await caches.open('gz-static-v1')
    let added = 0
    const pending: string[] = []
    for (const u of absUrls) {
      if (await cache.match(u)) continue
      pending.push(u)
    }
    const concurrency = 6
    let cursor = 0
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (cursor < pending.length) {
        const u = pending[cursor++]!
        try {
          const res = await fetch(u, { credentials: 'same-origin' })
          if (res.ok) {
            await cache.put(u, res)
            added++
          }
        } catch {
          // 单个资源失败不影响其余资源缓存
        }
      }
    }))
    if (added > 0) console.info(`[gray-zone] 已缓存 ${added} 个静态资源到本地，刷新将从本地加载`)
  } catch (err) {
    console.warn('本地缓存预热失败:', err)
  }
}
