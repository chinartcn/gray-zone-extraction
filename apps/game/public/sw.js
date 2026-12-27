/* 灰区突围本地资源缓存 Service Worker
 * - 构建产物（带内容 hash 的 JS/CSS）与模型/贴图等大文件：Cache First，命中本地缓存后刷新不再向 GitHub 下载
 * - 页面 HTML 与清单 JSON：Network First，失败回退缓存，保证发新版能更新且支持离线打开
 */
const CACHE_NAME = 'gz-static-v1'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.add('./').catch(() => undefined)),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // 页面导航：优先网络（拿到最新 hash 入口），失败回退缓存
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const clone = res.clone()
          caches.open(CACHE_NAME).then((c) => c.put('./', clone)).catch(() => undefined)
        }
        return res
      }).catch(async () => {
        return (await caches.match(req)) || (await caches.match('./')) || Response.error()
      }),
    )
    return
  }

  if (!url.pathname.includes('/assets/')) return

  // 静态大文件：Cache First（hash 文件名或固定资源内容，天然免疫旧缓存）
  if (/\.(js|css|glb|jpg|jpeg|png|webp|wasm)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const hit = await cache.match(req)
        if (hit) return hit
        const res = await fetch(req)
        if (res && res.ok) cache.put(req, res.clone()).catch(() => undefined)
        return res
      }),
    )
    return
  }

  // 清单/碰撞 JSON：Network First 回退缓存
  if (/\.json$/i.test(url.pathname)) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const clone = res.clone()
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => undefined)
        }
        return res
      }).catch(() => caches.match(req)),
    )
  }
})
