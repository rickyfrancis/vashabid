import path from 'node:path'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { grants } from './support/grants'

/**
 * Behaviour changes of the exam area and the account flows (#170) on a narrow phone, in the production build: the exam
 * as home, the pages of the site inside the exam frame, the plan that ticks itself, and speaking practice without a
 * speech service (the app of the last test has none; Chromium's fake microphone plays a short recorded sentence).
 */
test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${path.resolve('tests/e2e/support/hallo.wav')}`],
  },
  viewport: { height: 740, width: 360 },
})

const password = 'a-long-enough-password'

async function asAdmin<T>(browser: Browser, baseURL: string | undefined, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext(baseURL ? { baseURL } : {})
  try {
    expect((await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })).ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

async function account(browser: Browser, name: string, features: string[], baseURL?: string) {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, baseURL, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
}

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

test('the exam is home: after signing in and from the logo; an account without the exam sees no change', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'flows-home', ['dtz-b1', 'lid']))
  // Signing in leads there already (#136); the exam stays home from the logo too.
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()

  await page.goto('/en/words')
  await page.getByTestId('site-header').getByRole('link', { name: 'Exam overview' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)

  const other = await browser.newPage()
  await signIn(other, await account(browser, 'flows-plain', []))
  await expect(other).toHaveURL(/\/en$/)
  await other.goto('/en/words')
  await expect(other.getByTestId('site-header').getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/en')
  await other.getByTestId('site-header').getByRole('link', { name: 'Home' }).click()
  await expect(other).toHaveURL(/\/en$/)
  await other.close()
})

test('word review and shadowing opened from the plan stand in the exam frame, with the way back; nobody else gets it', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'flows-frame', ['dtz-b1', 'lid']))
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)

  for (const where of ['/en/review?from=exam', '/en/shadowing?from=exam']) {
    await page.goto(where)
    await expect(page.getByTestId('exam-header')).toBeVisible()
    await expect(page.getByTestId('site-header')).toHaveCount(0)
    await fitsTheScreen(page)
    await page.getByTestId('back-to-exam').click()
    await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  }

  // The same pages elsewhere, and a value that is not on the list, stay as they are.
  for (const where of ['/en/review', '/en/review?from=https://example.org', '/en/review?from=exam&from=exam']) {
    await page.goto(where)
    await expect(page.getByTestId('site-header')).toBeVisible()
    await expect(page.getByTestId('back-to-exam')).toHaveCount(0)
  }

  const plain = await browser.newPage()
  await signIn(plain, await account(browser, 'flows-frame-plain', []))
  await expect(plain).toHaveURL(/\/en$/)
  await plain.goto('/en/review?from=exam')
  await expect(plain.getByTestId('site-header')).toBeVisible()
  await expect(plain.getByTestId('back-to-exam')).toHaveCount(0)
  await plain.close()
})

test('the plan ticks an entry when its task is finished, not when it is opened, and keeps a tick taken back by hand', async ({ browser, page }) => {
  test.slow()
  await signIn(page, await account(browser, 'flows-tick', ['dtz-b1', 'lid']))
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  const plan = page.getByRole('list', { name: 'Your plan for today' })
  const entry = plan.getByRole('listitem').filter({ has: page.getByRole('link', { name: /^Speaking for two/ }) })
  await expect(entry).toBeVisible()
  const box = entry.getByRole('checkbox')

  // Opening it ticks nothing.
  await entry.getByRole('link').click()
  await expect(page).toHaveURL(/\/exams\/dtz-b1\/practise\/speaking\/\d+$/)
  await page.getByLabel('Name of A').fill('Mina')
  await page.getByRole('button', { exact: true, name: 'Begin' }).click()
  await page.goto('/en/exams/dtz-b1')
  await expect(box).not.toBeChecked()

  // Finishing it does.
  await entry.getByRole('link').click()
  await page.getByLabel('Name of A').fill('Mina')
  await page.getByRole('button', { exact: true, name: 'Begin' }).click()
  for (let step = 0; step < 10; step += 1) {
    const finish = page.getByRole('button', { name: 'Finish' })
    if (await finish.isVisible()) break
    await page.evaluate(() => window.scrollTo({ behavior: 'instant', top: document.body.scrollHeight }))
    await page.getByRole('button', { exact: true, name: 'Next' }).click()
  }
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText('It is noted as done for today.')).toBeVisible()
  await page.goto('/en/exams/dtz-b1')
  await expect(box).toBeChecked()

  // Taken back by hand, and finished again: it stays as the learner left it.
  // The server action of the tick; the page also sends what it showed to be stored (#221).
  const saved = page.waitForResponse((response) => Boolean(response.request().headers()['next-action']))
  await box.uncheck()
  await saved
  await expect(box).not.toBeChecked()
  await page.reload()
  await expect(box).not.toBeChecked()
  await entry.getByRole('link').click()
  await page.getByLabel('Name of A').fill('Mina')
  await page.getByRole('button', { exact: true, name: 'Begin' }).click()
  for (let step = 0; step < 10; step += 1) {
    if (await page.getByRole('button', { name: 'Finish' }).isVisible()) break
    await page.evaluate(() => window.scrollTo({ behavior: 'instant', top: document.body.scrollHeight }))
    await page.getByRole('button', { exact: true, name: 'Next' }).click()
  }
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText('It is noted as done for today.')).toBeVisible()
  await page.goto('/en/exams/dtz-b1')
  await expect(box).not.toBeChecked()
})

test.describe('without a speech service', () => {
  test.skip(!hasBuild, 'needs the production build')
  let app: Awaited<ReturnType<typeof startApp>>
  let baseURL: string

  test.beforeAll(async () => {
    app = await startApp({ SPEECH_URL: '' })
    baseURL = `http://localhost:${app.port}`
  })
  test.afterAll(async () => {
    await app?.stop()
  })

  test('speaking practice records, plays back and compares with the model answer, sends nothing, and counts as practised', async ({ browser }) => {
    const email = await account(browser, 'flows-local', ['dtz-b1', 'lid'], baseURL)
    const id = await asAdmin(browser, baseURL, async (request) => {
      const found = await request.get(`/api/exam-tasks?where[title][equals]=${encodeURIComponent('Auf dem Markt')}&limit=1&depth=0`)
      return Number((await found.json()).docs[0].id)
    })
    const context = await browser.newContext({ baseURL })
    const page = await context.newPage()
    await signIn(page, email)
    await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)

    const sent: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'POST' && /recordings/.test(request.url())) sent.push(request.url())
    })
    await page.goto(`/en/exams/dtz-b1/practise/speaking/${id}/record`)
    await expect(page.getByText(/Writing down what you say is not available/)).toBeVisible()
    await fitsTheScreen(page)

    const first = page.locator('main ol > li').first()
    await expect(first.getByText('A model answer')).toHaveCount(0)
    await first.getByRole('button', { name: 'Start recording' }).click()
    await expect(first.getByRole('status')).toHaveText('Recording')
    await page.waitForTimeout(2_000)
    await first.getByRole('button', { name: 'Stop recording' }).click()
    await expect(first.getByLabel('Your recording')).toBeVisible()
    await expect(first.getByText('A model answer')).toBeVisible()
    await fitsTheScreen(page)

    await expect(page.getByText('Kept as practised today, without a transcript.')).toBeVisible()
    expect(sent).toEqual([])
    await context.close()
  })
})
