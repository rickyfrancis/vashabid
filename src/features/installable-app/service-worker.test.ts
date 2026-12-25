// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { examKeys, exams } from '@/features/exams/registry'
import { FakeCaches, startWorker } from './test-support/worker-harness'

/** The clock of the harness starts here. */
const NOW = Date.UTC(2027, 0, 10)
const DAY = 24 * 60 * 60_000

interface Page {
  account?: null | string
  body: string
  home?: string
  until?: number
}

/** A page of the site as the server renders it: it says who it was rendered for (`AccountStamp`). */
const rendered = ({ account = 'a1', body, home = '/en/exams/dtz-b1', until = NOW + 30 * DAY }: Page, headers: Record<string, string> = {}) =>
  new Response(`<html><head>${account === null ? '' : `<meta name="vb-account" content="${account}" data-until="${account === 'none' ? '' : until}" data-home="${home}"/>`}</head><body>${body}</body></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache, no-store, max-age=0, must-revalidate', vary: 'Sec-CH-Prefers-Color-Scheme', ...headers },
  })

/** A site that is online until `down` is set, and that answers nothing while `hangs`. */
function site(pages: Record<string, Page>) {
  const state = { asked: [] as string[], down: false, hangs: false, release: () => {} }
  const network = async (request: Request) => {
    const { pathname, origin } = new URL(request.url)
    if (origin !== 'http://app.test') throw new Error(`asked for ${request.url}`)
    state.asked.push(`${request.method} ${pathname}`)
    if (state.down) throw new TypeError('Failed to fetch')
    if (state.hangs) await new Promise<void>((resolve) => (state.release = resolve))
    if (pathname.startsWith('/_next/') || pathname.startsWith('/icons/')) return new Response(pages[pathname]?.body ?? 'file', { headers: { vary: 'Sec-CH-Prefers-Color-Scheme' } })
    return pages[pathname] ? rendered(pages[pathname]) : new Response('no', { status: 404 })
  }
  return { network, state }
}

async function ready(pages: Record<string, Page>, options: Parameters<typeof startWorker>[1] = {}) {
  const online = site(pages)
  const worker = startWorker(online.network, options)
  await worker.lifecycle('install')
  await worker.lifecycle('activate')
  const visit = async (url: string) => (await worker.fetchOf(url))?.text()
  /** What is read without a connection: the body of the page, or the offline page. */
  const offline = async (url: string) => {
    online.state.down = true
    const text = await visit(url)
    online.state.down = false
    return text?.includes('/offline/') ? 'offline page' : text?.replace(/^.*<body>|<\/body>.*$/g, '')
  }
  const says = (account: string, url: string) => worker.message({ account, files: [], type: 'account', url })
  const asked = (path: string) => online.state.asked.filter((each) => each === `GET ${path}`).length
  return { ...worker, asked, offline, online: online.state, pages, says, visit }
}

const held = (caches: FakeCaches) => [...caches.stores].filter(([name]) => name.startsWith('vashabid-pages-')).flatMap(([, store]) => [...store.entries.keys()].map((url) => new URL(url).pathname))

describe('the service worker: reading offline', () => {
  it('shows the offline page for a page that was not visited, in the language of the locale cookie, else of the address', async () => {
    const byPath = await ready({})
    expect(await byPath.offline('/en/words')).toBe('offline page')
    byPath.online.down = true
    expect(await byPath.visit('/bn/words')).toContain('/offline/bn.html')
    expect(await byPath.visit('/bn')).toContain('/offline/bn.html')
    expect(await byPath.visit('/bnx')).toContain('/offline/en.html')

    const byCookie = await ready({}, { locale: 'bn' })
    byCookie.online.down = true
    expect(await byCookie.visit('/en/words')).toContain('/offline/bn.html')
  })

  it('reads a page that was visited, from the navigation itself: nothing is asked for a second time', async () => {
    const worker = await ready({ '/en/words': { body: 'the words page' } })
    await worker.visit('/en/words')
    await worker.says('a1', '/en/words')

    expect(worker.asked('/en/words')).toBe(1)
    expect(await worker.offline('/en/words')).toBe('the words page')
  })

  it('asks once for a page the app opened by a link, and not again for ten minutes', async () => {
    const worker = await ready({ '/en/progress': { body: 'progress' } })
    await worker.says('a1', '/en/progress')
    await worker.says('a1', '/en/progress')
    expect(worker.asked('/en/progress')).toBe(1)

    await worker.pass(11 * 60_000)
    await worker.says('a1', '/en/progress')
    expect(worker.asked('/en/progress')).toBe(2)
    expect(await worker.offline('/en/progress')).toBe('progress')
  })

  it.each(['/api/users/me', '/admin', '/en/login', '/en/signup', '/en/reset-password', '/en/invitation', '/en/settings/data', '/en/exams/dtz-b1/voice-samples/audio/3'])('never keeps %s', async (address) => {
    const worker = await ready({ [address]: { body: 'private' } })
    await worker.visit(address)
    await worker.says('a1', address)

    expect(held(worker.caches)).toEqual([])
  })

  it('never keeps a page whose answer holds a secret, nor one that does not say who it is for', async () => {
    const secret = startWorker(() => rendered({ body: 'secret' }, { 'referrer-policy': 'no-referrer' }))
    await secret.fetchOf('/en/somewhere')
    const unsigned = await ready({ '/en/words': { account: null, body: 'whose?' } })
    await unsigned.visit('/en/words')

    expect([...held(secret.caches), ...held(unsigned.caches)]).toEqual([])
  })

  it('leaves requests that are not a GET to the browser', async () => {
    const worker = await ready({ '/en/words': { body: 'x' } })
    expect(await worker.fetchOf('/en/words', { method: 'POST' })).toBeNull()
  })

  it('fetches only addresses of this site for a page it is told of', async () => {
    const worker = await ready({})
    await worker.says('a1', 'https://elsewhere.test/en/progress')
    await worker.says('a1', '//elsewhere.test/en/progress')

    expect(worker.online.asked.filter((each) => each.includes('progress'))).toEqual([])
  })
})

describe('the service worker: one account never gets the pages of another', () => {
  it('files a page only under the account it was rendered for, whatever the page that reports it says', async () => {
    const worker = await ready({ '/en/progress': { account: 'b2', body: 'pages of B' } })
    // A tab that still names A, after B has signed in: the server renders for B.
    await worker.says('a1', '/en/progress')
    await worker.says('a1', '/en/progress')

    expect([...worker.caches.stores.keys()].filter((name) => name.startsWith('vashabid-pages-'))).toEqual(['vashabid-pages-b2'])
  })

  it('drops the pages when another account is rendered, and when nobody is signed in', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A' }, '/en/words': { account: 'b2', body: 'pages of B' } })
    await worker.visit('/en/progress')
    await worker.visit('/en/words')
    expect(await worker.offline('/en/progress')).toBe('offline page')

    worker.pages['/en/login'] = { account: 'none', body: 'login' }
    await worker.visit('/en/login')
    expect(held(worker.caches)).toEqual([])
  })

  it('drops the pages when the page says that nobody is signed in any more, as after signing out in the app', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A' } })
    await worker.visit('/en/progress')
    await worker.says('none', '/en/login')

    expect(held(worker.caches)).toEqual([])
    expect(await worker.offline('/en/progress')).toBe('offline page')
  })

  it('does not file an answer that was on its way while the account changed', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A' }, '/en/words': { body: 'words of A' } })
    await worker.visit('/en/words')
    worker.online.hangs = true
    const late = worker.fetchOf('/en/progress')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await worker.says('none', '/en/login')
    worker.online.release()
    await late

    expect(held(worker.caches)).toEqual([])
  })

  it('reads no page after the session has ended, and deletes them', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A', until: NOW + DAY } })
    await worker.visit('/en/progress')
    await worker.pass(DAY + 1)

    expect(await worker.offline('/en/progress')).toBe('offline page')
    expect(held(worker.caches)).toEqual([])
  })

  it('deletes the pages of an ended session when it starts, or hears from a page', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A', until: NOW + DAY } })
    await worker.visit('/en/progress')
    await worker.pass(DAY + 1)
    await worker.says('a1', '/en/login')

    expect(held(worker.caches)).toEqual([])
  })
})

describe('the service worker: a switch of account without a signed-out page in between', () => {
  it('drops the earlier account before it asks for the new one, so a failed request leaves nothing of it to read', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A' }, '/en/exams/dtz-b1': { body: 'home of A' } })
    await worker.visit('/en/progress')
    await worker.visit('/en/exams/dtz-b1')
    // B has set a password from a link on this device; the network is gone before the worker can ask for B's page.
    worker.online.down = true
    await worker.says('b2', '/en/exams/dtz-b1')

    expect(await worker.offline('/en/progress')).toBe('offline page')
    expect(await worker.offline('/start')).toBe('offline page')
  })

  it('does so too when the page it hears from is one it never keeps', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A' } })
    await worker.visit('/en/progress')
    await worker.says('b2', '/en/settings/data')

    expect(held(worker.caches)).toEqual([])
  })

  it('does not file a late page of the earlier account after the next one reported, while nothing was kept yet', async () => {
    const gates: Record<string, () => void> = {}
    const state = { down: false }
    const worker = startWorker(async (request: Request) => {
      if (state.down) throw new TypeError('Failed to fetch')
      const { pathname } = new URL(request.url)
      if (pathname === '/manifest.webmanifest') return new Response('')
      await new Promise<void>((resolve) => (gates[pathname] = resolve))
      // No start page stated: the worker would ask for it, and this network answers only what the test lets through.
      return pathname === '/en/exams/dtz-b1' ? rendered({ account: 'a1', body: 'home of A', home: '' }) : rendered({ account: 'b2', body: 'progress of B', home: '' })
    })
    await worker.lifecycle('install')
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
    // A's page is on its way, slowly; B has signed in and says so before it arrives.
    const late = worker.fetchOf('/en/exams/dtz-b1')
    await settle()
    const heard = worker.message({ account: 'b2', files: [], type: 'account', url: '/en/progress' })
    await settle()
    gates['/en/exams/dtz-b1']()
    await late
    await settle()
    gates['/en/progress']()
    await heard
    state.down = true

    expect(await (await worker.fetchOf('/en/exams/dtz-b1'))?.text()).not.toContain('home of A')
    expect((await worker.fetchOf('/start'))?.status).not.toBe(302)
  })

  it('shows the offline page, not a failure, when nothing can be written for want of room', async () => {
    const worker = await ready({ '/en/progress': { body: 'pages of A', until: NOW + DAY } })
    await worker.visit('/en/progress')
    worker.fill()
    await worker.pass(DAY + 1)

    expect(await worker.offline('/en/progress')).toBe('offline page')
  })
})

describe('the service worker: a poor connection', () => {
  it('serves the kept page when the site does not answer within four seconds, and keeps the answer that comes later', async () => {
    const worker = await ready({ '/en/progress': { body: 'yesterday' } })
    await worker.visit('/en/progress')
    worker.pages['/en/progress'] = { body: 'today' }
    worker.online.hangs = true
    const answer = worker.fetchOf('/en/progress', { early: true })
    await worker.pass(0)
    await worker.pass(4_100)
    const early = await Promise.race([answer.then((response) => response?.clone().text()), new Promise((resolve) => setTimeout(() => resolve('still waiting'), 50))])
    worker.online.release()

    expect(early).toContain('yesterday')
    await answer
    await worker.pass(0)
    expect(await worker.offline('/en/progress')).toBe('today')
  })

  it('waits for the network however long it takes when nothing is kept: a slow site is not offline', async () => {
    const worker = await ready({ '/en/progress': { body: 'slow but there', home: '' } })
    worker.online.hangs = true
    const answer = worker.fetchOf('/en/progress')
    await worker.pass(0)
    await worker.pass(30_000)
    worker.online.release()

    expect(await (await answer)?.text()).toContain('slow but there')
  })

  it('turns navigation preload on, and uses its answer', async () => {
    const worker = await ready({ '/en/progress': { body: 'from the network' } })
    const response = await worker.fetchOf('/en/progress', { preload: rendered({ body: 'preloaded' }) })

    expect(worker.preload.enabled).toBe(true)
    expect(await response?.text()).toContain('preloaded')
    expect(worker.asked('/en/progress')).toBe(0)
  })

  it('does not report the site as gone when a navigation is given up', async () => {
    const worker = startWorker((request) => {
      if (request.method === 'HEAD') return new Response('')
      throw new DOMException('The user aborted a request.', 'AbortError')
    })
    await worker.fetchOf('/en/progress')

    expect(worker.clients.messages).toEqual([])
  })

  it('serves the page even when there is no room to keep it', async () => {
    const worker = await ready({ '/en/progress': { body: 'progress' } })
    worker.fill()

    expect(await worker.visit('/en/progress')).toContain('progress')
    expect(await (await worker.fetchOf('/_next/static/a.js', { mode: 'no-cors' }))?.text()).toBe('file')
  })

  it('tells the pages when the site can not be reached, and when it can again', async () => {
    const worker = await ready({ '/en/progress': { body: 'progress' } })
    await worker.visit('/en/progress')
    worker.online.down = true
    await worker.visit('/en/progress')
    await worker.visit('/en/progress')
    worker.online.down = false
    await worker.visit('/en/progress')

    expect(worker.clients.messages).toEqual([{ reachable: false, type: 'network' }, { reachable: true, type: 'network' }])
  })
})

describe('the service worker: the start of the installed app', () => {
  it('opens the home of the account offline: the address it was told the pages have', async () => {
    const worker = await ready({ '/en/exams/dtz-b1': { body: 'Today' } })
    await worker.visit('/en/exams/dtz-b1')
    worker.online.down = true
    const launch = await worker.fetchOf('/start')

    expect(launch?.status).toBe(302)
    expect(launch?.headers.get('location')).toBe('http://app.test/en/exams/dtz-b1')
  })

  it.each([
    ...['en', 'bn'].flatMap((locale) => [`/${locale}`, ...examKeys.map((key) => `/${locale}${exams[key].home}`)]),
    // Where the exams will live (#212).
    '/en/exams/dtz-b1',
    '/bn/exams/lid',
  ])('takes %s for a start page when the server states it (#213)', async (home) => {
    const worker = await ready({ [home]: { body: 'start', home }, '/en/words': { body: 'words', home } })
    await worker.visit(home)
    await worker.visit('/en/words')
    worker.online.down = true

    expect((await worker.fetchOf('/start'))?.headers.get('location')).toBe(`http://app.test${home}`)
  })

  it('keeps to the stated start page when another exam is visited after it', async () => {
    const worker = await ready({ '/en/exams/dtz-b1': { body: 'DTZ' }, '/en/exams/lid': { body: 'LiD' } })
    await worker.visit('/en/exams/dtz-b1')
    await worker.visit('/en/exams/lid')

    expect(await worker.offline('/en/exams/lid')).toBe('LiD')
    worker.online.down = true
    expect((await worker.fetchOf('/start'))?.headers.get('location')).toBe('http://app.test/en/exams/dtz-b1')
  })

  it('uses a newly chosen start page offline, though it was never visited', async () => {
    const worker = await ready({ '/en/exams/dtz-b1': { body: 'DTZ' }, '/en/settings': { body: 'settings' }, '/en/exams/lid': { body: 'LiD', home: '/en/exams/lid' } })
    await worker.visit('/en/exams/dtz-b1')
    await worker.visit('/en/settings')

    await worker.message({ account: 'a1', files: [], home: '/en/exams/lid', type: 'account', url: '/en/settings' })

    expect(await worker.offline('/en/exams/lid')).toBe('LiD')
    worker.online.down = true
    expect((await worker.fetchOf('/start'))?.headers.get('location')).toBe('http://app.test/en/exams/lid')
  })

  const exam = { '/en/exams/dtz-b1': { body: 'DTZ' }, '/en/settings': { body: 'settings' }, '/en/exams/lid': { body: 'LiD', home: '/en/exams/lid' } }
  const startsAt = async (worker: Awaited<ReturnType<typeof ready>>) => {
    worker.online.down = true
    return (await worker.fetchOf('/start'))?.headers.get('location')
  }

  it('keeps the start page a later page states, chosen on another device (stamp first, then message)', async () => {
    const worker = await ready({ ...exam, '/en/words': { body: 'words', home: '/en/exams/lid' } })
    await worker.visit('/en/exams/dtz-b1')
    await worker.visit('/en/words')
    await worker.message({ account: 'a1', files: [], home: '/en/exams/lid', type: 'account', url: '/en/words' })

    expect(await startsAt(worker)).toBe('http://app.test/en/exams/lid')
  })

  it('asks again for a start page it could not fetch (fetch failed, then message)', async () => {
    const worker = await ready(exam)
    await worker.visit('/en/exams/dtz-b1')
    await worker.visit('/en/settings')
    const tells = () => worker.message({ account: 'a1', files: [], home: '/en/exams/lid', type: 'account', url: '/en/settings' })
    worker.online.down = true
    await tells()
    worker.online.down = false
    await tells()

    expect(await startsAt(worker)).toBe('http://app.test/en/exams/lid')
  })

  it('fetches the start page when the first page read was another (deep link first)', async () => {
    const worker = await ready({ ...exam, '/en/words': { body: 'words' } })
    await worker.visit('/en/words')

    expect(await startsAt(worker)).toBe('http://app.test/en/exams/dtz-b1')
  })

  it('does not let an answer asked for before a new choice put the old start page back', async () => {
    const worker = await ready({ ...exam, '/en/words': { body: 'words' } })
    await worker.visit('/en/exams/dtz-b1')
    await worker.visit('/en/settings')
    worker.online.hangs = true
    const late = worker.fetchOf('/en/words')
    await new Promise((resolve) => setTimeout(resolve, 0))
    worker.online.hangs = false
    const answerLate = worker.online.release
    await worker.message({ account: 'a1', files: [], home: '/en/exams/lid', type: 'account', url: '/en/settings' })
    answerLate()
    await late

    expect(await startsAt(worker)).toBe('http://app.test/en/exams/lid')
  })

  it('takes no stated address that is no start page', async () => {
    const worker = await ready({ '/en/words': { body: 'words', home: '/en/words' }, '/en/progress': { body: 'progress', home: 'https://elsewhere.test/en' } })
    await worker.visit('/en/words')
    await worker.visit('/en/progress')
    await worker.message({ account: 'a1', files: [], home: '/en/words', type: 'account', url: '/en/words' })

    expect(await worker.offline('/start')).toBe('offline page')
  })

  it('shows the offline page when the home was never read', async () => {
    const worker = await ready({ '/en/words': { body: 'words' } })
    await worker.visit('/en/words')

    expect(await worker.offline('/start')).toBe('offline page')
  })
})

describe('the service worker: what it keeps does not grow without end', () => {
  it('keeps the 60 newest pages of an account', async () => {
    const pages = Object.fromEntries(Array.from({ length: 62 }, (_, i) => [`/en/words/${i}`, { body: `word ${i}` }]))
    const worker = await ready(pages)
    for (const url of Object.keys(pages)) await worker.visit(url)

    expect(held(worker.caches)).toHaveLength(60)
    expect(held(worker.caches)).not.toContain('/en/words/0')
    expect(held(worker.caches)).toContain('/en/words/61')
  })

  it('keeps the files of one build, shared by accounts, and drops those and the pages of an earlier one', async () => {
    const old = await ready({ '/_next/static/chunks/a.js': { body: 'old code' }, '/en/progress': { body: 'old page' } })
    await old.fetchOf('/_next/static/chunks/a.js', { mode: 'no-cors' })
    await old.visit('/en/progress')
    await old.says('b2', '/en/login')
    old.online.down = true
    expect(await (await old.fetchOf('/_next/static/chunks/a.js', { mode: 'no-cors' }))?.text()).toBe('old code')
    old.online.down = false
    await old.visit('/en/progress')

    const next = await ready({}, { build: 'b2', caches: old.caches })

    expect([...next.caches.stores.keys()].filter((name) => name.startsWith('vashabid-static-'))).toEqual(['vashabid-static-b2'])
    expect(held(next.caches)).toEqual([])
  })

  it('asks the network for an icon first, and uses the kept one without it', async () => {
    const worker = await ready({ '/icons/icon-192.png': { body: 'first mark' } })
    await worker.fetchOf('/icons/icon-192.png', { mode: 'no-cors' })
    worker.pages['/icons/icon-192.png'] = { body: 'new mark' }
    expect(await (await worker.fetchOf('/icons/icon-192.png', { mode: 'no-cors' }))?.text()).toBe('new mark')

    worker.online.down = true
    expect(await (await worker.fetchOf('/icons/icon-192.png', { mode: 'no-cors' }))?.text()).toBe('new mark')
  })

  it('also keeps the files the page loaded before the worker took control, which the page names', async () => {
    const worker = await ready({ '/_next/static/chunks/early.js': { body: 'early code' } })
    await worker.message({ account: 'a1', files: ['/_next/static/chunks/early.js', '/api/secret', 'https://elsewhere.test/_next/static/x.js'], type: 'account', url: '/en/login' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/_next/static/chunks/early.js', { mode: 'no-cors' }))?.text()).toBe('early code')
    expect(worker.online.asked).not.toContain('GET /api/secret')
  })
})

describe('the service worker: the exams at their new addresses (#215)', () => {
  it.each(['/en/exams/dtz-b1/voice-samples/audio', '/bn/exams/dtz-b1/voice-samples/audio/3'])('never keeps %s', async (address) => {
    const worker = await ready({ [address]: { body: 'private' } })
    await worker.visit(address)
    await worker.says('a1', address)

    expect(held(worker.caches)).toEqual([])
  })

  /** Bookmarks and links in emails name the old addresses, and offline no server is there to move them on. */
  it.each([
    ['/en/exam', '/en/exams/dtz-b1'],
    ['/bn/exam/words?x=1', '/bn/exams/dtz-b1/words?x=1'],
    ['/en/exam/lid', '/en/exams/lid'],
    ['/en/exam/lid/cards', '/en/exams/lid/cards'],
  ])('offline, the old address %s leads to the kept page at %s', async (from, to) => {
    const { pathname, search } = new URL(to, 'http://app.test')
    const worker = await ready({ [pathname]: { body: 'kept', home: pathname } })
    await worker.visit(pathname + search)
    worker.online.down = true

    const answer = await worker.fetchOf(from)

    expect([answer?.status, answer?.headers.get('location')]).toEqual([302, `http://app.test${to}`])
  })

  it.each([
    ['/en/exam/practise/writing/study', '/en/exams/dtz-b1/practise/learning/writing'],
    ['/bn/exam/practise/writing/study/how', '/bn/exams/dtz-b1/practise/learning/writing/how'],
    ['/en/exam/practise/writing/study/beispiel-heizung', '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung'],
  ])('offline, the old study address %s leads to the kept page at %s', async (from, to) => {
    const worker = await ready({ [to]: { body: 'kept' } })
    await worker.visit(to)
    worker.online.down = true

    const answer = await worker.fetchOf(from)

    expect([answer?.status, answer?.headers.get('location')]).toEqual([302, `http://app.test${to}`])
  })

  it('files a page reported under its old address by a tab from before under the new one', async () => {
    const worker = await ready({ '/en/exams/dtz-b1/words': { body: 'words' }, '/en/exam/words': { body: 'words' } })
    await worker.says('a1', '/en/exam/words')

    expect(held(worker.caches)).toContain('/en/exams/dtz-b1/words')
    expect(held(worker.caches)).not.toContain('/en/exam/words')
    expect(worker.asked('/en/exam/words')).toBe(0)
  })

  it('offline, an old address whose new one is not kept shows the offline page', async () => {
    const worker = await ready({ '/en/exams/dtz-b1': { body: 'kept' } })
    await worker.visit('/en/exams/dtz-b1')

    expect(await worker.offline('/en/exam/results')).toBe('offline page')
  })

  it('takes no old address for a start page', async () => {
    const worker = await ready({ '/en/words': { body: 'words', home: '/en/exam' } })
    await worker.visit('/en/words')

    expect(await worker.offline('/start')).toBe('offline page')
    expect(worker.online.asked.filter((each) => each === 'GET /en/exam')).toEqual([])
  })
})
