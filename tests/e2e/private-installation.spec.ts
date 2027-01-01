import { readdirSync, readFileSync } from 'node:fs'

import { expect, test, type Browser, type Page } from '@playwright/test'
import { SignJWT } from 'jose'
import sharp from 'sharp'

import { emailEnv } from '../../src/features/account-links/test-support/env'
import { catchMail, type CaughtEmail } from '../../src/test/mail-catcher'
import { silentDatabase } from '../../src/test/silent-database'
import { hasBuild, send, startApp, type Answer } from './support/app-server'
import { isHiddenFromMembers, SITE_PAGES } from './support/site-pages'

// A server of its own for members only, with accounts by invitation, that sends its emails to a catcher (#130).
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const PASSWORD = 'a-long-enough-password'
const NO_INDEX = 'noindex, nofollow'
/** In every form of the word's page, and in nothing a visitor may see. */
const WORD = '/en/words/der-mann'
const CONTENT = /der Mann/
/** The pages that stay open. Written out: a new page is closed until it is put here on purpose. */
const OPEN = ['confirm-address', 'forgot-password', 'invitation', 'legal-notice', 'login', 'privacy', 'reset-password', 'terms', 'weekly-email']

let app: Awaited<ReturnType<typeof startApp>>
let mail: Awaited<ReturnType<typeof catchMail>>

test.beforeAll(async () => {
  mail = await catchMail()
  app = await startApp((port) => ({
    ...emailEnv(mail.port, `http://localhost:${port}`),
    EMAIL_LIMIT_PER_ADDRESS: '1000',
    EMAIL_LIMIT_PER_DAY: '100000',
    EMAIL_LIMIT_PER_VISITOR: '1000',
    MEMBERS_ONLY: 'true',
    SIGNUP: 'invitation',
  }))
})
test.afterAll(async () => {
  await app?.stop()
  await mail?.close()
})
test.afterEach(() => mail.setMood('accepts'))

const at = (path: string) => `http://localhost:${app.port}${path}`
const uniqueEmail = (label: string) => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
const linkIn = ({ text }: CaughtEmail) => /https?:\S+/.exec(text)?.[0] ?? ''
const cookieOf = (token: string) => ({ cookie: `payload-token=${token}` })
const signInFor = (path: string, locale = 'en') => `/${locale}/login?next=${encodeURIComponent(path)}`
/** Where a redirect leads, without the host. */
const leadsTo = ({ headers }: Answer) => String(headers.location ?? '').replace(/^https?:\/\/[^/]+/, '')

const api = (method: string, path: string, data?: object, headers: Record<string, string> = {}, port = app.port) =>
  send(port, `/api/${path}`, {
    ...(data && { body: JSON.stringify(data) }),
    headers: { ...headers, ...(data && { 'content-type': 'application/json' }) },
    method,
  })

async function tokenOf(account: { email: string; password: string }, port = app.port): Promise<string> {
  return JSON.parse((await api('POST', 'users/login', account, {}, port)).body).token
}

/** A learner who has used their invitation, with a session. */
async function member(label: string, data: object = {}) {
  const email = uniqueEmail(label)
  const admin = cookieOf(await tokenOf(ADMIN))
  const made = await api('POST', 'users', { displayName: 'Invited', email, role: 'learner', supportMode: 'en', uiLocale: 'en', ...data }, admin)
  const { id } = JSON.parse(made.body).doc
  // An admin can set a password too, which is quicker than the link.
  await api('PATCH', `users/${id}`, { password: PASSWORD }, admin)
  return { admin, email, id, token: await tokenOf({ email, password: PASSWORD }) }
}

async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByTestId('login-submit').click()
}

async function signInToAdmin(page: Page) {
  await page.goto(at('/admin/login'))
  await page.getByLabel('Email').fill(ADMIN.email)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

/** Payload takes a moment to check what was typed, and refuses to save until then. */
async function saveAccount(page: Page) {
  await expect(async () => {
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Updated successfully')).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
}

test.describe('a visitor', () => {
  test('gets no page but those they need to sign in, and no search engine is to list any', async () => {
    expect(SITE_PAGES.filter((page) => OPEN.includes(page))).toEqual(OPEN)

    for (const locale of ['en', 'bn']) {
      for (const page of [...SITE_PAGES, 'settings/data', 'no-such-page', 'no-such.page']) {
        const path = `/${locale}/${page}`.replace(/\/$/, '')
        const answer = await send(app.port, path)
        // The data is a file to download: the way back leads to the page that offers it.
        const back = path.replace(/\/data$/, '')
        const expected = OPEN.includes(page) ? { status: 200, to: '' } : { status: 307, to: page ? signInFor(back, locale) : `/${locale}/login` }
        expect({ path, status: answer.status, to: leadsTo(answer) }).toEqual({ path, ...expected })
        expect(answer.headers['x-robots-tag'], path).toBe(NO_INDEX)
        expect(answer.body, path).not.toMatch(CONTENT)
        if (!OPEN.includes(page)) expect({ body: answer.body.length < 200, path }).toEqual({ body: true, path })
      }
    }
  })

  test('gets nothing by another spelling of the address', async () => {
    const build = readFileSync('.next/BUILD_ID', 'utf8')
    const token = await tokenOf(ADMIN)
    expect((await send(app.port, WORD, { headers: cookieOf(token) })).body).toMatch(CONTENT)

    const spellings = [
      `${WORD}/`, `/${WORD}`, `//${WORD}`, `/\\${WORD.slice(1)}`, `/.${WORD}`, '/en//words/der-mann', '/en/login/../words/der-mann',
      '/en/login/%2e%2e/words/der-mann', '/en/login/..%2fwords%2fder-mann', '/en/login%2f..%2fwords%2fder-mann', `/en/login/..${WORD}`,
      `/_next/..${WORD}`, `/_next/static/../..${WORD}`, `/_next/static/%2e%2e/%2e%2e${WORD}`, `/_next/static/..%2f..${WORD}`, `/_next/image/../..${WORD}`,
      `/_next/data/${build}${WORD}.json`, `/_next/data/${build}/en/login/../words/der-mann.json`, `/api/..${WORD}`, `/api/%2e%2e${WORD}`, `/api${WORD}`,
      `/api/media/file/../../..${WORD}`, `/admin/..${WORD}`, `/admin/%2e%2e${WORD}`, `/admin${WORD}`, `/gender-images/..${WORD}`,
      '/words/der-mann', '/EN/words/der-mann', '/en/WORDS/der-mann', '/%65n/words/der-mann', '/en/%77ords/der-mann', '/en/%2577ords/der-mann',
      '/en/words%2fder-mann', '/x.y/words/der-mann', '/favicon.ico/words/der-mann', '/en.svg/words/der-mann',
      `${WORD}.rsc`, `${WORD}.json`, `${WORD}.txt`, `${WORD}.segments/_tree.segment.rsc`, `${WORD}.segments/_full.segment.rsc`,
      `${WORD}?_rsc=1`, `${WORD}?next=/en/login`, `${WORD}?x=/en/login`, `${WORD};/en/login`, `${WORD}#/en/login`, `${WORD}%00`, `${WORD}%3F/en/login`,
      `http://localhost:${app.port}${WORD}`, `http://www.example.com${WORD}`,
    ]
    const reached: string[] = []

    for (const spelling of spellings) {
      for (const headers of [{}, { rsc: '1' }] as Record<string, string>[]) {
        // Where it leads, as a browser would follow it, but always to this server.
        let next: string | undefined = spelling
        for (let step = 0; next && step < 5; step += 1) {
          const answer: Answer = await send(app.port, next, { headers })
          if (CONTENT.test(answer.body)) reached.push(`${spelling} (${JSON.stringify(headers)}): ${answer.status} at ${next}`)
          next = leadsTo(answer) || undefined
        }
      }
    }
    expect(reached).toEqual([])
  })

  test("gets nothing with Next.js's own requests, or with headers that name another page", async () => {
    const forms: Record<string, string>[] = [
      { rsc: '1' },
      { 'next-router-prefetch': '1', rsc: '1' },
      { 'next-router-segment-prefetch': '/_tree', rsc: '1' },
      { 'next-router-segment-prefetch': '/_full', rsc: '1' },
      { 'x-nextjs-data': '1' },
      { purpose: 'prefetch' },
      { 'x-middleware-subrequest': 'proxy:proxy:proxy:proxy:proxy' },
      { 'x-middleware-subrequest': 'middleware:middleware:middleware:middleware:middleware' },
      { 'x-middleware-invoke': '1', 'x-invoke-path': WORD },
      { 'x-middleware-rewrite': WORD },
      { 'x-matched-path': WORD },
      { 'x-middleware-next': '1' },
      { 'x-original-url': '/en/login', 'x-rewrite-url': '/en/login' },
      { 'x-forwarded-host': 'www.example.com', 'x-forwarded-proto': 'https' },
    ]

    for (const form of forms) {
      for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
        const answer = await send(app.port, WORD, { headers: form, method })
        expect({ form, method, status: answer.status }).toEqual({ form, method, status: method === 'GET' || method === 'HEAD' ? 307 : 303 })
        expect(answer.body).not.toMatch(CONTENT)
      }
      // An open page with these headers is an open page.
      expect((await send(app.port, '/en/login', { headers: form })).body).not.toMatch(CONTENT)
    }
  })

  test('can run no server action, neither from a closed page nor from an open one', async () => {
    const manifest = JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8')) as {
      node: Record<string, { exportedName: string; workers: Record<string, unknown> }>
    }
    const ofTheSite = Object.entries(manifest.node).filter(([, { workers }]) => Object.keys(workers).some((page) => page.startsWith('app/(frontend)/')))
    const named = (name: string) => ofTheSite.find(([, { exportedName }]) => exportedName === name)?.[0] ?? ''
    const post = (path: string, id: string, headers: Record<string, string> = {}, body = '[{}]') =>
      send(app.port, path, { body, headers: { ...headers, 'content-type': 'text/plain;charset=UTF-8', 'next-action': id }, method: 'POST' })
    expect(ofTheSite.length).toBeGreaterThan(20)

    // It works for a member, so what follows is a refusal.
    const token = await tokenOf(ADMIN)
    expect((await post('/en/onboarding', named('nextPlacementQuestion'), cookieOf(token), '[{"answers":[]}]')).body).toMatch(/"kind":"question"/)

    for (const [id, { exportedName }] of ofTheSite) {
      const closed = await post('/en/words', id)
      expect({ body: closed.body, exportedName, status: closed.status }).toEqual({ body: 'session-ended', exportedName, status: 401 })
    }
    // An open page runs only what is on it. Next.js passes the rest on to the page it belongs to, which is closed.
    const onOpenPages = ofTheSite.filter(([, { workers }]) => Object.keys(workers).some((page) => OPEN.some((open) => page.includes(`/${open}/page`))))
    // saveDesignChoice: the frame's account sheet (#172) offers the appearance on every page. It sets the caller's own
    // look cookies, and writes to an account only for that account's own session.
    expect(onOpenPages.map(([, { exportedName }]) => exportedName).sort()).toEqual([
      'acceptInvitation', 'confirmAddress', 'endSession', 'login', 'logout', 'persistSupportMode', 'requestPasswordReset', 'saveDesignChoice', 'sendConfirmationAgain', 'setNewPassword', 'signup', 'stopWeeklyEmail', 'submitOnboarding',
    ])
    for (const [id, { exportedName }] of ofTheSite.filter((action) => !onOpenPages.includes(action))) {
      for (const path of ['/en/login', '/bn/privacy']) {
        const passedOn = await post(path, id, {}, '[{"answers":[]}]')
        expect({ body: passedOn.body, exportedName }).toEqual({ body: expect.not.stringMatching(/"kind"|"status"|der Mann/), exportedName })
      }
    }
  })

  test('gets no page by the address of the API itself, however the body is sent', async () => {
    for (const path of ['/api', '/api/']) {
      for (const body of [{}, { 'transfer-encoding': 'chunked' }]) {
        for (const action of [{}, { 'next-action': 'a1' }]) {
          const headers = { ...body, ...action } as Record<string, string>
          const { status } = await send(app.port, path, { headers, method: 'POST' })
          expect({ headers, path, refused: [303, 308, 401].includes(status) }).toEqual({ headers, path, refused: true })
        }
      }
    }
  })

  test('gets nothing from the API but signing in, and still an uploaded image', async () => {
    const admin = cookieOf(await tokenOf(ADMIN))
    for (const path of ['words', 'words?limit=1', 'grammar-topics', 'users', 'media', 'globals/site-settings', 'access', 'graphql', 'no-such-thing']) {
      const answer = await send(app.port, `/api/${path}`)
      expect({ path, status: answer.status }).toEqual({ path, status: 401 })
      expect(answer.headers['x-robots-tag']).toBe(NO_INDEX)
    }
    expect((await api('GET', 'words?limit=1', undefined, admin)).status).toBe(200)

    const name = `members-only-${Date.now()}.png`
    const file = await sharp({ create: { background: '#3a7', channels: 3, height: 64, width: 96 } }).png().toBuffer()
    const form = new FormData()
    form.set('_payload', JSON.stringify({ alt: 'A green field' }))
    form.set('file', new Blob([new Uint8Array(file)], { type: 'image/png' }), name)
    const { doc } = await (await fetch(at('/api/media'), { body: form, headers: admin, method: 'POST' })).json()
    try {
      for (const path of [`/api/media/file/${name}`, `/_next/image?url=${encodeURIComponent(`/api/media/file/${name}`)}&w=96&q=75`]) {
        const image = await send(app.port, path)
        expect({ path, status: image.status, type: image.headers['content-type'] }).toEqual({ path, status: 200, type: 'image/png' })
        expect(image.headers['x-robots-tag']).toBe(NO_INDEX)
      }
      expect((await send(app.port, `/api/media/${doc.id}`)).status).toBe(401)
    } finally {
      expect((await api('DELETE', `media/${doc.id}`, undefined, admin)).status).toBe(200)
    }
  })

  test('is kept out of search engines on every other answer too', async () => {
    const chunk = readdirSync('.next/static/chunks').find((file) => file.endsWith('.js'))
    const admin = cookieOf(await tokenOf(ADMIN))
    for (const [path, status, headers] of [
      ['/', 307], ['/words', 307], ['/favicon.ico', 200], ['/gender-images/neuter.svg', 200], [`/_next/static/chunks/${chunk}`, 200],
      ['/_next/static/no-such-chunk.js', 404], ['/admin', 200], ['/admin/login', 200], ['/robots.txt', 307], ['/sitemap.xml', 307],
      ['/en', 200, admin], [WORD, 200, admin], ['/en/no-such-page', 404, admin], ['/en/settings/data', 200, admin], ['/api/words?limit=1', 200, admin],
    ] as [string, number, Record<string, string>?][]) {
      const answer = await send(app.port, path, { headers })
      expect({ path, robots: answer.headers['x-robots-tag'], status: answer.status }).toEqual({ path, robots: NO_INDEX, status })
    }
  })
})

test.describe('a session', () => {
  const opens = async (token: string) => {
    const [page, data, words] = [
      await send(app.port, WORD, { headers: cookieOf(token) }),
      await send(app.port, '/en/settings/data', { headers: cookieOf(token) }),
      await api('GET', 'words?limit=1', undefined, cookieOf(token)),
    ]
    return [page.status, data.status, words.status]
  }

  test('counts until it ends, the account is suspended or the password is new', async () => {
    const { admin, email, id, token } = await member('session')
    expect(await opens(token)).toEqual([200, 200, 200])

    await api('POST', 'users/logout', undefined, cookieOf(token))
    expect(await opens(token)).toEqual([307, 307, 401])

    const second = await tokenOf({ email, password: PASSWORD })
    await api('PATCH', `users/${id}`, { accountStatus: 'suspended' }, admin)
    expect(await opens(second)).toEqual([307, 307, 401])
    await api('PATCH', `users/${id}`, { accountStatus: 'active' }, admin)
    expect(await opens(second)).toEqual([200, 200, 200])

    await api('DELETE', `users/${id}`, undefined, admin)
    expect(await opens(second)).toEqual([307, 307, 401])
  })

  test('that is made up, changed or signed with another key is none', async () => {
    const { id, token } = await member('forged')
    const [head, body, signature] = token.split('.')
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString())
    const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const forged = await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode('a-key-of-somebody-else'))

    for (const made of ['', 'x', 'a.b.c', forged, `${encoded({ alg: 'none' })}.${body}.`, `${head}.${encoded({ ...claims, id: id + 1 })}.${signature}`, `${token}x`]) {
      expect({ made, statuses: await opens(made) }).toEqual({ made, statuses: [307, 307, 401] })
    }
  })
})

test('a database that stops answering makes the request fail, and shows nobody the page', async () => {
  const database = await silentDatabase(process.env.DATABASE_URL ?? '')
  const hanging = await startApp({ DATABASE_URL: database.url, MEMBERS_ONLY: 'true' })
  try {
    const admin = cookieOf(await tokenOf(ADMIN, hanging.port))
    expect((await send(hanging.port, WORD, { headers: admin })).status).toBe(200)

    database.fallSilent()
    const asked = Date.now()
    const answer = await send(hanging.port, WORD, { headers: admin })

    expect(answer.status).toBe(500)
    expect(answer.body).not.toMatch(CONTENT)
    expect(Date.now() - asked).toBeLessThan(10_000)
  } finally {
    await hanging.stop()
    await database.close()
  }
})

test.describe('signing in', () => {
  test('leads back to the wanted page, with its search, in its language', async ({ page }) => {
    const { email } = await member('returning')
    await page.goto(at('/bn/words?page=4'))
    await expect(page).toHaveURL(/\/bn\/login\?next=/)

    await signIn(page, { email, password: 'not-the-password' })
    await expect(page.getByTestId('login-error')).toBeVisible()
    await signIn(page, { email, password: PASSWORD })

    await expect(page).toHaveURL(at('/bn/words?page=4'))
    await page.goto(at('/en'))
    await page.getByTestId('logout').click()
    await expect(page).toHaveURL(/\/en\/login/)
  })

  test('leads to no other site', async ({ browser }) => {
    const { email } = await member('astray')
    for (const next of ['//www.example.com', '/\\www.example.com', '%2F%2Fwww.example.com', 'https://www.example.com/en', '/%09/www.example.com', 'javascript:alert(1)']) {
      const page = await (await browser.newContext()).newPage()
      await page.goto(at(`/en/login?next=${next.startsWith('%') ? next : encodeURIComponent(next)}`))
      await signIn(page, { email, password: PASSWORD })
      await expect(page, next).toHaveURL(at('/en'))
      await page.context().close()
    }
  })

  test('is asked for where the session ended between two steps within the site, with what was typed kept', async ({ context, page }) => {
    const { admin, email, id } = await member('interrupted')
    await page.goto(at('/en/login'))
    await signIn(page, { email, password: PASSWORD })
    await expect(page.getByTestId('account-signed-in')).toBeVisible()
    await page.goto(at(WORD))
    await page.getByTestId('feedback-disclosure').click()
    await page.getByRole('textbox', { name: 'What went wrong?' }).fill('The CEFR level looks too low for this entry.')

    await api('PATCH', `users/${id}`, { accountStatus: 'suspended' }, admin)
    await page.getByTestId('feedback-submit').click()

    // The report form says so itself (#162): the page and what was typed stay.
    await expect(page.getByTestId('session-ended-here')).toContainText('Your session has ended, so this was not saved.')
    await expect(page.getByRole('textbox', { name: 'What went wrong?' })).toHaveValue('The CEFR level looks too low for this entry.')
    await expect(page).toHaveURL(at(WORD))
    const [other] = await Promise.all([context.waitForEvent('page'), page.getByTestId('feedback-form').getByRole('link', { name: /Sign in/ }).click()])
    await expect(other.getByTestId('login-form')).toBeVisible()
  })

  test('that ends is said by a button of the header too', async ({ page }) => {
    const { admin, email, id } = await member('leaving')
    await page.goto(at('/en/login'))
    await signIn(page, { email, password: PASSWORD })
    await expect(page.getByTestId('account-signed-in')).toBeVisible()

    await api('PATCH', `users/${id}`, { accountStatus: 'suspended' }, admin)
    await page.getByTestId('logout').click()

    await expect(page.getByRole('heading', { name: 'Your session has ended' })).toBeVisible()
  })

  test('that ends in the middle of an exercise loses no answer', async ({ context, page }) => {
    const { admin, email, id } = await member('exercising')
    await page.goto(at('/en/login?next=/en/grammar/personal-pronouns'))
    await signIn(page, { email, password: PASSWORD })
    const exercises = page.getByRole('region', { name: 'Exercises' })
    await exercises.getByRole('textbox', { name: 'Blank 1' }).fill('ich')

    // A new password ends every session.
    const password = 'another-long-enough-password'
    await api('PATCH', `users/${id}`, { password }, admin)
    await exercises.getByRole('button', { name: 'Check' }).click()
    const unsaved = page.getByTestId('exercise-results-unsaved')
    await expect(unsaved).toContainText('You seem to be signed out')

    const [other] = await Promise.all([context.waitForEvent('page'), unsaved.getByRole('link', { name: /Sign in/ }).click()])
    await signIn(other, { email, password })
    await expect(other.getByTestId('account-signed-in')).toBeVisible()
    await unsaved.getByRole('button', { name: 'Save again' }).click()
    await expect(unsaved).toHaveCount(0)
    const kept = await api('GET', `exercise-results?where[learner][equals]=${id}`, undefined, admin)
    expect(JSON.parse(kept.body).totalDocs).toBe(1)
  })

  test('opens every page, and leaving for good ends at the sign-in page', async ({ page }) => {
    // It walks every site page (72 s alone, more with each feature's pages and under load).
    test.setTimeout(240_000)
    const { email } = await member('everywhere')
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`))
    page.on('response', (response) => {
      if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
    })
    await page.goto(at('/en/login'))
    await signIn(page, { email, password: PASSWORD })
    await expect(page.getByTestId('account-signed-in')).toBeVisible()

    for (const path of SITE_PAGES) {
      await page.goto(at(`/en/${path}`), { waitUntil: 'networkidle' })
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      await expect(page.locator('a[href$="/signup"]'), path).toHaveCount(0)
    }
    // A member without the exam feature has no exam pages (#166), and only admins have the design gallery (#168).
    expect(problems).toEqual(SITE_PAGES.filter(isHiddenFromMembers).map((path) => `404 ${at(`/en/${path}`)}`))

    await page.goto(at('/en/settings'))
    await page.getByLabel('Your password').fill(PASSWORD)
    await page.getByRole('checkbox', { name: 'I understand that my account and my data are deleted for good.' }).check()
    await page.getByRole('button', { name: 'Delete my account' }).click()
    await expect(page.getByTestId('account-deleted')).toBeVisible()
    await expect(page).toHaveURL(/\/en\/login/)
  })
})

const invitation = {
  bn: { choose: 'ভাষাবিদে স্বাগতম', subject: 'ভাষাবিদে আপনাকে আমন্ত্রণ' },
  en: { choose: 'Welcome to Vashabid', subject: 'You are invited to Vashabid' },
}

test.describe('an invitation', () => {
  for (const locale of ['en', 'bn'] as const) {
    test(`brings a person from the admin area to their first page (${locale})`, async ({ browser, page }) => {
      const email = uniqueEmail(`invited-${locale}`)
      await signInToAdmin(page)
      await page.goto(at('/admin/collections/users/create'))
      await expect(page.getByRole('region', { name: 'Invitation' })).toContainText('You set no password')
      await expect(page.locator('input[type="password"]:visible')).toHaveCount(0)
      await page.locator('input[name="email"]').fill(email)
      if (locale === 'bn') {
        await page.locator('#field-uiLocale').getByRole('combobox').click()
        await page.getByRole('option', { name: 'বাংলা' }).or(page.getByRole('option', { name: 'Bangla' })).first().click()
      }
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page).toHaveURL(/\/users\/\d+/)

      const [first] = await mail.to(email)
      expect(first.subject).toBe(invitation[locale].subject)
      expect(linkIn(first)).toContain(at(`/${locale}/invitation?token=`))
      const box = page.getByRole('region', { name: 'Invitation' })
      await expect(async () => {
        await page.reload()
        await expect(box).toContainText('Sent. The link works until', { timeout: 2_000 })
      }).toPass({ timeout: 15_000 })
      await box.getByRole('button', { name: 'Send the invitation again' }).click()
      await expect(box.getByRole('status')).toContainText('The invitation is sent.')
      const second = (await mail.to(email, 2))[1]

      const person = await (await browser.newContext()).newPage()
      await person.goto(linkIn(first))
      await expect(person.getByTestId('dead-link')).toBeVisible()
      await person.goto(linkIn(second))
      await expect(person.getByRole('heading', { level: 1, name: invitation[locale].choose })).toBeVisible()
      // The form names the account the link is for, masked (#170).
      await expect(person.getByTestId('link-for')).toContainText(`i•••@${email.split('@')[1]}`)
      await person.locator('input[name="password"]').fill('short')
      await person.getByTestId('new-password-submit').click()
      await expect(person.locator('input[name="password"]')).toHaveValue('')
      await person.locator('input[name="password"]').fill(PASSWORD)
      await person.getByTestId('new-password-submit').click()
      // Signed in by the link, and led to the onboarding, which a new account has not done (#170).
      await expect(person).toHaveURL(at(`/${locale}/onboarding`))
      await expect(person.getByTestId('account-signed-in')).toBeVisible()
      await person.goto(linkIn(second))
      await expect(person.getByTestId('dead-link')).toBeVisible()

      await person.context().clearCookies()
      await person.goto(at(`/${locale}/login`))
      await signIn(person, { email, password: PASSWORD })
      await expect(person).toHaveURL(at(`/${locale}`))
      await expect(person.getByTestId('confirm-address-reminder')).toHaveCount(0)
      await person.context().close()

      await page.reload()
      await expect(page.getByRole('heading', { name: email })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Invitation' })).toHaveCount(0)
    })
  }

  test("ends somebody else's session in the same browser, and says so before", async ({ context, page }) => {
    const other = await member('other', { displayName: 'Somebody Else' })
    const email = uniqueEmail('invited-there')
    await api('POST', 'users', { email, role: 'learner', supportMode: 'en', uiLocale: 'en' }, other.admin)
    await context.addCookies([{ name: 'payload-token', url: at('/'), value: other.token }])

    await page.goto(linkIn((await mail.to(email))[0]))
    await expect(page.getByTestId('signed-in-here')).toContainText('signed in as Somebody Else')
    await page.locator('input[name="password"]').fill(PASSWORD)
    await page.getByTestId('new-password-submit').click()

    // The browser is the new person's now; the other one's session is over (#170).
    await expect(page).toHaveURL(at('/en/onboarding'))
    expect((await send(app.port, '/en/words', { headers: cookieOf(other.token) })).status).toBe(307)
    await expect(page.getByTestId('account-signed-in')).not.toContainText('Somebody Else')
  })

  test('that the mail server refuses is said to the admin', async ({ page }) => {
    mail.setMood('refuses')
    const { doc } = JSON.parse(
      (await api('POST', 'users', { email: uniqueEmail('refused'), role: 'learner', supportMode: 'en', uiLocale: 'en' }, cookieOf(await tokenOf(ADMIN)))).body,
    )
    await signInToAdmin(page)
    await page.goto(at(`/admin/collections/users/${doc.id}`))

    const box = page.getByRole('region', { name: 'Invitation' })
    await expect(async () => {
      await page.reload()
      await expect(box).toContainText('Nothing was sent: the mail server did not take the email', { timeout: 2_000 })
    }).toPass({ timeout: 15_000 })
    await box.getByRole('button').click()
    await expect(box.getByRole('status')).toContainText('Nothing was sent')
  })
})

test('an invited person with the exam feature comes from the link to the exam area, with the exam as their goal, and back to it (#136)', async ({ page }) => {
  const email = uniqueEmail('invited-exam')
  const made = await api(
    'POST',
    'users',
    { displayName: 'Invited', email, exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1', role: 'learner', supportMode: 'en', uiLocale: 'en' },
    cookieOf(await tokenOf(ADMIN)),
  )
  expect(made.status).toBe(201)
  await page.goto(linkIn((await mail.to(email))[0]))
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.getByTestId('new-password-submit').click()
  // Signed in by the link, and led to the onboarding (#170).
  await expect(page).toHaveURL(at('/en/onboarding'))
  // They were invited for the exam, so that is their goal unless they choose another.
  await expect(page.getByRole('combobox', { name: 'Why are you learning German?' })).toHaveValue('exam')
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(at('/en/exams/dtz-b1'))
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()

  await page.context().clearCookies()
  await page.goto(at('/en/login'))
  await signIn(page, { email, password: PASSWORD })
  await expect(page).toHaveURL(at('/en/exams/dtz-b1'))
})

test('an admin switches a feature on for one account, and nobody else sees it', async ({ browser, page }) => {
  const { admin, email, id, token } = await member('features')
  await signInToAdmin(page)
  await page.goto(at(`/admin/collections/users/${id}`))
  await page.locator('#field-features').getByRole('combobox').click()
  await page.getByRole('option', { name: 'AI' }).click()
  await saveAccount(page)

  expect(JSON.parse((await api('GET', `users/${id}`, undefined, admin)).body).features).toEqual(['ai'])
  expect(JSON.parse((await api('GET', 'users/me', undefined, cookieOf(token))).body).user).not.toHaveProperty('features')
  await api('PATCH', `users/${id}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] }, cookieOf(token))
  const download = JSON.parse((await send(app.port, '/en/settings/data', { headers: cookieOf(token) })).body)
  expect(download.account).toMatchObject({ email, features: ['ai'] })

  const editor = await member('feature-editor', { role: 'editor' })
  const theirs = await editorPage(browser, editor.email)
  await theirs.goto(at(`/admin/collections/users/${id}`))
  await expect(theirs.locator('#field-displayName')).toBeVisible()
  await expect(theirs.locator('#field-features')).toHaveCount(0)
  await theirs.context().close()
})

async function editorPage(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage()
  await page.goto(at('/admin/login'))
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  return page
}

test.describe('closed sign-up alone, without email settings', () => {
  let open: typeof app
  test.beforeAll(async () => {
    const noEmail = Object.fromEntries(Object.keys(emailEnv(0)).map((name) => [name, '']))
    open = await startApp({ ...noEmail, SIGNUP: 'invitation' })
  })
  test.afterAll(() => open?.stop())
  const there = (path: string) => `http://localhost:${open.port}${path}`

  test('leaves the site open, says how to get an account, and no link leads to sign-up', async ({ page }) => {
    for (const [locale, title] of [['en', 'Accounts are by invitation'], ['bn', 'অ্যাকাউন্ট শুধু আমন্ত্রণের মাধ্যমে']] as const) {
      await page.goto(there(`/${locale}/signup`))
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      await expect(page.locator('input[name="password"]')).toHaveCount(0)
    }
    for (const path of SITE_PAGES.filter((path) => !['confirm-address', 'forgot-password', 'invitation', 'reset-password', 'weekly-email'].includes(path))) {
      const answer = await send(open.port, `/en/${path}`.replace(/\/$/, ''))
      // A visitor has no exam pages (#166) and no design gallery (#168).
      expect({ path, status: isHiddenFromMembers(path) ? answer.status === 404 : answer.status < 400 }).toEqual({ path, status: true })
      expect(answer.body.match(/href="[^"]*signup[^"]*"/g) ?? [], path).toEqual([])
      expect(answer.headers['x-robots-tag']).toBeUndefined()
    }
  })

  test('makes no account for anybody but an admin, by any way in', async () => {
    const wanted = () => ({ displayName: 'Uninvited', email: uniqueEmail('uninvited'), password: PASSWORD, supportMode: 'en', uiLocale: 'en' })
    const learner = cookieOf(await tokenOf({ email: 'learner@vashabid.local', password: 'seeded-learner-password' }, open.port))
    const admin = cookieOf(await tokenOf(ADMIN, open.port))
    const count = async () => JSON.parse((await api('GET', 'users/count', undefined, admin, open.port)).body).totalDocs
    const before = await count()

    for (const headers of [{}, learner]) {
      expect((await api('POST', 'users', wanted(), headers, open.port)).status).toBe(403)
      expect((await api('POST', 'users/first-register', wanted(), headers, open.port)).status).toBeGreaterThanOrEqual(400)
      const query = `mutation { createUser(data: { email: "${uniqueEmail('graph')}", password: "${PASSWORD}" }) { id } }`
      expect((await api('POST', 'graphql', { query }, headers, open.port)).status).toBeGreaterThanOrEqual(400)
    }
    const manifest = JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8')) as { node: Record<string, { exportedName: string }> }
    const [signup] = Object.entries(manifest.node).find(([, { exportedName }]) => exportedName === 'signup') ?? ['']
    const form = new FormData()
    for (const [name, value] of Object.entries({ ...wanted(), locale: 'en' })) form.set(`1_${name}`, value)
    form.set('0', '[{"status":"idle"},"$K1"]')
    const answer = await fetch(there('/en/login'), { body: form, headers: { 'next-action': signup }, method: 'POST', redirect: 'manual' })
    expect(answer.headers.get('x-action-redirect')).toContain('/en/signup')

    expect(await count()).toBe(before)
  })

  test('tells the admin that nothing was sent, and an admin sets the password instead', async ({ page }) => {
    const email = uniqueEmail('by-hand')
    await page.goto(there('/admin/login'))
    await page.getByLabel('Email').fill(ADMIN.email)
    await page.getByLabel('Password').fill(ADMIN.password)
    await page.getByRole('button', { name: 'Login' }).click()
    await expect(page).toHaveURL(/\/admin$/)
    await page.goto(there('/admin/collections/users/create'))
    await expect(page.getByRole('region', { name: 'Invitation' })).toContainText('nothing will be sent')
    await page.locator('input[name="email"]').fill(email)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page).toHaveURL(/\/users\/\d+/)
    await page.reload()
    await expect(page.getByRole('region', { name: 'Invitation' })).toContainText('no invitation was sent')

    await page.getByRole('button', { name: 'Change Password' }).click()
    await page.locator('input[name="password"]').fill(PASSWORD)
    await page.locator('input[name="confirm-password"]').fill(PASSWORD)
    await saveAccount(page)
    expect(await tokenOf({ email, password: PASSWORD }, open.port)).toBeTruthy()
  })
})

test('a setting with another value stops the app at start, by name', async () => {
  await expect(startApp({ SIGNUP: 'closed' }).then((running) => running.stop())).rejects.toThrow(/exit code [1-9]\d*[^]*SIGNUP/)
  await expect(startApp({ MEMBERS_ONLY: 'yes' }).then((running) => running.stop())).rejects.toThrow(/exit code [1-9]\d*[^]*MEMBERS_ONLY/)
})
