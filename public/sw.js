// SideraDeck service worker: offline textures, star catalog and app shell. Hand-written (see docs/DECISIONS.md).
// Bump VERSION when cached asset formats change; old caches are deleted on activate.
const VERSION = 'v2'
const STATIC_CACHE = `sideradeck-static-${VERSION}`
const SHELL_CACHE = `sideradeck-shell-${VERSION}`

// Immutable, large, slow to re-download: cache-first.
const CACHE_FIRST = [/^\/textures\//, /^\/data\//, /^\/models\//, /^\/assets\//]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  // Never cache API calls (streaming answers, live NASA data) or cross-origin requests.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (CACHE_FIRST.some((re) => re.test(url.pathname))) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req)
        if (hit) return hit
        const res = await fetch(req)
        if (res.ok) cache.put(req, res.clone())
        return res
      }),
    )
    return
  }

  // App shell / navigations: network first so deploys show up, cache as the offline fallback.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(SHELL_CACHE).then((c) => c.put(req, res.clone()))
        return res
      })
      .catch(async () => (await caches.match(req)) ?? (await caches.match('/')) ?? Response.error()),
  )
})
