import { readFileSync } from 'node:fs'

import { expect, test } from '@playwright/test'

import { hasBuild, send, startApp, type Answer } from './support/app-server'

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

// One server with PRIVATE_HOSTS set, called by two names: `localhost` is listed, `127.0.0.1` is a public host.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

let app: Awaited<ReturnType<typeof startApp>>

test.beforeAll(async () => {
  app = await startApp({ PRIVATE_HOSTS: 'localhost' })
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
