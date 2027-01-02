import { readFileSync } from 'node:fs'

import { expect, test, type Browser, type Page } from '@playwright/test'
import sharp from 'sharp'

import { emailEnv } from '../../src/features/account-links/test-support/env'
import { hasBuild, send, startApp, type Answer } from './support/app-server'
import { SITE_PAGES } from './support/site-pages'

/** Only an account with the exam feature has these pages (#133, #136, #139, #140, #149). */
const FOR_OTHERS = [
  // The design gallery (#168) is for admins only.
  'admin-design',
  'exams',
  'exams/dtz-b1',
  'exams/dtz-b1/day',
  'exams/dtz-b1/mock',
  'exams/dtz-b1/mock/1',
  'exams/dtz-b1/mock/1/speaking',
  'exams/dtz-b1/mock/1/speaking/1/record',
  'exams/dtz-b1/mock/forms/1/marks',
  'exams/dtz-b1/practise',
  'exams/dtz-b1/practise/dictation',
  'exams/dtz-b1/practise/dictation/1',
  'exams/dtz-b1/practise/learning',
  'exams/dtz-b1/practise/learning/writing',
  'exams/dtz-b1/practise/learning/writing/how',
  'exams/dtz-b1/practise/learning/writing/how/linking-words',
  'exams/dtz-b1/practise/learning/writing/letters/beispiel-heizung',
  'exams/dtz-b1/practise/listening/1',
  'exams/dtz-b1/practise/listening/attempt/1',
  'exams/dtz-b1/practise/reading/1',
  'exams/dtz-b1/practise/reading/attempt/1',
  'exams/dtz-b1/practise/sheets',
  'exams/dtz-b1/practise/sheets/1',
  'exams/dtz-b1/practise/sheets/prepare',
  'exams/dtz-b1/practise/speaking/1',
  'exams/dtz-b1/practise/speaking/1/record',
  'exams/dtz-b1/practise/writing/1',
  'exams/dtz-b1/results',
  'exams/dtz-b1/voice-samples',
  'exams/dtz-b1/words',
  'exams/dtz-b1/words/check',
  'exams/dtz-b1/words/wohnen',
  'exams/lid',
  'exams/lid/cards',
  'exams/lid/quiz/staat',
  'exams/lid/test/1',
  // Part of the new frame (#173): no page while that area is off, except for admins.
  'sign-out',
  // Each answers 404 (#166) and shows the page that says so.
].flatMap((page) => [`404 ${new URL(`/en/${page}`, 'http://localhost').pathname}`, `no page: ${page}`])

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

// One server with PRIVATE_HOSTS set, called by two names: `localhost` is listed, `127.0.0.1` is a public host.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

let app: Awaited<ReturnType<typeof startApp>>

test.beforeAll(async () => {
  // With email, as some pages exist only then. No mail server listens on that port.
  app = await startApp({ ...emailEnv(1), PRIVATE_HOSTS: 'localhost' })
})

test.afterAll(() => app?.stop())

const onPrivateHost = (headers: Record<string, string> = {}) => ({ ...headers, host: `localhost:${app.port}` })
const onPublicHost = (headers: Record<string, string> = {}) => ({ ...headers, host: `127.0.0.1:${app.port}` })

/** The headers of a signed-in admin, as a browser or a script would send them. */
async function signedIn() {
  const login = await send(app.port, '/api/users/login', {
    body: JSON.stringify(ADMIN),
    headers: onPrivateHost({ 'content-type': 'application/json' }),
    method: 'POST',
  })
  return { cookie: `payload-token=${JSON.parse(login.body).token}` }
}

/** A multipart upload to the media collection. */
function upload(name: string, file: Buffer, headers: Record<string, string>) {
  const boundary = 'private-hosts-spec'
  const part = (disposition: string) => `--${boundary}\r\nContent-Disposition: form-data; ${disposition}\r\n`
  return {
    body: Buffer.concat([
      Buffer.from(`${part('name="_payload"')}\r\n${JSON.stringify({ alt: 'A red field' })}\r\n`),
      Buffer.from(`${part(`name="file"; filename="${name}"`)}Content-Type: image/png\r\n\r\n`),
      file,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
    headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
    method: 'POST',
  }
}

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']

test.describe('the API', () => {
  test('works on a private host', async () => {
    const words = await send(app.port, '/api/words?limit=1', { headers: onPrivateHost() })
    expect(words.status).toBe(200)
    expect(JSON.parse(words.body).docs).toHaveLength(1)

    const login = await send(app.port, '/api/users/login', {
      body: JSON.stringify(ADMIN),
      headers: onPrivateHost({ 'content-type': 'application/json' }),
      method: 'POST',
    })
    expect(login.status).toBe(200)
  })

  test('is a plain 404 on a public host, whatever the method', async () => {
    for (const method of [...METHODS, 'PROPFIND', 'QUERY']) {
      for (const path of ['/api/words', '/api/users/login', '/api/media', '/api/no-such-thing']) {
        const answer = await send(app.port, path, { headers: onPublicHost(), method })
        expect({ method, path, status: answer.status }).toEqual({ method, path, status: 404 })
        expect(answer.body).toBe(method === 'HEAD' ? '' : 'Not Found')
      }
    }
  })

  test('is a plain 404 on a public host for requests with a body', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const answer = await send(app.port, '/api/users/login', {
        body: JSON.stringify(ADMIN),
        headers: onPublicHost({ 'content-type': 'application/json', 'x-payload-http-method-override': 'GET' }),
        method,
      })
      expect(answer).toMatchObject({ body: 'Not Found', status: 404 })
      expect(answer.headers['set-cookie']).toBeUndefined()
    }
  })

  test('tells an editor on a private host that a file over 10 MB is too large', async () => {
    const answer = await send(app.port, '/api/media', upload('large.png', Buffer.alloc(12 * 1024 * 1024), onPrivateHost(await signedIn())))

    expect(answer.status).toBe(400)
    expect(answer.body).toContain('5 MB')
  })

  test('is a plain 404 on a public host for a body over 10 MB', async () => {
    const answer = await send(app.port, '/api/media', upload('large.png', Buffer.alloc(12 * 1024 * 1024), onPublicHost(await signedIn())))

    expect(answer).toMatchObject({ body: 'Not Found', status: 404 })
  })
})

test.describe('the admin area', () => {
  test('works on a private host', async ({ page }) => {
    await page.goto(`http://localhost:${app.port}/admin/login`)
    await page.getByLabel('Email').fill(ADMIN.email)
    await page.getByLabel('Password').fill(ADMIN.password)
    await page.getByRole('button', { name: 'Login' }).click()
    await expect(page).toHaveURL(/\/admin$/)

    await page.goto(`http://localhost:${app.port}/admin/collections/words`)
    await expect(page.getByRole('heading', { name: 'Words' })).toBeVisible()
  })

  test("is the site's not-found page on a public host", async ({ context, page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('status of 404')) problems.push(message.text())
    })

    for (const path of ['/admin', '/admin/login', '/admin/collections/words/1']) {
      const response = await page.goto(`http://127.0.0.1:${app.port}${path}`)
      expect(response?.status()).toBe(404)
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
      await expect(page).toHaveURL(`http://127.0.0.1:${app.port}${path}`)
    }

    await context.addCookies([{ domain: '127.0.0.1', name: 'NEXT_LOCALE', path: '/', value: 'bn' }])
    await page.goto(`http://127.0.0.1:${app.port}/admin`)
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
    await page.getByRole('link', { name: 'হোমে ফিরুন' }).click()
    await expect(page).toHaveURL(`http://127.0.0.1:${app.port}/bn`)
    expect(problems).toEqual([])
  })

  test('is 404 on a public host, whatever the method', async () => {
    for (const method of [...METHODS, 'PROPFIND', 'QUERY']) {
      for (const path of ['/admin', '/admin/login']) {
        const answer = await send(app.port, path, { headers: onPublicHost(), method })
        expect({ method, path, status: answer.status }).toEqual({ method, path, status: 404 })
        expect(answer.headers.location).toBeUndefined()
        // Next.js has no page for either.
        if (method !== 'HEAD' && method !== 'OPTIONS') expect(answer.body).toContain('Page not found')
      }
    }
  })
})

// What each test below asks for is first shown to work on the private host, so that a 404 means "refused", not "wrong".
test.describe('no other way leads to them on a public host:', () => {
  // The site's own pages and Next.js's 404 don't have these.
  const PAYLOAD = /Payload|\(payload\)|"docs":|"errors":|Route not found/

  test('other spellings of the address', async () => {
    const build = readFileSync('.next/BUILD_ID', 'utf8')
    const spellings = (path: string) => [
      path,
      `${path}/`,
      `/${path}`,
      `//${path}`,
      `/\\${path.slice(1)}`,
      `/.${path}`,
      `/en/..${path}`,
      `/en/%2e%2e${path}`,
      `/bn/words/../..${path}`,
      `/_next/..${path}`,
      `/_next/%2E%2E${path}`,
      `/_next/static/../..${path}`,
      `/_next/data/${build}${path}.json`,
      `/_next/data/${build}/en${path}.json`,
      `/api/media/file/../../..${path}`,
      `/api/media/file/%2e%2e/%2e%2e/%2e%2e${path}`,
      `/api/media/file/..%2f..%2f..${path.replaceAll('/', '%2f')}`,
      `/en${path}`,
      `/bn${path}`,
      `/en/${path}`,
      `/x${path}`,
      path.toUpperCase(),
      path.replace('/a', '/A'),
      path.replace('/a', '/%61'),
      path.replace('/a', '/%2561'),
      `/%2f${path.slice(1)}`,
      `${path}%2f`,
      `${path}%00`,
      `${path};x`,
      `${path}?x=/en`,
      `${path}?_rsc=1`,
      `${path}.rsc`,
      `${path}.json`,
      `${path}.txt`,
      `${path}.segments/_tree.segment.rsc`,
      `${path}.segments/_full.segment.rsc`,
      `http://localhost:${app.port}${path}`,
      `http://127.0.0.1:${app.port}${path}`,
    ]
    const reached: string[] = []

    for (const path of ['/admin', '/admin/login', '/api/words', '/api/users/login']) {
      for (const spelling of spellings(path)) {
        // Where it leads, as a browser would follow it, but always to the same server and host.
        let next: string | undefined = spelling
        for (let step = 0; next && step < 4; step += 1) {
          const answer: Answer = await send(app.port, next, { headers: onPublicHost() })
          if (PAYLOAD.test(answer.body)) reached.push(`${spelling}: ${answer.status}`)
          const location: string | undefined = answer.headers.location as string | undefined
          next = location && location.startsWith('http') ? new URL(location).pathname : location
        }
      }
    }

    expect(reached).toEqual([])
    expect((await send(app.port, '/admin', { headers: onPrivateHost() })).body).toMatch(PAYLOAD)
    expect((await send(app.port, '/api/words', { headers: onPrivateHost() })).body).toMatch(PAYLOAD)
  })

  test("Next.js's own requests", async () => {
    const forms: Record<string, string>[] = [
      { rsc: '1' },
      { 'next-router-prefetch': '1', rsc: '1' },
      { 'next-router-segment-prefetch': '/_tree', rsc: '1' },
      { 'x-nextjs-data': '1' },
      { 'x-middleware-subrequest': 'proxy:proxy:proxy:proxy:proxy' },
      { 'x-middleware-invoke': '1', 'x-invoke-path': '/admin/login' },
      { 'x-matched-path': '/admin/login' },
      { 'x-middleware-next': '1' },
    ]

    const ask = async (headers: Record<string, string>) => {
      const answer = await send(app.port, '/admin/login', { headers })
      // Next.js first sends such a request to the address with its checksum.
      const again = answer.headers.location as string | undefined
      return again?.startsWith('/admin/login?_rsc') ? send(app.port, again, { headers }) : answer
    }

    for (const form of forms) {
      const open = await ask(onPrivateHost(form))
      const closed = await ask(onPublicHost(form))
      expect({ form, status: open.status }).toEqual({ form, status: 200 })
      expect({ form, status: closed.status }).toEqual({ form, status: 404 })
      expect(open.body).toMatch(PAYLOAD)
      expect(closed.body).not.toMatch(PAYLOAD)
    }
  })

  test('headers a visitor sends', async () => {
    const host = `localhost:${app.port}`
    const forwarded = {
      forwarded: `host=${host}`,
      origin: `http://${host}`,
      referer: `http://${host}/admin`,
      'x-forwarded-host': host,
      'x-forwarded-server': host,
      'x-host': host,
      'x-original-host': host,
      'x-original-url': '/admin',
      'x-rewrite-url': '/admin',
    }

    for (const path of ['/admin', '/api/words']) {
      expect((await send(app.port, path, { headers: onPublicHost(forwarded) })).status).toBe(404)
      expect((await send(app.port, path, { headers: onPrivateHost({ 'x-forwarded-host': 'www.example.com' }) })).status).toBe(200)
    }
    expect((await send(app.port, '/en', { headers: onPublicHost(forwarded) })).body).not.toMatch(PAYLOAD)
  })

  test("a signed-in admin's cookie", async () => {
    const cookie = await signedIn()

    for (const path of ['/admin', '/admin/collections/words', '/api/users', '/api/users/me']) {
      expect((await send(app.port, path, { headers: onPrivateHost(cookie) })).status).toBe(200)
      expect((await send(app.port, path, { headers: onPublicHost(cookie) })).status).toBe(404)
    }
  })

  test("the admin's server actions, posted to a page of the site", async () => {
    const manifest = JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8')) as {
      node: Record<string, { filename: string; workers: Record<string, unknown> }>
    }
    const ofTheAdmin = Object.entries(manifest.node).filter(([, { workers }]) =>
      Object.keys(workers).every((page) => page.startsWith('app/(payload)/')),
    )
    const [action] = ofTheAdmin.find(([, { filename }]) => filename === 'app/(payload)/layout.tsx') ?? []
    const cookie = await signedIn()
    const post = (path: string, id: string, headers: Record<string, string>) =>
      send(app.port, path, {
        body: JSON.stringify([{ args: { collectionSlug: 'scenarios', data: {}, path: 'slug', valueToSlugify: 'Ein Test' }, name: 'slugify' }]),
        headers: { ...headers, 'content-type': 'text/plain;charset=UTF-8', 'next-action': id },
        method: 'POST',
      })

    expect((await post('/admin', action ?? '', onPrivateHost(cookie))).body).toContain('ein-test')
    for (const [id] of ofTheAdmin) {
      for (const path of ['/en', '/en/admin', '/bn/words', '/admin']) {
        const answer = await post(path, id, onPublicHost(cookie))
        expect(answer.body).not.toContain('ein-test')
        expect(answer.headers['set-cookie'] ?? []).not.toContainEqual(expect.stringContaining('payload'))
        // Next.js's answer when the page it asked refuses; a page of the site when the address itself is refused.
        if (path === '/admin') expect(answer.status).toBe(404)
        else expect(answer.body).toBe('{}')
      }
    }
  })
})

test.describe('the setting', () => {
  test('is read when the app starts: the same build serves other hosts', async () => {
    const other = await startApp({ PRIVATE_HOSTS: '127.0.0.1' })
    const open = await startApp({ PRIVATE_HOSTS: '' })
    const statuses = async (port: number) => ({
      localhost: [
        (await send(port, '/admin/login', { headers: { host: `localhost:${port}` } })).status,
        (await send(port, '/api/words', { headers: { host: `localhost:${port}` } })).status,
      ],
      'the address': [
        (await send(port, '/admin/login', { headers: { host: `127.0.0.1:${port}` } })).status,
        (await send(port, '/api/words', { headers: { host: `127.0.0.1:${port}` } })).status,
      ],
    })

    try {
      expect(await statuses(app.port)).toEqual({ localhost: [200, 200], 'the address': [404, 404] })
      expect(await statuses(other.port)).toEqual({ localhost: [404, 404], 'the address': [200, 200] })
      expect(await statuses(open.port)).toEqual({ localhost: [200, 200], 'the address': [200, 200] })
    } finally {
      await Promise.all([other.stop(), open.stop()])
    }
  })

  test('stops the app at start when it names no host', async () => {
    for (const setting of [' ', ',', 'https://admin.example.com']) {
      const started = startApp({ PRIVATE_HOSTS: setting }).then((running) => running.stop())
      await expect(started).rejects.toThrow(/exit code [1-9]\d*[^]*PRIVATE_HOSTS is not valid/)
    }
  })
})

test('uploaded images load on both hosts, also through the image optimizer', async () => {
  const name = `private-hosts-${Date.now()}.png`
  const bytes = await sharp({ create: { background: '#c33', channels: 3, height: 64, width: 96 } }).png().toBuffer()
  const admin = onPrivateHost(await signedIn())
  const created = await send(app.port, '/api/media', upload(name, bytes, admin))
  expect(created.status).toBe(201)

  const optimized = (width: number) => `/_next/image?url=${encodeURIComponent(`/api/media/file/${name}`)}&w=${width}&q=75`

  try {
    for (const [headers, width] of [[onPrivateHost(), 64], [onPublicHost(), 96]] as const) {
      const image = await send(app.port, `/api/media/file/${name}`, { headers })
      expect(image).toMatchObject({ headers: { 'content-type': 'image/png' }, status: 200 })
      expect(image.body).toBe(bytes.toString('latin1'))

      // Another width on each host, so that neither answer comes from the optimizer's cache.
      const small = await send(app.port, optimized(width), { headers })
      expect(small).toMatchObject({ headers: { 'content-type': 'image/png', 'x-nextjs-cache': 'MISS' }, status: 200 })
    }

    const head = (headers: Record<string, string>) => send(app.port, `/api/media/file/${name}`, { headers, method: 'HEAD' })
    expect((await head(onPublicHost())).status).toBe((await head(onPrivateHost())).status)

    // Only the file: not what the API says about it, and no change to it.
    const id = JSON.parse(created.body).doc.id
    expect((await send(app.port, `/api/media/${id}`, { headers: onPublicHost() })).status).toBe(404)
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      expect((await send(app.port, `/api/media/file/${name}`, { headers: onPublicHost(), method })).status).toBe(404)
    }
    for (const path of ['/api/users/file/x.png', `/api/media/file/${name}/x`, `/api/media/file/${name}%2f..%2f..%2fusers`]) {
      expect((await send(app.port, path, { headers: onPublicHost() })).status).toBe(404)
    }
  } finally {
    const id = JSON.parse(created.body).doc.id
    expect((await send(app.port, `/api/media/${id}`, { headers: admin, method: 'DELETE' })).status).toBe(200)
  }
})

test.describe('on a public host', () => {
  /** Opens every page and returns what went wrong on the way, and what the browser asked the admin or the API for. */
  async function openEveryPage(page: Page) {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`))
    page.on('response', (response) => {
      const { pathname } = new URL(response.url())
      if (response.status() >= 400) problems.push(`${response.status()} ${pathname}`)
      if (/^\/(admin|api)(\/|$)/.test(pathname) && !pathname.startsWith('/api/media/file/')) problems.push(`asked for ${pathname}`)
    })

    for (const path of SITE_PAGES) {
      await page.goto(`/en/${path}`, { waitUntil: 'networkidle' })
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      if (await page.getByRole('heading', { name: 'Page not found' }).count()) problems.push(`no page: ${path}`)
    }
    return problems
  }

  async function publicPage(browser: Browser) {
    const context = await browser.newContext({ baseURL: `http://127.0.0.1:${app.port}` })
    return context.newPage()
  }

  test('a visitor can open every page and report a problem', async ({ browser }) => {
    // Every page takes most of `test.slow()`’s 90 s on a quiet machine, and more than that under load.
    test.setTimeout(180_000)
    const page = await publicPage(browser)
    expect(SITE_PAGES.length).toBeGreaterThan(20)
    expect(await openEveryPage(page)).toEqual(FOR_OTHERS)

    await page.goto('/en/words/der-mann')
    await page.getByTestId('feedback-disclosure').click()
    await page.getByRole('textbox', { name: 'What went wrong?' }).fill('The CEFR level looks too low for this entry.')
    await page.getByTestId('feedback-submit').click()
    await expect(page.getByTestId('feedback-success')).toBeVisible()
    await page.context().close()
  })

  test('a learner signs up, changes settings, reviews, reports a problem, signs out and in again, takes their data and leaves', async ({ browser }) => {
    // Every page takes most of `test.slow()`’s 90 s on a quiet machine, and more than that under load.
    test.setTimeout(180_000)
    const page = await publicPage(browser)
    const learner = { email: `public-host-${Date.now()}@example.com`, password: 'a-long-enough-password' }

    await page.goto('/en/signup')
    await page.getByRole('textbox', { name: 'Display name' }).fill('Public Learner')
    await page.getByRole('textbox', { name: 'Email' }).fill(learner.email)
    await page.getByLabel('Password').fill(learner.password)
    await page.getByTestId('signup-submit').click()
    await page.getByTestId('onboarding-submit').click()
    await expect(page).toHaveURL(/\/en$/)

    await page.goto('/en/settings')
    await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('1')
    await page.getByTestId('learning-options-save').click()
    await expect(page.getByTestId('learning-options-saved')).toBeVisible()

    await page.goto('/en/review')
    await page.getByRole('button', { name: 'Start review' }).click()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Good' }).click()
    await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()

    await page.goto('/en/grammar/articles')
    await page.getByTestId('feedback-disclosure').click()
    await page.getByRole('textbox', { name: 'What went wrong?' }).fill('The second example does not fit the rule.')
    await page.getByTestId('feedback-submit').click()
    await expect(page.getByTestId('feedback-success')).toBeVisible()

    expect(await openEveryPage(page)).toEqual(FOR_OTHERS)

    await page.goto('/en')
    await page.getByTestId('logout').click()
    await expect(page.getByTestId('account-signed-out')).toBeVisible()
    await page.goto('/en/login')
    await page.getByRole('textbox', { name: 'Email' }).fill(learner.email)
    await page.getByLabel('Password').fill(learner.password)
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('account-signed-in')).toBeVisible()

    expect(await (await page.request.get('/en/settings/data')).json()).toMatchObject({ account: { email: learner.email } })
    await page.goto('/en/settings')
    await page.getByLabel('Your password').fill(learner.password)
    await page.getByRole('checkbox', { name: 'I understand that my account and my data are deleted for good.' }).check()
    await page.getByRole('button', { name: 'Delete my account' }).click()
    await expect(page.getByTestId('account-deleted')).toBeVisible()
    await page.context().close()
  })

  test('signing in as an admin opens no admin area, there or on the private host', async ({ browser }) => {
    const page = await publicPage(browser)
    await page.goto('/en/login')
    await page.getByRole('textbox', { name: 'Email' }).fill(ADMIN.email)
    await page.getByLabel('Password').fill(ADMIN.password)
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('account-signed-in')).toBeVisible()

    expect((await page.goto('/admin'))?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    expect((await page.request.get('/api/users/me')).status()).toBe(404)

    // The cookie belongs to the public host alone.
    await page.goto(`http://localhost:${app.port}/admin`)
    await expect(page).toHaveURL(/\/admin\/login/)
    await page.context().close()
  })
})
