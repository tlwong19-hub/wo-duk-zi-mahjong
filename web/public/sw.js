// Network-first for HTML navigation, cache-first for immutable hashed assets
const CACHE_NAME = 'wo-duk-zi-mahjong-v4.7.0'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll([
        './manifest.webmanifest',
        './favicon.svg',
        './apple-touch-icon.png',
        './landing-hero.jpg',
      ]),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // Never intercept API, WebSocket, or Service Worker script itself
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws' || url.pathname.endsWith('/sw.js')) {
    return
  }

  // Network-first for HTML / SPA navigation so deploys never serve stale index.html
  const isNav = req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')
  if (isNav) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
          }
          return res
        })
        .catch(() => caches.match(req).then((c) => c || caches.match('./index.html'))),
    )
    return
  }

  // Cache-first for immutable hashed assets, guarding against HTML fallback responses
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached
      return fetch(req)
        .then((res) => {
          const ct = (res.headers.get('content-type') || '').toLowerCase()
          const isAsset = /\.(js|mjs|css|wasm|png|jpg|jpeg|webp|svg|ico|woff2|mp3|json|webmanifest)$/i.test(url.pathname)
          if (res && res.status === 200 && !(isAsset && ct.includes('text/html'))) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
          }
          return res
        })
        .catch(() => new Response('', { status: 503, statusText: 'Offline' }))
    }),
  )
})
