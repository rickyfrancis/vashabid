import { createHash } from 'node:crypto'
import { readdirSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'

import { expect, test, type Browser, type Page } from '@playwright/test'
import sharp from 'sharp'

import { emailEnv } from '../../src/features/account-links/test-support/env'
import { hasBuild, send, startApp, type Answer } from './support/app-server'
import { policyErrors } from './support/policy-errors'
import { SITE_PAGES } from './support/site-pages'

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

// The production build: in development the policy also allows what React's error messages need.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

let app: Awaited<ReturnType<typeof startApp>>

test.beforeAll(async () => {
  // `localhost` may use the admin area and the API, `127.0.0.1` is a public host.
  // With email, as some pages exist only then. No mail server listens on that port.
  app = await startApp({ ...emailEnv(1), HTTPS_ONLY: '', PRIVATE_HOSTS: 'localhost' })
})

test.afterAll(() => app?.stop())

const onPrivateHost = (headers: Record<string, string> = {}) => ({ ...headers, host: `localhost:${app.port}` })
const onPublicHost = (headers: Record<string, string> = {}) => ({ ...headers, host: `127.0.0.1:${app.port}` })

const SITE_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'nonce-…'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self'",
  "font-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  'media-src https://upload.wikimedia.org https://tatoeba.org',
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** For what is no page: data, files, redirects. */
const CLOSED_POLICY = "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"

const nonceOf = (answer: Answer) => /'nonce-([^']+)'/.exec(String(answer.headers['content-security-policy']))?.[1]

const sha256 = (code: string) => createHash('sha256').update(code, 'latin1').digest('base64')

/** An answer's security headers, with the nonce left out of the policy. */
function securityHeaders({ headers }: Answer) {
  return {
    framing: headers['x-frame-options'],
    permissions: headers['permissions-policy'],
    policy: String(headers['content-security-policy']).replace(/'nonce-[^']+'/, "'nonce-…'"),
    poweredBy: headers['x-powered-by'],
    referrer: headers['referrer-policy'],
    sniffing: headers['x-content-type-options'],
    transport: headers['strict-transport-security'],
  }
}

const withPolicy = (policy: string) => ({
  framing: 'DENY',
  permissions: 'camera=(), geolocation=(), microphone=()',
  policy,
  poweredBy: undefined,
  referrer: 'strict-origin-when-cross-origin',
  sniffing: 'nosniff',
  transport: undefined,
})

test.describe('the headers', () => {
  test('are on every page of the site, in both languages', async () => {
    for (const locale of ['en', 'bn']) {
      for (const page of [...SITE_PAGES, 'no-such-page', 'no-such.page']) {
        const answer = await send(app.port, `/${locale}/${page}`.replace(/\/$/, ''), { headers: onPublicHost() })
        // The address of these holds a secret.
        const referrer = ['confirm-address', 'invitation', 'reset-password', 'weekly-email'].includes(page) ? 'no-referrer' : 'strict-origin-when-cross-origin'
        // Here the learner records themself and hears it (#87), also from the server (#133).
        // And Sprechen of a mock exam done alone (#151).
        const media = {
          'exams/dtz-b1/mock/1/speaking/1/record': "https://upload.wikimedia.org https://tatoeba.org 'self' blob:",
          // Sprechen practice recorded alone (#149), now visited at an address of its own (#166).
          'exams/dtz-b1/practise/speaking/1/record': "https://upload.wikimedia.org https://tatoeba.org 'self' blob:",
          'exams/dtz-b1/voice-samples': "https://upload.wikimedia.org https://tatoeba.org 'self' blob:",
          shadowing: 'https://upload.wikimedia.org https://tatoeba.org blob:',
        }[page]
        const recording = media && {
          permissions: 'camera=(), geolocation=(), microphone=(self)',
          policy: SITE_POLICY.replace(/media-src [^;]+/, `media-src ${media}`),
        }
        // These play the site's own audio of a listening task, loaded whole first, without the microphone (#146), as a mock
        // exam does (#151), and a study letter reads its sentences aloud (#197).
        const listening = /^exams\/dtz-b1\/(?:practise\/(?:listening\/|dictation|learning\/writing\/letters\/beispiel-heizung$)|mock\/\d+$)/.test(page) && {
          policy: SITE_POLICY.replace(/media-src [^;]+/, "media-src https://upload.wikimedia.org https://tatoeba.org 'self' blob:"),
        }
        // Only an answer sheet may load YouTube's player, and only where one is begun may the location be asked for (#257).
        const video = page === 'exams/dtz-b1/practise/sheets/1' && {
          policy: SITE_POLICY.replace(
            "script-src 'self' 'nonce-…'",
            "script-src 'self' 'nonce-…' https://www.youtube.com/iframe_api https://www.youtube.com/s/player/; frame-src https://www.youtube-nocookie.com/embed/",
          ),
        }
        const located = page === 'exams/dtz-b1/practise/sheets' && { permissions: 'camera=(), geolocation=(self), microphone=()' }
        expect({ page, ...securityHeaders(answer) }).toEqual({ page, ...withPolicy(SITE_POLICY), ...recording, ...listening, ...video, ...located, referrer })
      }
    }
  })

  test('name a nonce of their own on every page, and every script in the page carries it or is named by its hash', async () => {
    const nonces = new Set<string | undefined>()
    for (const path of ['/en', '/en', '/bn/words/der-mann', '/en/no-such-page', '/no-such.page', '/admin/login']) {
      // A visitor can't choose it.
      const headers = onPrivateHost({ 'content-security-policy': "script-src 'nonce-chosen'", 'x-nonce': 'chosen' })
      const page = await send(app.port, path, { headers })
      const scripts = [...page.body.matchAll(/(<script[^>]*>)([^<]*)/g)]
      // Payload's theme script has no nonce: the admin's policy names it by its hash.
      const allowed = ([, tag, code]: RegExpMatchArray) =>
        tag.includes(`nonce="${nonceOf(page)}"`) || String(page.headers['content-security-policy']).includes(`'sha256-${sha256(code)}'`)

      expect(scripts.length).toBeGreaterThan(5)
      expect(scripts.filter((script) => !allowed(script)).map(([script]) => script)).toEqual([])
      nonces.add(nonceOf(page))
    }
    expect(nonces.size).toBe(6)
    expect([...nonces].every((nonce) => nonce && nonce.length >= 22)).toBe(true)
  })

  test('are on everything that is no page', async () => {
    const chunk = readdirSync('.next/static/chunks').find((file) => file.endsWith('.js'))
    const answers: [number, Answer][] = [
      [200, await send(app.port, '/api/words?limit=1', { headers: onPrivateHost() })],
      [404, await send(app.port, '/api/no-such-thing', { headers: onPrivateHost() })],
      [404, await send(app.port, '/api/words', { headers: onPublicHost() })],
      // Too large for the proxy to look at.
      [404, await send(app.port, '/api/media', { body: Buffer.alloc(11_000_000), headers: onPublicHost(), method: 'POST' })],
      [200, await send(app.port, `/_next/static/chunks/${chunk}`, { headers: onPublicHost() })],
      [404, await send(app.port, '/_next/static/no-such-chunk.js', { headers: onPublicHost() })],
    ]

    for (const [status, answer] of answers) {
      expect({ status: answer.status, ...securityHeaders(answer) }).toEqual({ status, ...withPolicy(CLOSED_POLICY) })
    }
  })

  test('are on redirects, files and the not-found page in place of the admin area', async () => {
    for (const [path, status] of [['/', 307], ['/words', 307], ['/favicon.ico', 200], ['/gender-images/neuter.svg', 200], ['/no-such.page', 404], ['/admin', 404]] as const) {
      const answer = await send(app.port, path, { headers: onPublicHost() })
      expect({ path, status: answer.status, ...securityHeaders(answer) }).toEqual({ path, status, ...withPolicy(SITE_POLICY) })
    }
  })

  test('are on the 429 of an API client above its limit', async () => {
    const limited = await startApp({ API_RATE_LIMIT: '1', HTTPS_ONLY: 'true' })
    const ask = () => send(limited.port, '/api/words?limit=1', { headers: { 'x-forwarded-proto': 'https' } })
    const expected = { ...withPolicy(CLOSED_POLICY), transport: 'max-age=31536000' }

    try {
      const served = await ask()
      expect({ status: served.status, ...securityHeaders(served) }).toEqual({ status: 200, ...expected })
      const refused = await ask()
      expect({ status: refused.status, ...securityHeaders(refused) }).toEqual({ status: 429, ...expected })
      expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
    } finally {
      await limited.stop()
    }
  })

  test('let the browser insist on HTTPS for a year when HTTPS_ONLY is on, and only a visitor who came over HTTPS', async () => {
    const on = await startApp({ HTTPS_ONLY: 'true' })
    const off = await startApp({ HTTPS_ONLY: 'false' })
    const transport = async (port: number, path: string, proto?: string) => {
      const headers: Record<string, string> = proto === undefined ? {} : { 'x-forwarded-proto': proto }
      return (await send(port, path, { headers })).headers['strict-transport-security']
    }

    try {
      for (const path of ['/', '/en', '/bn/words', '/en/no-such-page', '/admin/login', '/api/words?limit=1', '/favicon.ico']) {
        expect([path, await transport(on.port, path, 'https')]).toEqual([path, 'max-age=31536000'])
        expect([path, await transport(on.port, path, 'http')]).toEqual([path, undefined])
        expect([path, await transport(on.port, path)]).toEqual([path, undefined])
        // The same build with the other setting, and with none.
        expect([path, await transport(off.port, path, 'https')]).toEqual([path, undefined])
        expect([path, await transport(app.port, path, 'https')]).toEqual([path, undefined])
      }
    } finally {
      await Promise.all([on.stop(), off.stop()])
    }
  })

  test('keep the session cookie to HTTPS when HTTPS_ONLY is on, after signing in on the site and over the API', async ({ browser }) => {
    const on = await startApp({ HTTPS_ONLY: 'true' })
    const LEARNER = { email: 'learner@vashabid.local', password: 'seeded-learner-password' }
    const flags = (cookie?: string) => cookie?.split(';').slice(1).map((flag) => flag.trim().split('=')[0].toLowerCase()).sort()
    const sessionCookieOverTheApi = async (port: number) => {
      const answer = await send(port, '/api/users/login', {
        body: JSON.stringify(ADMIN),
        headers: { 'content-type': 'application/json', host: `localhost:${port}` },
        method: 'POST',
      })
      expect(answer.status).toBe(200)
      return [answer.headers['set-cookie'] ?? []].flat().find((cookie) => cookie.startsWith('payload-token='))
    }
    const sessionCookieOnTheSite = async (port: number) => {
      const context = await browser.newContext({ baseURL: `http://localhost:${port}` })
      const page = await context.newPage()
      await page.goto('/en/login')
      await page.getByRole('textbox', { name: 'Email' }).fill(LEARNER.email)
      await page.getByLabel('Password').fill(LEARNER.password)
      await page.getByTestId('login-submit').click()
      await expect(page).not.toHaveURL(/\/login/)
      const cookie = (await context.cookies()).find(({ name }) => name === 'payload-token')
      await context.close()
      return cookie && { httpOnly: cookie.httpOnly, sameSite: cookie.sameSite, secure: cookie.secure }
    }

    try {
      expect(flags(await sessionCookieOverTheApi(on.port))).toEqual(['expires', 'httponly', 'path', 'samesite', 'secure'])
      expect(flags(await sessionCookieOverTheApi(app.port))).toEqual(['expires', 'httponly', 'path', 'samesite'])
      expect(await sessionCookieOnTheSite(on.port)).toEqual({ httpOnly: true, sameSite: 'Lax', secure: true })
      expect(await sessionCookieOnTheSite(app.port)).toEqual({ httpOnly: true, sameSite: 'Lax', secure: false })
    } finally {
      await on.stop()
    }
  })

  test('stop the app at start when HTTPS_ONLY is neither "true" nor "false"', async () => {
    const started = startApp({ HTTPS_ONLY: 'yes' }).then((running) => running.stop())
    await expect(started).rejects.toThrow(/exit code [1-9]\d*[^]*HTTPS_ONLY is not valid: "yes"/)
  })
})

test.describe('in the browser', () => {
  /** A page of a browser of its own, on the host that also has the admin area, with its policy errors. */
  async function open(browser: Browser) {
    const context = await browser.newContext({ baseURL: `http://localhost:${app.port}` })
    return { context, errors: policyErrors(context), page: await context.newPage() }
  }

  /** Recordings come from here, not from Wikimedia and Tatoeba: one second of silence. */
  async function serveRecordings(page: Page) {
    const asked: string[] = []
    const header = Buffer.from('524946466c1f000057415645666d74201000000001000100401f0000401f0000010008006461746148' + '1f0000', 'hex')
    const body = Buffer.concat([header, Buffer.alloc(8008, 128)])
    for (const host of ['https://upload.wikimedia.org/**', 'https://tatoeba.org/**']) {
      await page.route(host, (route) => {
        asked.push(new URL(route.request().url()).origin)
        return route.fulfill({ body, contentType: 'audio/wav' })
      })
    }
    return asked
  }

  async function playFirstRecording(page: Page) {
    const player = page.locator('audio').first()
    await player.evaluate((audio: HTMLAudioElement) => ((audio.muted = true), audio.play()))
    await expect.poll(() => player.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0)
  }

  test('a script that is not the site\'s own does not run, and this check sees it', async ({ browser }) => {
    const { context, errors, page } = await open(browser)
    await page.route('https://scripts.example/**', (route) =>
      route.fulfill({ body: 'window.ranFromElsewhere = true', contentType: 'text/javascript' }),
    )
    await page.goto('/en')
    expect(errors).toEqual([])

    await page.evaluate(() => {
      const inline = document.createElement('div')
      inline.innerHTML = '<img src="/no-such-image" onerror="window.ranInline = true">'
      const elsewhere = document.createElement('script')
      elsewhere.src = 'https://scripts.example/x.js'
      document.body.append(inline, elsewhere)
    })

    await expect.poll(() => errors.length).toBe(2)
    expect(await page.evaluate(() => 'ranInline' in window || 'ranFromElsewhere' in window)).toBe(false)
    await context.close()
  })

  test('every page of the site loads with no policy error, in both languages', async ({ browser }) => {
    // It walks every site page in both languages (72 s alone, more with each feature's pages and under load).
    test.setTimeout(240_000)
    const { context, errors, page } = await open(browser)
    for (const locale of ['en', 'bn']) {
      for (const path of [...SITE_PAGES, 'no-such-page', 'no-such.page']) {
        await page.goto(`/${locale}/${path}`, { waitUntil: 'networkidle' })
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      }
    }
    expect(errors).toEqual([])
    await context.close()
  })

  test('switching the language and the support mode and searching cause no policy error, also in dark mode', async ({ browser }) => {
    const { context, errors, page } = await open(browser)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/en')
    await page.getByRole('group', { name: 'Learning support' }).getByText('English + বাংলা', { exact: true }).click()
    await page.getByRole('searchbox', { name: 'Search German vocabulary' }).fill('Mann')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/en\/search\?/)
    const language = page.getByRole('combobox', { name: /Interface language/ })
    // The search loads a whole page. Until React has taken over the menu, a choice shows in it but changes nothing.
    await expect.poll(() => language.evaluate((menu) => Object.keys(menu).some((key) => key.startsWith('__reactProps$')))).toBe(true)
    await language.selectOption('bn')
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn')

    expect(errors).toEqual([])
    await context.close()
  })

  test('recordings play from Wikimedia and Tatoeba, and from nowhere else', async ({ browser }) => {
    const { context, errors, page } = await open(browser)
    const asked = await serveRecordings(page)

    await page.goto('/en/words/hoeren')
    await playFirstRecording(page)
    await page.goto('/bn/batches/10/reading')
    await playFirstRecording(page)
    expect([...new Set(asked)]).toEqual(['https://upload.wikimedia.org', 'https://tatoeba.org'])
    expect(errors).toEqual([])

    await page.evaluate(() => new Audio('https://recordings.example/x.mp3').play().catch(() => null))
    await expect.poll(() => errors.join()).toContain('media-src')
    await context.close()
  })

  test('a learner signs up, reviews, hears a word and does a drag exercise with no policy error', async ({ browser }) => {
    test.slow()
    const { context, errors, page } = await open(browser)
    await serveRecordings(page)

    await page.goto('/en/signup')
    await page.getByRole('textbox', { name: 'Display name' }).fill('Policy Learner')
    await page.getByRole('textbox', { name: 'Email' }).fill(`policy-${Date.now()}@example.com`)
    await page.getByLabel('Password').fill('a-long-enough-password')
    await page.getByTestId('signup-submit').click()
    await page.getByTestId('onboarding-submit').click()
    await expect(page).toHaveURL(/\/en$/)

    await page.goto('/en/settings')
    await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('1')
    await page.getByTestId('learning-options-save').click()
    await expect(page.getByTestId('learning-options-saved')).toBeVisible()

    await page.getByTestId('review-link').click()
    await page.getByRole('button', { name: 'Start review' }).click()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Good' }).click()
    await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()

    // Its bars have their length in a style attribute.
    await page.goto('/en/progress')
    const bars = page.locator('main [style*="height"]')
    await expect(bars.last()).toBeVisible()
    const heights = await bars.evaluateAll((all) => all.map((bar) => (bar as HTMLElement).getBoundingClientRect().height))
    expect(new Set(heights).size).toBeGreaterThan(1)

    await page.goto('/en/words/der-mann')
    await playFirstRecording(page)

    await page.goto('/en/grammar/genitive')
    const exercises = page.getByRole('region', { name: 'Exercises' })
    for (let step = 0; step < 10; step += 1) await exercises.getByRole('button', { name: 'Next exercise' }).click()
    const word = exercises.getByRole('list', { name: 'Words to place' }).getByRole('button', { exact: true, name: 'einer' })
    const blank = exercises.getByRole('button', { name: 'Blank 1, empty' })
    await blank.evaluate((element) => element.scrollIntoView({ behavior: 'instant', block: 'center' }))
    await word.dragTo(blank)
    await expect(exercises.getByRole('button', { name: 'Blank 1: einer' })).toBeVisible()

    expect(errors).toEqual([])
    await context.close()
  })

  test('no other site can frame the site or the admin area', async ({ browser }) => {
    const { context, page } = await open(browser)
    const framed = ['/its-own-page', `http://localhost:${app.port}/en`, `http://localhost:${app.port}/admin/login`]
    const other = createServer((request, response) => {
      response.setHeader('content-type', 'text/html')
      response.end(request.url === '/' ? framed.map((url) => `<iframe src="${url}"></iframe>`).join('') : 'Its own page')
    })
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve))

    try {
      const address = `http://127.0.0.1:${(other.address() as AddressInfo).port}`
      await page.goto(address)

      // The browser's error page stands where a refused page would be.
      const refused = 'chrome-error://chromewebdata/'
      await expect
        .poll(() => page.frames().slice(1).map((frame) => frame.url()))
        .toEqual([`${address}/its-own-page`, refused, refused])
    } finally {
      await context.close()
      other.close()
    }
  })

  /** The editor of JSON fields, which Payload's admin gets from a CDN, from here. Returns the other sites asked. */
  async function serveJsonEditor(page: Page) {
    const asked = new Set<string>()
    const monaco = join(realpathSync(join(realpathSync('node_modules/@payloadcms/ui'), '../../@monaco-editor/react')), '../../monaco-editor')
    page.on('request', (request) => {
      const { origin, protocol } = new URL(request.url())
      if (protocol.startsWith('http') && origin !== `http://localhost:${app.port}`) asked.add(origin)
    })
    await page.route('https://cdn.jsdelivr.net/npm/monaco-editor@*/**', (route) =>
      route.fulfill({ path: join(monaco, new URL(route.request().url()).pathname.replace(/^\/npm\/[^/]+/, '')) }),
    )
    return asked
  }

  const picture = (width: number, height: number) =>
    sharp({ create: { background: '#c33', channels: 3, height, width } }).png().toBuffer()

  test('the admin area works with no policy error: lists, a word, rich text, a JSON field and an upload', async ({ browser }) => {
    test.slow()
    const { context, errors, page } = await open(browser)
    const asked = await serveJsonEditor(page)
    const run = Date.now()
    let hook: number | undefined
    let image: string | undefined

    try {
      await page.goto('/admin/login')
      await page.getByLabel('Email').fill(ADMIN.email)
      await page.getByLabel('Password').fill(ADMIN.password)
      await page.getByRole('button', { name: 'Login' }).click()
      await expect(page).toHaveURL(/\/admin$/)

      await page.goto('/admin/collections/words?search=Mann')
      await page.getByRole('link', { name: 'der Mann', exact: true }).click()
      await expect(page.locator('#field-lemma')).toHaveValue('Mann', { timeout: 20_000 })

      const id = async (path: string) => (await (await page.request.get(path)).json()).docs[0].id
      await page.goto(`/admin/collections/grammar-topics/${await id('/api/grammar-topics?where[slug][equals]=accusative&depth=0')}`)
      await page.getByRole('button', { name: 'English support' }).click()
      const text = page.locator('[contenteditable="true"]').first()
      await text.click()
      await page.keyboard.type('Ein Test. ')
      await expect(text).toContainText('Ein Test.')

      await page.goto(`/admin/collections/import-runs/${await id('/api/import-runs?limit=1&depth=0')}`)
      await expect(page.locator('.monaco-editor .view-line').first()).toBeVisible()

      await page.goto('/admin/collections/media/create')
      await page.getByRole('textbox', { name: 'Alt' }).fill('A red field')
      await page.locator('input[type="file"]').setInputFiles({ buffer: await picture(60, 40), mimeType: 'image/png', name: `policy-${run}.png` })
      const preview = page.locator('.file-field img').first()
      await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(60)
      await page.getByRole('button', { exact: true, name: 'Save' }).click()
      await expect(page).toHaveURL(/\/admin\/collections\/media\/\d+/)
      image = /\/media\/(\d+)/.exec(page.url())?.[1]
      await page.reload()
      await expect.poll(() => page.locator('.file-details img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(60)

      // The image on its own, as the browser shows it.
      const alone = await page.goto(`/api/media/file/policy-${run}.png`)
      expect(alone?.headers()).toMatchObject({
        'content-security-policy': CLOSED_POLICY,
        'content-type': 'image/png',
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
      })
      await expect.poll(() => page.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(60)

      // No other site learns who edits here.
      expect([...asked]).toEqual(['https://cdn.jsdelivr.net'])

      // And on a page of the site, through the image optimizer.
      const word = await id('/api/words?where[slug][equals]=der-moment&depth=0')
      await page.request.patch(`/api/media/${image}`, { data: { source: { licenseName: 'CC0 1.0' } } })
      const created = await page.request.post('/api/memory-hooks', {
        data: { _status: 'published', english: { keyword: 'moment', scene: 'A moment stands still.' }, image: Number(image), word },
      })
      expect(created.status()).toBe(201)
      hook = (await created.json()).doc.id
      await page.goto('/en/words/der-moment')
      const shown = page.getByTestId('memory-hook').getByRole('img', { name: 'A red field' })
      await expect(shown).toHaveAttribute('src', /^\/_next\/image\?/)
      await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
      const optimized = await page.request.get((await shown.getAttribute('src')) ?? '')
      expect(optimized.headers()).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' })

      expect(errors).toEqual([])
    } finally {
      if (hook) expect.soft((await page.request.delete(`/api/memory-hooks/${hook}`)).status()).toBe(200)
      if (image) expect.soft((await page.request.delete(`/api/media/${image}`)).status()).toBe(200)
      await context.close()
    }
  })
})
