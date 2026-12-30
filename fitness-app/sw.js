// Offline support for the demo copy. It only ever controls pages inside this folder.
// Pages go to the network first and fall back to the saved copy; the built files
// have their contents in their names, so the saved copies never go stale.
const CACHE = 'pt-demo-FY22TPQKZVHOM3KF'
const FILES = ["index.html","manifest.webmanifest","favicon.svg","apple-touch-icon.png","pwa-192.png","pwa-512.png","assets/app-FY22TPQK.js","assets/Progress-4MGENGVP.js","assets/chunk-UMXXQPMM.js","assets/app-ZVHOM3KF.css"]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pt-demo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('index.html')))
    return
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)))
})
