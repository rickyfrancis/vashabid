// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { startWorker } from './test-support/worker-harness'

const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache, no-store, max-age=0, must-revalidate', vary: 'Sec-CH-Prefers-Color-Scheme', ...headers } })

/** A site that is online until `down` is set. */
function site(pages: Record<string, string>) {
  const state = { down: false, asked: [] as string[] }
  const network = async (request: Request) => {
    state.asked.push(new URL(request.url).pathname)
    if (state.down) throw new TypeError('Failed to fetch')
    const body = pages[new URL(request.url).pathname]
    return body === undefined ? new Response('no', { status: 404 }) : new URL(request.url).pathname.startsWith('/_next/') ? new Response(body, { headers: { vary: 'Sec-CH-Prefers-Color-Scheme' } }) : html(body)
  }
  return { network, state }
}

async function ready(pages: Record<string, string>) {
  const online = site(pages)
  const worker = startWorker(online.network)
  await worker.lifecycle('install')
  await worker.lifecycle('activate')
  return { ...worker, online: online.state }
}

describe('the service worker', () => {
  it('shows the offline page, in the language of the address, for a page that was not visited', async () => {
    const worker = await ready({})
    worker.online.down = true

    const english = await worker.fetchOf('/en/words')
    const bangla = await worker.fetchOf('/bn/words')

    expect(await english?.text()).toContain('/offline/en.html')
    expect(await bangla?.text()).toContain('/offline/bn.html')
  })

  it('reads a page that was visited offline, once the page has said who it is for', async () => {
    const worker = await ready({ '/en/words': 'the words page' })
    expect(await (await worker.fetchOf('/en/words'))?.text()).toBe('the words page')
    await worker.message({ account: 'a1', type: 'account', url: '/en/words' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/en/words'))?.text()).toBe('the words page')
  })

  it.each([
    '/api/users/me',
    '/admin',
    '/en/login',
    '/en/signup',
    '/en/reset-password',
    '/en/invitation',
    '/en/settings/data',
    '/en/exam/voice-samples/audio/3',
  ])('never keeps %s', async (address) => {
    const worker = await ready({ [address]: 'private' })
    await worker.fetchOf(address)
    await worker.message({ account: 'a1', type: 'account', url: address })
    worker.online.down = true

    expect(await (await worker.fetchOf(address))?.text()).not.toBe('private')
  })

  it('never keeps a page whose answer holds a secret (no referrer)', async () => {
    const online = startWorker(() => html('secret', { 'referrer-policy': 'no-referrer' }))
    await online.lifecycle('install')
    await online.fetchOf('/en/somewhere')
    await online.message({ account: 'a1', type: 'account', url: '/en/somewhere' })

    expect([...online.caches.stores.keys()].some((name) => name.startsWith('vashabid-pages-') && online.caches.stores.get(name)!.entries.size > 0)).toBe(false)
  })

  it('leaves requests that are not a GET to the browser', async () => {
    const worker = await ready({ '/en/words': 'x' })
    expect(await worker.fetchOf('/en/words', { method: 'POST' })).toBeNull()
  })

  it('keeps nothing of one account for another: the pages go when the account changes', async () => {
    const worker = await ready({ '/en/progress': 'pages of A' })
    await worker.fetchOf('/en/progress')
    await worker.message({ account: 'a1', type: 'account', url: '/en/progress' })

    // Someone else signs in on this device, and the page says so.
    await worker.message({ account: 'b2', type: 'account', url: '/en/' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/en/progress'))?.text()).toContain('/offline/en.html')
  })

  it('keeps nothing after signing out', async () => {
    const worker = await ready({ '/en/progress': 'pages of A' })
    await worker.fetchOf('/en/progress')
    await worker.message({ account: 'a1', type: 'account', url: '/en/progress' })

    await worker.message({ account: 'none', type: 'account', url: '/en/login' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/en/progress'))?.text()).toContain('/offline/en.html')
  })

  it('keeps the files of the app, shared by accounts, and serves them offline', async () => {
    const worker = await ready({ '/_next/static/chunks/app.js': 'code' })
    await worker.fetchOf('/_next/static/chunks/app.js', { mode: 'no-cors' })
    await worker.message({ account: 'a1', type: 'account', url: '/en' })
    await worker.message({ account: 'b2', type: 'account', url: '/en' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/_next/static/chunks/app.js', { mode: 'no-cors' }))?.text()).toBe('code')
  })

  it('does not keep what another account was shown, if the page is for the next one', async () => {
    // A's page arrives while the page of B says who it is: the worker waits for the page that was shown.
    const worker = await ready({ '/en/progress': 'pages of A' })
    await worker.message({ account: 'b2', type: 'account', url: '/en/' })
    await worker.fetchOf('/en/progress')
    worker.online.down = true

    expect(await (await worker.fetchOf('/en/progress'))?.text()).toContain('/offline/en.html')
  })

  it('keeps a page the learner reached by a link of the app, which the browser did not load as a page', async () => {
    const worker = await ready({ '/en/progress': 'progress page' })
    await worker.message({ account: 'a1', type: 'account', url: '/en/progress' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/en/progress'))?.text()).toBe('progress page')
  })

  it('does not fetch a page of the addresses that are never kept, for its marker either', async () => {
    const worker = await ready({ '/en/login': 'login' })
    await worker.message({ account: 'a1', type: 'account', url: '/en/login' })

    expect(worker.online.asked).not.toContain('/en/login')
  })

  it('also keeps the files the page loaded before the worker took control, which the page names', async () => {
    const worker = await ready({ '/_next/static/chunks/early.js': 'early code', '/api/secret': 'no' })
    await worker.message({ account: 'a1', files: ['/_next/static/chunks/early.js', '/api/secret', 'https://elsewhere.test/_next/static/x.js'], type: 'account', url: '/en' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/_next/static/chunks/early.js', { mode: 'no-cors' }))?.text()).toBe('early code')
    expect(worker.online.asked).not.toContain('/api/secret')
  })

  it('tells the pages when the site can not be reached, and when it can again, whatever the browser thinks', async () => {
    const worker = await ready({ '/en/progress': 'progress' })
    await worker.fetchOf('/en/progress')
    expect(worker.clients.messages).toEqual([])

    worker.online.down = true
    await worker.fetchOf('/en/progress')
    expect(worker.clients.messages).toEqual([{ reachable: false, type: 'network' }])

    // Said once, not at every request.
    await worker.fetchOf('/en/progress')
    expect(worker.clients.messages).toHaveLength(1)

    worker.online.down = false
    await worker.fetchOf('/en/progress')
    expect(worker.clients.messages.at(-1)).toEqual({ reachable: true, type: 'network' })
  })

  it('answers a page that has just opened, and asks what the network is like now', async () => {
    const worker = await ready({})
    worker.online.down = true
    await worker.fetchOf('/en/words')
    worker.clients.messages.length = 0

    await worker.message({ account: 'a1', type: 'account', url: '/en/' })

    expect(worker.clients.messages).toContainEqual({ reachable: false, type: 'network' })
  })

  it('does not file a page that was fetched for one account under the next one', async () => {
    const pages: Record<string, string> = { '/en/progress': 'pages of A' }
    const worker = await ready(pages)
    await worker.message({ account: 'a1', type: 'account', url: '/en/' })
    // A's page arrives, and before it says whose it is, someone else has signed in and says so for the same address.
    await worker.fetchOf('/en/progress')
    pages['/en/progress'] = 'pages of B'
    await worker.message({ account: 'b2', type: 'account', url: '/en/progress' })
    worker.online.down = true

    expect(await (await worker.fetchOf('/en/progress'))?.text()).toBe('pages of B')
  })
})
