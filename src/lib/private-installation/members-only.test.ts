// @vitest-environment node
import { readdirSync } from 'node:fs'

import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const { isMember } = vi.hoisted(() => ({ isMember: vi.fn() }))
vi.mock('./member', async (original) => ({ ...(await original<object>()), isMember }))

import proxy from '../../../proxy'

/**
 * What a visitor of a site for members only may open, of everything under `app/(frontend)/[locale]` (#130). A page that
 * is not here is closed without anybody doing anything; whoever opens one has to write it down here too.
 */
const OPEN = [
  'confirm-address',
  'forgot-password',
  'invitation',
  'legal-notice',
  'login',
  'privacy',
  'reset-password',
  'terms',
  'weekly-email',
]

const FOLDER = 'app/(frontend)/[locale]'

/** Every address the folder answers, from its files, with something in the place of each parameter. */
const addresses = readdirSync(FOLDER, { recursive: true })
  .map(String)
  .filter((file) => /(?:^|\/)(?:page|route)\.tsx?$/.test(file))
  .map((file) => file.replace(/\/?(?:page|route)\.tsx?$/, '').replaceAll(/\[[^/]*\]/g, 'example'))
  .sort()

function ask(path: string, init: { headers?: Record<string, string>; method?: string } = {}) {
  return proxy(new NextRequest(`http://localhost:3000${path}`, init))
}
/** Whether the request goes on to the page. */
const passes = (response: Response) => response.headers.get('x-middleware-next') === '1' || response.headers.has('x-middleware-rewrite')

beforeEach(() => {
  isMember.mockReset().mockResolvedValue(false)
  vi.stubEnv('MEMBERS_ONLY', 'true')
})
afterEach(() => void vi.unstubAllEnvs())

describe('on a site for members only', () => {
  test('the open pages are there', () => {
    expect(addresses.length).toBeGreaterThan(25)
    expect(OPEN.filter((page) => !addresses.includes(page))).toEqual([])
  })

  for (const locale of ['en', 'bn']) {
    test.each(addresses)(`a visitor gets no further than they may: /${locale}/%s`, async (address) => {
      const path = `/${locale}/${address}`.replace(/\/$/, '')

      const page = await ask(`${path}?a=b`)
      const data = await ask(path, { headers: { rsc: '1' } })
      const action = await ask(path, { headers: { 'next-action': 'a1' }, method: 'POST' })
      const form = await ask(path, { method: 'POST' })

      if (OPEN.includes(address)) {
        expect([page, data, action, form].map(passes)).toEqual([true, true, true, true])
        return
      }
      expect([page, data, action, form].map(passes)).toEqual([false, false, false, false])
      // The learner's data and the sound of their samples are files to download, not pages to come back to.
      const offeredOn = /^(?:settings(?=\/data$)|exams\/dtz-b1\/voice-samples(?=\/audio))/.exec(address)?.[0]
      const back = offeredOn ? `/${locale}/${offeredOn}` : `${path}?a=b`
      const login = `http://localhost:3000/${locale}/login?next=${encodeURIComponent(back)}`
      expect([page.status, page.headers.get('location')]).toEqual([307, login])
      expect([data.status, form.status, action.status]).toEqual([307, 303, 401])
      expect(page.headers.get('cache-control')).toBe('private, no-store')
    })
  }

  test.each(addresses)('a member opens everything: /en/%s', async (address) => {
    isMember.mockResolvedValue(true)

    const path = `/en/${address}`.replace(/\/$/, '')
    expect(passes(await ask(path, { headers: { cookie: 'payload-token=a-session' } }))).toBe(true)
    expect(passes(await ask(path, { headers: { cookie: 'payload-token=a-session', 'next-action': 'a1' }, method: 'POST' }))).toBe(true)
    if (!OPEN.includes(address)) expect(isMember).toHaveBeenCalledWith('a-session')
  })

  test.each([
    '/en/no-such-page',
    '/api',
    '/en/words.rsc',
    '/en/words.segments/_tree.segment.rsc',
    '/en/words/a.b',
    '/en/login/words',
    '/en/words/login',
    '/en/login.words',
    '/en/Login',
    '/en/%6Cogin',
    '/x.y/words',
    '/x.y',
    '/api',
    '/api.x/words',
    '/admin.x/words',
    '/_next/words',
    '/_next/image/words',
    '/_next/data/build/en/words.json',
    '/gender-images/words',
    '/gender-images.x/words',
    '/favicon.ico/words',
  ])('anything that could be a page and is not known to be open is closed: %s', async (path) => {
    const requests: Parameters<typeof ask>[1][] = [{}, { headers: { rsc: '1' } }, { headers: { 'next-action': 'a1' }, method: 'POST' }, { method: 'OPTIONS' }]
    for (const request of requests) expect(passes(await ask(path, request))).toBe(false)
  })

  test('an address without a language first gets one', async () => {
    const response = await ask('/words?a=b')

    expect(passes(response)).toBe(false)
    expect(response.headers.get('location')).toBe('http://localhost:3000/en/words?a=b')
  })

  test('the home page needs no address to return to', async () => {
    expect((await ask('/bn')).headers.get('location')).toBe('http://localhost:3000/bn/login')
  })

  test.each([
    '/favicon.ico',
    // The installable app (#169): the browser asks for these without a session, also to look for a new version.
    '/sw.js',
    '/manifest.webmanifest',
    '/icons/icon-192.png',
    '/offline/en.html',
    '/offline/bn.html',
    '/_next/static/chunks/main.js',
    '/_next/image?url=%2Fapi%2Fmedia%2Ffile%2Fa.png&w=64&q=75',
    ...readdirSync('public/gender-images').map((file) => `/gender-images/${file}`),
    // They ask for a session themselves: the admin area, and the API's own route file.
    '/admin',
    '/admin/collections/words',
    '/api/words',
  ])('%s is no page of the learner and passes', async (path) => {
    expect(passes(await ask(path))).toBe(true)
  })

  test("the admin area on a public host stays the site's not-found page", async () => {
    vi.stubEnv('PRIVATE_HOSTS', 'admin.example.com')

    expect((await ask('/admin', { headers: { host: 'www.example.com' } })).status).toBe(404)
  })

  test('every answer tells search engines not to list it', async () => {
    for (const path of ['/en', '/en/login', '/words', '/admin', '/api/words', '/favicon.ico', '/_next/static/a.js', '/_next/image']) {
      expect((await ask(path)).headers.get('x-robots-tag'), path).toBe('noindex, nofollow')
    }
  })

  test('a database that does not answer shows nobody the page', async () => {
    isMember.mockRejectedValue(new Error('timeout'))

    await expect(ask('/en/words', { headers: { cookie: 'payload-token=a-session' } })).rejects.toThrow('timeout')
  })

  test('a server action that is refused tells the page so, and leads nowhere: the page may hold answers', async () => {
    const response = await ask('/bn/review', { headers: { 'next-action': 'a1' }, method: 'POST' })

    // Next.js makes an error of this in the page, with the body as its message, for this content type only.
    expect([response.headers.get('content-type'), await response.text()]).toEqual(['text/plain', 'session-ended'])
    expect(['location', 'x-action-redirect'].filter((name) => response.headers.has(name))).toEqual([])
  })
})

describe('without the setting', () => {
  test.each(addresses)('everybody opens everything, and nobody is asked: /en/%s', async (address) => {
    vi.stubEnv('MEMBERS_ONLY', '')

    const response = await ask(`/en/${address}`.replace(/\/$/, ''))

    expect(passes(response)).toBe(true)
    if (!['confirm-address', 'invitation', 'reset-password', 'weekly-email'].includes(address)) expect(response.headers.has('x-robots-tag')).toBe(false)
    expect(isMember).not.toHaveBeenCalled()
  })
})
