/*
 * The service worker of the installable app (#169). Hand-written, no framework.
 *
 * What it keeps: the offline pages, the hashed files of the app (shared by every account, for one build of it) and the
 * pages a learner has visited. Every page of the site says who it was rendered for (`AccountStamp`): a page is kept only
 * under that account, and every kept page goes when another account is rendered, nobody is signed in, or the session has
 * ended. The API, the admin area, everything that signs in or out, every address with a secret, every answer that is not
 * a page and every request but a GET are never kept.
 */
'use strict'

const BUILD = new URL(self.location.href).searchParams.get('build') || 'dev'
const STATIC = `vashabid-static-${BUILD}`
const META = 'vashabid-meta-v1'
const PAGES = 'vashabid-pages-'
const OFFLINE = ['/offline/en.html', '/offline/bn.html']
/** Whose pages are kept, until when, and which of them is the home the installed app starts at. */
const OWNER_KEY = '/__owner'
const BUILD_KEY = '/__build'
/** Next.js answers `Vary: Sec-CH-Prefers-Color-Scheme` and the like; the address says all that matters here. */
const VARY = { ignoreVary: true }
/** How long a page is waited for before the kept one is shown. */
const PATIENCE_MS = 4_000
/** A page reached by a link in the app is asked for once more for the cache, this often at most. */
const FRESH_MS = 10 * 60_000
const MOST_PAGES = 60
/**
 * Every page an account can start at: the regular home, and the home of an exam under /exams. The server states which
 * one is the account's (#213); this only checks that what it states is one of them.
 */
const HOME = /^\/(?:en|bn)(?:\/exams\/[a-z0-9-]+)?$/
/** An address of an exam from before #215: the study pages (#206), then everything else. */
const OLD_STUDY = /^(\/(?:en|bn))\/exam\/practise\/writing\/study(?:(\/how)(?=\/|$)|\/(?=[^/])|(?=$))/
const OLD_EXAM = /^(\/(?:en|bn))\/exam(\/lid)?(?=\/|$)/

/** Whether the site answers. The browser's own idea of "online" is wrong on a weak or captive network. */
let reachable = true

async function reach(value) {
  if (value === reachable) return
  reachable = value
  for (const client of await self.clients.matchAll()) client.postMessage({ reachable, type: 'network' })
}

/** When each kept page was last filed, since the worker started. */
const filed = new Map()
/** Counts the changes of account: an answer asked for before one may not bring the earlier account back. */
let changes = 0
/** Counts the changes of the start page, likewise for an answer asked for before one. */
let homeChanges = 0
/** What had changed when an answer was asked for. */
const askedNow = () => ({ account: changes, home: homeChanges })
let chain = Promise.resolve()

/** Every change of what is kept, one after the other. A change that fails holds up none. */
function inTurn(work) {
  const done = chain.then(work)
  chain = done.catch(() => {})
  return done
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(OFFLINE)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('vashabid-') && !name.startsWith(PAGES) && name !== STATIC && name !== META) await caches.delete(name)
      }
      // The pages of an earlier build name files that are gone.
      const meta = await caches.open(META)
      const before = await meta.match(BUILD_KEY)
      if (before && (await before.text()) !== BUILD) await inTurn(forgetPages)
      await meta.put(BUILD_KEY, new Response(BUILD))
      await inTurn(expire)
      await self.registration.navigationPreload?.enable()
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type === 'skip-waiting') return void self.skipWaiting()
  if (data.type !== 'account') return
  if (event.source) event.source.postMessage({ reachable, type: 'network' })
  event.waitUntil(Promise.all([heard(String(data.account), data.url, startPage(data.home)), keepFiles(data.files || [])]))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate') return void event.respondWith(page(event, url))
  if (url.pathname.startsWith('/_next/static/')) return void event.respondWith(file(request))
  if (url.pathname.startsWith('/icons/')) event.respondWith(icon(request))
})

/** `{account, until}` of the kept pages, with `home`, the account's start page; `account` is `none` after it ended. */
async function owner() {
  const found = await (await caches.open(META)).match(OWNER_KEY)
  return found ? found.json() : { account: 'none', until: 0 }
}

async function setOwner(value) {
  await (await caches.open(META)).put(OWNER_KEY, new Response(JSON.stringify(value)))
}

async function forgetPages() {
  changes += 1
  filed.clear()
  for (const name of await caches.keys()) if (name.startsWith(PAGES)) await caches.delete(name)
  await setOwner({ account: 'none', until: 0 })
}

/** The session of the kept pages may have ended while nothing told the worker. */
async function expire() {
  const { account, until } = await owner()
  if (account !== 'none' && Date.now() >= until) await forgetPages()
}

/** The address of today for one from before #215, which the server moves on; offline, only this worker can. */
function moved(url) {
  const pathname = url.pathname
    .replace(OLD_STUDY, (all, language, how) => `${language}/exams/dtz-b1/practise/learning/writing${how || (all.endsWith('/') ? '/letters/' : '')}`)
    .replace(OLD_EXAM, (_, language, lid) => `${language}/exams/${lid ? 'lid' : 'dtz-b1'}`)
  return pathname === url.pathname ? url : new URL(pathname + url.search, url.origin)
}

/** A stated start page, or nothing when it is not one. */
function startPage(address) {
  return typeof address === 'string' && HOME.test(address) ? address : undefined
}

/** What the page says of itself, in the head the server rendered. */
function stampOf(html) {
  const found = /<meta name="vb-account" content="([\w-]+)" data-until="(\d*)"(?: data-home="([^"]*)")?/.exec(html)
  return found && { account: found[1], home: startPage(found[3]), until: Number(found[2]) }
}

/** An answer that may be read for its stamp: a page, and no address with a secret in it. */
function isPage(response) {
  return response.status === 200 && (response.headers.get('content-type') || '').startsWith('text/html') && response.headers.get('referrer-policy') !== 'no-referrer'
}

/**
 * Takes a page that the network answered, asked for after the changes counted in `asked`. It is filed under the account it
 * was rendered for, and only when that is the account of the kept pages, or becomes it now.
 */
async function fileUnder(asOf, response, asked) {
  // A tab from before the move still names its page by the old address.
  const url = moved(asOf)
  const stamp = stampOf(await response.clone().text())
  if (!stamp) return
  const isFiled = await inTurn(async () => {
    const current = await owner()
    if (stamp.account !== current.account) {
      if (asked.account !== changes) return
      await forgetPages()
    }
    if (stamp.account === 'none' || Date.now() >= stamp.until) return
    const before = (await owner()).home
    const home = stamp.home && asked.home === homeChanges ? stamp.home : before
    if (home !== before) homeChanges += 1
    if (isNeverKept(url)) return setOwner({ account: stamp.account, home, until: stamp.until })
    const address = url.pathname + url.search
    await setOwner({ account: stamp.account, home, until: stamp.until })
    const cache = await caches.open(PAGES + stamp.account)
    await cache.put(address, response)
    filed.set(address, Date.now())
    const kept = await cache.keys()
    for (const old of kept.slice(0, Math.max(0, kept.length - MOST_PAGES))) await cache.delete(old)
    return true
  })
  if (isFiled) await keepHome()
}

/** No room left, or the body broke off: the page is shown all the same, and nothing is kept of it. */
const keep = (url, response, asked) => (isPage(response) ? fileUnder(url, response, asked).catch(() => {}) : Promise.resolve())

/** Files the page loaded before the worker had control of it: the hashed files of the app only, fetched once more. */
async function keepFiles(addresses) {
  const cache = await caches.open(STATIC)
  for (const address of addresses) {
    const url = new URL(address, self.location.origin)
    if (url.origin !== self.location.origin || !url.pathname.startsWith('/_next/static/') || (await cache.match(url.href, VARY))) continue
    const response = await fetch(url.href).catch(() => null)
    if (response && response.status === 200) await cache.put(url.href, response).catch(() => {})
  }
}

/**
 * The page says who it was shown to, after a load or a step within the app. Nobody: every kept page goes, as after
 * signing out. Somebody: the page is asked for once more when it is not kept, and its own stamp decides.
 */
async function heard(account, address, home) {
  await inTurn(expire)
  if (account === 'none') return inTurn(forgetPages)
  // Another account than the kept pages': they go at once, before anything is asked for, which may fail.
  const current = (await owner()).account
  if (current !== account) await inTurn(forgetPages)
  else if (home) await chose(account, home)
  if (!address) return
  const url = moved(new URL(address, self.location.origin))
  if (url.origin !== self.location.origin || isNeverKept(url)) return
  await chain
  const isKept = (await owner()).account === account && Date.now() - (filed.get(url.pathname + url.search) ?? -FRESH_MS) < FRESH_MS
  if (!isKept) await fetchAndKeep(url)
}

async function fetchAndKeep(url) {
  const asked = askedNow()
  const response = await fetch(url.href, { credentials: 'same-origin', headers: { accept: 'text/html' } }).catch(() => null)
  if (response) await keep(url, response, asked)
}

/** The page states the account's start page, which the learner may just have chosen. */
async function chose(account, home) {
  await inTurn(async () => {
    const current = await owner()
    if (current.account !== account || current.home === home) return
    homeChanges += 1
    await setOwner({ ...current, home })
  })
  await keepHome()
}

/** The start page is fetched whenever it is not kept, so that the installed app opens there offline too. */
async function keepHome() {
  await chain
  const { account, home } = await owner()
  if (account === 'none' || !home) return
  if (await (await caches.open(PAGES + account)).match(home, VARY)) return
  await fetchAndKeep(new URL(home, self.location.origin))
}

/** Whether the site answers at all: a navigation also fails when it is given up, which says nothing of the site. */
async function answers() {
  return fetch('/manifest.webmanifest', { cache: 'no-store', method: 'HEAD' }).then(() => true, () => false)
}

/** The kept page for an address, or nothing: a storage that fails never fails the answer. */
async function keptPage(url) {
  return readKept(url).catch(() => undefined)
}

async function readKept(url) {
  await inTurn(expire)
  const { account, home } = await owner()
  if (account === 'none') return undefined
  // The installed app starts at `/start`, which the server leads to the start page of the account: offline, the stated one.
  const kept = await caches.open(PAGES + account)
  if (url.pathname === '/start') return home && (await kept.match(home, VARY)) ? Response.redirect(new URL(home, self.location.origin).href, 302) : undefined
  if (isNeverKept(url)) return undefined
  const now = moved(url)
  if (now === url) return kept.match(url.pathname + url.search, VARY)
  return (await kept.match(now.pathname + now.search, VARY)) ? Response.redirect(now.href, 302) : undefined
}

async function offlinePage(url) {
  const chosen = (await self.cookieStore?.get('NEXT_LOCALE'))?.value
  const isBangla = chosen === 'bn' || (chosen !== 'en' && /^\/bn(\/|$)/.test(url.pathname))
  return (await caches.match(OFFLINE[isBangla ? 1 : 0], VARY).catch(() => undefined)) || Response.error()
}

/** The network first. When it takes too long and the page is kept, the kept one; what comes later is filed all the same. */
async function page(event, url) {
  const asked = askedNow()
  const network = (async () => (await event.preloadResponse) || fetch(event.request))()
  const settled = network.then(
    async (response) => {
      await reach(true)
      return response
    },
    async () => {
      if (!(await answers())) await reach(false)
      return null
    },
  )
  // The copy is taken before the body is read by the page.
  event.waitUntil(settled.then((response) => response && keep(url, response.clone(), asked)))
  let timer
  const tooLong = new Promise((resolve) => (timer = setTimeout(resolve, PATIENCE_MS)))
  const first = await Promise.race([settled, tooLong.then(() => keptPage(url)).then((kept) => kept || settled)])
  clearTimeout(timer)
  return first || (await keptPage(url)) || offlinePage(url)
}

/** The API, the admin area, the pages that sign in or hold a secret (#107), and the files of the learner's data and voice. */
const NEVER_KEPT = new RegExp(
  '^/(?:api|admin)(?:/|$)|^/start$|^/(?:en|bn)/(?:login|signup|forgot-password|reset-password|confirm-address|invitation|weekly-email|settings/data|exams/dtz-b1/voice-samples/audio)(?:/|$)',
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
  if (response.status === 200) await cache.put(request, response.clone()).catch(() => {})
  return response
}

/** An icon keeps its address when the mark changes: the network first. */
async function icon(request) {
  const cache = await caches.open(STATIC)
  try {
    const response = await fetch(request)
    if (response.status === 200) await cache.put(request, response.clone()).catch(() => {})
    return response
  } catch (error) {
    const kept = await cache.match(request, VARY)
    if (kept) return kept
    throw error
  }
}
