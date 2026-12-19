/*
 * The service worker of the installable app (#169). Hand-written, no framework.
 *
 * What it keeps: the offline pages, the hashed files of the app (shared by every account) and the pages a learner has
 * visited. Pages are kept only for the account they were shown to: each account has a cache of its own, named by a marker
 * that the page sends (it can't be turned back into the account), and every page cache goes when the account changes or
 * ends. The API, the admin area, everything that signs in or out, every address with a secret, every answer that is
 * not a page and every request but a GET are never kept.
 */
'use strict'

const STATIC = 'vashabid-static-v1'
const META = 'vashabid-meta-v1'
const PAGES = 'vashabid-pages-'
const OFFLINE = ['/offline/en.html', '/offline/bn.html']
const MARKER_KEY = '/__marker'
/** Next.js answers `Vary: Sec-CH-Prefers-Color-Scheme` and the like; the address says all that matters here. */
const VARY = { ignoreVary: true }

/** Whether the last request to the site got an answer. The browser's own idea of "online" is wrong on a weak or captive network. */
let reachable = true

async function reach(value) {
  if (value === reachable) return
  reachable = value
  for (const client of await self.clients.matchAll()) client.postMessage({ reachable, type: 'network' })
}

/** A page that was fetched and waits for the page itself to say whose it is: by address. */
const waiting = new Map()

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(OFFLINE)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('vashabid-') && !name.startsWith(PAGES) && name !== STATIC && name !== META) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type === 'skip-waiting') return void self.skipWaiting()
  if (event.source && data.type === 'account') event.source.postMessage({ reachable, type: 'network' })
  if (data.type === 'account') event.waitUntil(Promise.all([setAccount(String(data.account), data.url), keepFiles(data.files || [])]))
  if (data.type === 'forget') event.waitUntil(forgetPages())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate') return void event.respondWith(page(request, url))
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) event.respondWith(file(request))
})

async function marker() {
  const found = await (await caches.open(META)).match(MARKER_KEY)
  return found ? await found.text() : null
}

async function pagesCache(name) {
  return caches.open(PAGES + name)
}

async function forgetPages() {
  waiting.clear()
  for (const name of await caches.keys()) if (name.startsWith(PAGES)) await caches.delete(name)
}

/** Files the page loaded before the worker had control of it: the hashed files of the app only, fetched once more. */
async function keepFiles(addresses) {
  const cache = await caches.open(STATIC)
  for (const address of addresses) {
    const url = new URL(address, self.location.origin)
    if (url.origin !== self.location.origin || !url.pathname.startsWith('/_next/static/') || (await cache.match(url.pathname, VARY))) continue
    const response = await fetch(url.pathname).catch(() => null)
    if (response && response.status === 200) await cache.put(url.pathname, response)
  }
}

/** The page says who it was shown to. Another account than before: nothing of the earlier one stays. */
async function setAccount(account, address) {
  const url = address ? new URL(address, self.location.origin) : null
  const meta = await caches.open(META)
  const changed = (await marker()) !== account
  // A page that waited while the account changed may be the earlier one's: it is asked for again instead.
  const held = changed ? undefined : waiting.get(address)
  if (changed) {
    await forgetPages()
    await meta.put(MARKER_KEY, new Response(account))
  }
  waiting.delete(address)
  if (!url || isNeverKept(url) || account === 'none') return
  if (held && isPage(held)) return void (await (await pagesCache(account)).put(address, held))
  // A page the app opened by a link was not loaded as a page by the browser: it is asked for once more, for the cache.
  const response = await fetch(address, { credentials: 'same-origin', headers: { accept: 'text/html' } }).catch(() => null)
  if (response && isPage(response) && (await marker()) === account) await (await pagesCache(account)).put(address, response)
}

/** An answer worth keeping for later: a page, and nobody's secret. */
function isPage(response) {
  return response.status === 200 && (response.headers.get('content-type') || '').startsWith('text/html') && response.headers.get('referrer-policy') !== 'no-referrer'
}

async function page(request, url) {
  try {
    const response = await fetch(request)
    await reach(true)
    if (isPage(response) && !isNeverKept(url)) waiting.set(url.pathname + url.search, response.clone())
    return response
  } catch {
    await reach(false)
    const account = await marker()
    const kept = account && !isNeverKept(url) ? await (await pagesCache(account)).match(url.pathname + url.search, VARY) : undefined
    return kept || (await caches.match(url.pathname.startsWith('/bn') ? OFFLINE[1] : OFFLINE[0], VARY)) || Response.error()
  }
}

/** The API, the admin area, the pages that sign in or hold a secret (#107), and the files of the learner's data and voice. */
const NEVER_KEPT = new RegExp(
  '^/(?:api|admin)(?:/|$)|^/(?:en|bn)/(?:login|signup|forgot-password|reset-password|confirm-address|invitation|weekly-email|settings/data|exam/voice-samples/audio)(?:/|$)',
)

/** The addresses that sign in, sign out, hold a secret or are no page of the learner. */
function isNeverKept(url) {
  return NEVER_KEPT.test(url.pathname)
}

async function file(request) {
  const cache = await caches.open(STATIC)
  const kept = await cache.match(request, VARY)
  if (kept) return kept
  const response = await fetch(request)
  if (response.status === 200) await cache.put(request, response.clone())
  return response
}
