import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test'

import { tone } from '../../src/features/voice-samples/test-support/tones'
import { hasBuild, send, startApp } from './support/app-server'
import { policyErrors } from './support/policy-errors'

// Guided voice samples (#133), with Chromium's fake microphone.

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const PASSWORD = 'a-long-enough-password'
const PAGE = '/en/exams/dtz-b1/voice-samples'
/** The site on an address without HTTPS, where browsers offer no microphone. */
const PLAIN_HTTP_HOST = 'vashabid.example'
const PHONE = { height: 740, width: 375 }

/** Chromium with a fake microphone, whose question is answered for the learner. */
const browserWhere = (answer: 'allowed' | 'denied') => ({
  args: [
    '--use-fake-device-for-media-stream',
    `--use-fake-ui-for-media-stream${answer === 'denied' ? '=deny' : ''}`,
    `--host-resolver-rules=MAP ${PLAIN_HTTP_HOST} 127.0.0.1`,
  ],
})

test.use({ launchOptions: browserWhere('allowed'), viewport: PHONE })

let admin: APIRequestContext
const made: number[] = []

test.beforeAll(async ({ baseURL, playwright }) => {
  admin = await playwright.request.newContext({ baseURL })
  expect((await admin.post('/api/users/login', { data: ADMIN })).ok()).toBe(true)
})

test.afterAll(async () => {
  for (const id of made) await admin.delete(`/api/users/${id}`)
  await admin.dispose()
})

interface Account {
  email: string
  id: number
}

async function account(name: string, { exam = true } = {}): Promise<Account> {
  const email = `voice-${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  const answer = await admin.post('/api/users', {
    data: {
      accountStatus: 'active',
      displayName: 'Voice Learner',
      email,
      password: PASSWORD,
      role: 'learner',
      supportMode: 'en',
      uiLocale: 'en',
      ...(exam && { exams: ['dtz-b1', 'lid'], features: [], startPage: 'dtz-b1' }),
    },
  })
  expect(answer.status()).toBe(201)
  const { id } = (await answer.json()).doc
  made.push(id)
  return { email, id }
}

async function logIn(page: Page, { email }: Account) {
  await page.goto('/en/login')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.getByTestId('login-submit').click()
  await expect(page).not.toHaveURL(/\/login/)
}

async function signedIn(browser: Browser, who: Account, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext({ viewport: PHONE, ...options })
  const page = await context.newPage()
  await logIn(page, who)
  return { context, page }
}

const step = (page: Page) => page.getByTestId('voice-sample-step')
const sent = (page: Page) => page.getByRole('region', { name: 'Your sent recordings' })
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 2, name })
const notice = (page: Page) => page.getByTestId('voice-sample-notice')

async function agreeAndBegin(page: Page) {
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Go to the first recording' }).click()
}

async function record(page: Page, name: 'Record again' | 'Start recording' = 'Start recording') {
  await page.getByRole('button', { name }).click()
  await expect(page.getByRole('timer')).toContainText('0:01 of 2:00')
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await expect(page.getByRole('status')).toContainText('It has not been sent yet')
}

async function recordAndSend(page: Page) {
  await record(page)
  await page.getByRole('button', { name: 'Send recording' }).click()
}

/** Plays a sample in the page; answers whether it got anywhere. */
const plays = (page: Page, which: number) =>
  sent(page)
    .locator('audio')
    .nth(which)
    .evaluate(async (audio: HTMLAudioElement) => {
      await audio.play()
      await new Promise((resolve) => setTimeout(resolve, 400))
      return audio.error === null && audio.currentTime > 0
    })

/** The uploads the page makes. */
function uploads(context: BrowserContext) {
  const sizes: number[] = []
  context.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/voice-samples/audio')) sizes.push(Number(new URL(request.url()).searchParams.get('size')))
  })
  return sizes
}

test('on a phone, a learner makes the three recordings, leaves in between, and replaces and deletes one', async ({ context, page }) => {
  test.slow()
  const problems = policyErrors(context)
  const sizes = uploads(context)
  const learner = await account('guided')
  await logIn(page, learner)

  await page.goto('/exams/dtz-b1/voice-samples')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/voice-samples$/)
  await expect(page.getByText(/stored on this site's own server/)).toBeVisible()
  await page.getByRole('button', { name: 'Go to the first recording' }).click()
  await expect(page.getByTestId('voice-sample-agree')).toBeVisible()
  await agreeAndBegin(page)

  // The text stays in view while recording, and the button to stop is on the screen wherever the learner reads.
  await expect(heading(page, 'Read aloud')).toBeFocused()
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByText(/Guten Tag, mein Name ist Anna Berger/)).toBeVisible()
  await heading(page, 'Read aloud').scrollIntoViewIfNeeded()
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('timer')).toContainText('0:01 of 2:00')
  await page.getByRole('button', { name: 'Stop recording' }).click()
  // It can be heard before anything is sent.
  const own = step(page).locator('audio')
  await expect.poll(() => own.evaluate((audio: HTMLAudioElement) => audio.readyState)).toBeGreaterThan(0)
  await record(page, 'Record again')
  expect(sizes).toEqual([])

  await page.getByRole('button', { name: 'Send recording' }).click()
  await expect(heading(page, 'Introduce yourself')).toBeFocused()
  await expect(page.getByText('Recording 1 has been sent.')).toBeVisible()
  expect(sizes).toHaveLength(1)
  expect(sizes[0]).toBeGreaterThan(500)

  // Away and back: the first is there, the second is next.
  await page.goto('/en')
  await page.goto(PAGE)
  await expect(heading(page, 'Introduce yourself')).toBeVisible()
  await expect(sent(page).getByRole('listitem')).toHaveCount(1)
  expect(await plays(page, 0)).toBe(true)
  for (const cue of ['Name', 'Herkunft', 'Wohnort', 'Familie', 'Sprachen', 'Arbeit oder Beruf', 'Hobbys']) {
    await expect(step(page).getByText(cue, { exact: true })).toBeVisible()
  }
  await recordAndSend(page)
  await expect(page.getByText('Was haben Sie am letzten Wochenende gemacht?')).toBeVisible()
  await recordAndSend(page)
  await expect(heading(page, 'Thank you!')).toBeVisible()
  await expect(sent(page).getByRole('listitem')).toHaveCount(3)

  const rows = async () => (await (await admin.get(`/api/voice-samples?where[learner][equals]=${learner.id}&sort=id`)).json()).docs
  const before = await rows()
  expect(before).toHaveLength(3)
  expect(before[0]).toMatchObject({ agreedAt: expect.any(String), step: 'read-aloud', type: 'audio/webm' })

  await sent(page).getByRole('button', { name: 'Replace: Introduce yourself' }).click()
  await recordAndSend(page)
  await expect(heading(page, 'Thank you!')).toBeVisible()
  const after = await rows()
  expect(after.map(({ id }: Account) => id)).not.toContain(before[1].id)
  expect(after).toHaveLength(3)
  expect((await page.request.get(`${PAGE}/audio/${before[1].id}`)).status()).toBe(404)

  await sent(page).getByRole('button', { name: 'Delete: Read aloud' }).click()
  await sent(page).getByRole('button', { name: 'Yes, delete' }).click()
  await expect(page.getByText('The recording has been deleted.')).toBeVisible()
  await expect(heading(page, 'Read aloud')).toBeVisible()
  expect(await rows()).toHaveLength(2)

  // Nothing is wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  expect(problems).toEqual([])
})

test('a recording that could not be sent is still there to send again', async ({ context, page }) => {
  const learner = await account('offline')
  await logIn(page, learner)
  await page.goto(PAGE)
  await agreeAndBegin(page)
  await record(page)

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Send recording' }).click()
  await expect(notice(page)).toContainText('the connection was lost. It is still here')
  await context.setOffline(false)

  // Signed out meanwhile, on another tab.
  const cookies = await context.cookies()
  await context.clearCookies()
  await page.getByRole('button', { name: 'Send again' }).click()
  await expect(notice(page)).toContainText('You are not signed in any more. Your recording is still here')
  await context.addCookies(cookies)

  await page.getByRole('button', { name: 'Send again' }).click()
  await expect(heading(page, 'Introduce yourself')).toBeVisible()
})

test('a learner who refuses the microphone, or has none without HTTPS, is told what to do', async ({ baseURL, page, playwright }) => {
  const learner = await account('refusing')
  const browser = await playwright.chromium.launch(browserWhere('denied'))
  try {
    const { page: refusing } = await signedIn(browser, learner, { baseURL })
    await refusing.goto(PAGE)
    await agreeAndBegin(refusing)
    await refusing.getByRole('button', { name: 'Start recording' }).click()
    await expect(notice(refusing)).toContainText('The microphone is blocked. Allow it for this site')
  } finally {
    await browser.close()
  }

  await logIn(page, learner)
  const [cookie] = (await page.context().cookies()).filter(({ name }) => name === 'payload-token')
  await page.context().addCookies([{ ...cookie, domain: PLAIN_HTTP_HOST }])
  const address = new URL(PAGE, baseURL)
  address.hostname = PLAIN_HTTP_HOST
  await page.goto(address.href)
  await agreeAndBegin(page)
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(notice(page)).toContainText('starts with https://')
})

test('the microphone works when the learner comes from a page that may not use it, without loading this one', async ({ page }) => {
  await logIn(page, await account('arriving'))
  // As a server action that redirects, and a `Link`, do it.
  await page.evaluate((address) => {
    Object.assign(window, { stayed: true })
    ;(window as unknown as { next: { router: { push(to: string): void } } }).next.router.push(address)
  }, PAGE)
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`))
  await expect.poll(() => page.evaluate(() => 'stayed' in window).catch(() => true)).toBe(false)
  await agreeAndBegin(page)
  await record(page)
})

test('from here a link leads on to a word, whose recording plays', async ({ context, page }) => {
  const problems = policyErrors(context)
  await page.route('https://upload.wikimedia.org/**', (route) => route.fulfill({ body: tone('ogg'), contentType: 'audio/ogg' }))
  await logIn(page, await account('moving-on'))
  await page.goto(PAGE)
  await expect(page.getByRole('checkbox')).toBeEnabled()
  // As a `Link` does: the browser keeps the policy of the page it loaded.
  await page.evaluate(() => {
    Object.assign(window, { stayed: true })
    ;(window as unknown as { next: { router: { push(to: string): void } } }).next.router.push('/en/words/der-mann')
  })
  const player = page.locator('audio[src^="https://upload.wikimedia.org"]').first()
  await expect(player).toBeVisible()
  expect(await page.evaluate(() => 'stayed' in window)).toBe(true)
  await player.evaluate((audio: HTMLAudioElement) => ((audio.muted = true), audio.play()))
  await expect.poll(() => player.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0)
  expect(problems).toEqual([])
})

test('deleting the last sample withdraws the agreement, also for another tab that holds a recording', async ({ context, page }) => {
  const learner = await account('two-tabs')
  await logIn(page, learner)
  await page.goto(PAGE)
  await agreeAndBegin(page)
  await recordAndSend(page)
  await expect(heading(page, 'Introduce yourself')).toBeVisible()
  await record(page)

  const other = await context.newPage()
  await other.goto(PAGE)
  await sent(other).getByRole('button', { name: 'Delete: Read aloud' }).click()
  await sent(other).getByRole('button', { name: 'Yes, delete' }).click()
  await expect(other.getByText('The recording has been deleted.')).toBeVisible()
  await expect(heading(other, 'What happens to your recordings')).toBeFocused()
  await other.close()

  await page.getByRole('button', { name: 'Send recording' }).click()
  await expect(notice(page)).toContainText('your agreement has ended. Your recording is still here')
  const samples = async () => (await (await admin.get(`/api/voice-samples?where[learner][equals]=${learner.id}`)).json()).totalDocs
  expect(await samples()).toBe(0)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Send again' }).click()
  await expect(page.getByText('Recording 2 has been sent.')).toBeVisible()
  expect(await samples()).toBe(1)
})

test('a learner can delete what they sent after an admin has switched the page off for them', async ({ page }) => {
  const learner = await account('switched-off')
  await logIn(page, learner)
  await page.goto(PAGE)
  await agreeAndBegin(page)
  const agreed = Date.now()
  await recordAndSend(page)
  await expect(heading(page, 'Introduce yourself')).toBeVisible()
  const [row] = (await (await admin.get(`/api/voice-samples?where[learner][equals]=${learner.id}`)).json()).docs
  expect(Math.abs(Date.parse(row.agreedAt) - agreed)).toBeLessThan(2000)
  expect(Date.parse(row.agreedAt)).toBeLessThan(Date.parse(row.sentAt))

  // One waits to be sent when it happens.
  await record(page)
  expect((await admin.patch(`/api/users/${learner.id}`, { data: { exams: [] } })).ok()).toBe(true)
  await page.getByRole('button', { name: 'Send recording' }).click()
  await expect(notice(page)).toContainText('This page has been switched off for your account')
  expect((await page.request.get(`${PAGE}/audio/${row.id}`)).status()).toBe(404)

  await page.reload()
  await expect(page.getByText("you can't make new recordings")).toBeVisible()
  await expect(page.getByRole('button', { name: /Start recording|Replace/ })).toHaveCount(0)
  await sent(page).getByRole('button', { name: 'Delete: Read aloud' }).click()
  await sent(page).getByRole('button', { name: 'Yes, delete' }).click()
  await expect(page.getByText('The recording has been deleted.')).toBeVisible()
  expect((await (await admin.get(`/api/voice-samples?where[learner][equals]=${learner.id}`)).json()).totalDocs).toBe(0)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
})

test('for a visitor, an account without the feature and another learner there is no page and no sound', async ({ browser, page, request }) => {
  const [learner, other, without] = [await account('owner'), await account('other'), await account('without', { exam: false })]
  await logIn(page, learner)
  const upload = (from: APIRequestContext) =>
    from.post(`${PAGE}/audio?agreed=yes&agreedAt=${new Date().toISOString()}&seconds=1&size=${tone('mp4').length}&step=read-aloud`, {
      data: tone('mp4'),
      headers: { 'Content-Type': 'application/octet-stream' },
    })
  const kept = await upload(page.request)
  expect(kept.status()).toBe(201)
  const sound = `${PAGE}/audio/${(await kept.json()).sample.id}`
  const heard = await page.request.get(sound)
  expect(await heard.body()).toEqual(tone('mp4'))
  expect(heard.headers()).toMatchObject({ 'cache-control': 'private, no-store', 'content-security-policy': expect.stringMatching(/^default-src 'none'/), 'content-type': 'audio/mp4' })
  // An admin can get it, to test with.
  expect((await admin.get(sound)).status()).toBe(200)

  const noFeature = (await signedIn(browser, without)).page
  const stranger = (await signedIn(browser, other)).page
  for (const from of [request, noFeature.request]) {
    // As for every address of the site without a page: Next.js has begun to answer by then, so the status is 200.
    const answer = await (await from.get(PAGE)).text()
    expect(answer).toContain('Page not found')
    // Not its title: the texts of every page's client components go out with each page.
    expect(answer).not.toContain('voice-samples-page')
    expect((await upload(from)).status()).toBe(404)
    expect((await from.get(sound)).status()).toBe(404)
  }
  await noFeature.goto(PAGE)
  await expect(noFeature.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  expect((await stranger.request.get(sound)).status()).toBe(404)
  await stranger.goto(PAGE)
  await expect(sent(stranger)).toHaveCount(0)
  await noFeature.context().close()
  await stranger.context().close()
})

test('the Bangla page guides in Bangla, with the German texts as they are', async ({ page }) => {
  await logIn(page, await account('bangla'))
  await page.goto('/bn/exams/dtz-b1/voice-samples')
  await expect(page.getByRole('heading', { level: 1, name: 'তিনটি ছোট রেকর্ডিং' })).toBeVisible()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'প্রথম রেকর্ডিংয়ে যান' }).click()
  await expect(page.getByText(/Guten Tag, mein Name ist Anna Berger/)).toBeVisible()
  await page.getByRole('button', { name: 'রেকর্ড শুরু করুন' }).click()
  await expect(page.getByRole('timer')).toContainText('০:০১ / ২:০০')
  await page.getByRole('button', { name: 'রেকর্ড থামান' }).click()
  await expect(page.getByRole('button', { name: 'রেকর্ডিং পাঠান' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})

// As the site runs on a public address: only `localhost` may use `/api`, and `127.0.0.1` stands for everybody's host.
test.describe('on a public host of a private installation', () => {
  test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

  let app: Awaited<ReturnType<typeof startApp>>
  test.beforeAll(async () => {
    app = await startApp({ HTTPS_ONLY: 'true', MEMBERS_ONLY: 'true', PRIVATE_HOSTS: 'localhost' })
  })
  test.afterAll(() => app?.stop())

  const MB = 1024 * 1024
  /** A recording with silence after its end, up to a size. */
  const padded = (size: number) => Buffer.concat([tone('mp4')], size)

  test('a link leads through signing in to the page, where the microphone works, and everything does without the API', async ({ browser }) => {
    test.slow()
    const learner = await account('public')
    const context = await browser.newContext({ baseURL: `http://127.0.0.1:${app.port}`, viewport: PHONE })
    const page = await context.newPage()
    const asked: string[] = []
    page.on('request', (request) => asked.push(new URL(request.url()).pathname))

    await page.goto('/exams/dtz-b1/voice-samples')
    await page.locator('input[name="email"]').fill(learner.email)
    await page.locator('input[name="password"]').fill(PASSWORD)
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(new RegExp(`${PAGE}$`))
    await agreeAndBegin(page)
    await recordAndSend(page)
    await expect(heading(page, 'Introduce yourself')).toBeVisible()
    expect(await plays(page, 0)).toBe(true)
    await sent(page).getByRole('button', { name: 'Delete: Read aloud' }).click()
    await sent(page).getByRole('button', { name: 'Yes, delete' }).click()
    await expect(page.getByText('The recording has been deleted.')).toBeVisible()
    expect(asked.filter((path) => path.startsWith('/api'))).toEqual([])
    await context.close()
  })

  test('takes recordings up to 10 MB through the proxy, and plays them in parts', async ({ browser }) => {
    const learner = await account('large')
    const { context } = await signedIn(browser, learner)
    const token = (await context.cookies()).find(({ name }) => name === 'payload-token')?.value
    await context.close()
    const headers = { cookie: `payload-token=${token}`, host: `127.0.0.1:${app.port}` }
    const upload = (body: Buffer) =>
      send(app.port, `${PAGE}/audio?agreed=yes&agreedAt=${new Date().toISOString()}&seconds=100&size=${body.length}&step=weekend`, {
        body,
        headers: { ...headers, 'content-type': 'application/octet-stream' },
        method: 'POST',
      })

    for (const size of [9 * MB, 10 * MB]) {
      const recording = padded(size)
      const kept = await upload(recording)
      expect(kept.status, kept.body).toBe(201)
      const sound = `${PAGE}/audio/${JSON.parse(kept.body).sample.id}`
      const whole = await send(app.port, sound, { headers })
      expect(whole.headers).toMatchObject({ 'accept-ranges': 'bytes', 'content-type': 'audio/mp4' })
      expect(Buffer.from(whole.body, 'latin1').equals(recording)).toBe(true)
      // What an iPhone asks for first, and then.
      const first = await send(app.port, sound, { headers: { ...headers, range: 'bytes=0-1' } })
      expect(first.body).toBe(recording.toString('latin1', 0, 2))
      expect(first).toMatchObject({ headers: { 'content-range': `bytes 0-1/${size}`, 'content-type': 'audio/mp4' }, status: 206 })
      const rest = await send(app.port, sound, { headers: { ...headers, range: `bytes=${size - 500}-` } })
      expect(rest.body).toHaveLength(500)
      expect(rest).toMatchObject({ headers: { 'content-range': `bytes ${size - 500}-${size - 1}/${size}` }, status: 206 })
    }
    const tooLarge = await upload(padded(10 * MB + 1))
    expect(tooLarge).toMatchObject({ body: JSON.stringify({ reason: 'too-large' }), status: 413 })

    // On no other address: neither the API nor the route for images, on no host.
    const [{ file, id }] = (await (await admin.get(`/api/voice-samples?where[learner][equals]=${learner.id}`)).json()).docs
    for (const path of [`/api/voice-samples/${id}`, `/api/voice-samples`, `/api/media/file/${file}`, `/api/media/file/voice-samples%2F${file}`, `/api/media/file/voice-samples/${file}`]) {
      expect((await send(app.port, path, { headers })).body, path).not.toContain('ftyp')
      if (!path.startsWith('/api/media/file/')) expect((await send(app.port, path, { headers })).status, path).toBe(404)
      else expect((await send(app.port, path, { headers: { ...headers, host: `localhost:${app.port}` } })).body, path).not.toContain('ftyp')
    }
  })
})
