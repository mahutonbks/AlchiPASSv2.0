// Garde l'application (jamais les données) pour qu'elle s'ouvre hors ligne, et affiche les notifications.
const ACCUEIL = new URL(self.registration.scope).pathname
const CACHE = `alchipass${ACCUEIL}`

/** Enregistre la page et les fichiers qu'elle utilise, puis retire ceux des versions précédentes. */
async function mettreEnCache(reponse) {
  const html = await reponse.clone().text()
  const fichiers = [...new Set([...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]).filter((f) => f.startsWith(ACCUEIL)))]
  const cache = await caches.open(CACHE)
  const manquants = []
  for (const f of fichiers) if (!(await cache.match(f))) manquants.push(f)
  await cache.addAll(manquants)
  await cache.put(ACCUEIL, reponse)
  for (const { url } of await cache.keys()) {
    const { pathname } = new URL(url)
    if (pathname !== ACCUEIL && !fichiers.includes(pathname)) await cache.delete(url)
  }
}

async function ouvrirPage(evenement) {
  try {
    const reponse = await fetch(evenement.request)
    if (reponse.ok) evenement.waitUntil(mettreEnCache(reponse.clone()))
    return reponse
  } catch (err) {
    const enCache = await caches.match(ACCUEIL)
    if (enCache) return enCache
    throw err
  }
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(fetch(ACCUEIL).then((r) => {
    if (!r.ok) throw new Error(`Installation impossible : ${r.status}`)
    return mettreEnCache(r)
  }))
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(ACCUEIL)) return
  if (e.request.mode === 'navigate') e.respondWith(ouvrirPage(e))
  else e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)))
})

self.addEventListener('push', (e) => {
  const { type, message } = e.data.json()
  e.waitUntil(self.registration.showNotification('AlchiPASS', {
    body: message, tag: type, icon: `${ACCUEIL}icone-192.png`, lang: 'fr',
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((fenetres) => {
    const ouverte = fenetres.find((f) => new URL(f.url).pathname.startsWith(ACCUEIL))
    return ouverte ? ouverte.focus() : self.clients.openWindow(ACCUEIL)
  }))
})
