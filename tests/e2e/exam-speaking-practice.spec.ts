import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { grants } from './support/grants'

/**
 * Speaking tasks answered alone (#149), and Teil 3 with the AI partner (#155), on a narrow phone, in the production build: Chromium's fake microphone plays a
 * short recorded sentence, a stand-in for our speech service writes it down, and one for the AI's provider grades it.
 */
const viewport = { height: 740, width: 360 }
test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${path.resolve('tests/e2e/support/hallo.wav')}`],
  },
  viewport,
})

const password = 'a-long-enough-password'
/** What the stand-in hears in every recording: the speech recognition wrote "ss" for "ß". */
const HEARD = 'Guten Tag, ich heisse Ada und wohne in Kassel.'

/** Answers as our speech service does (`services/speech/app.py`), and counts what it got. */
function speechStandIn(): Promise<{ address: string; heard: () => number; server: Server }> {
  let heard = 0
  const server = createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/transcribe') return void response.writeHead(404).end()
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      heard += 1
      // Kept to try the real speech service with by hand (services/speech/README.md).
      mkdirSync('test-results', { recursive: true })
      writeFileSync(`test-results/speaking-recording-${heard}.webm`, Buffer.concat(chunks))
      const words = HEARD.split(' ').map((word, index) => ({ end: 0.4 + index * 0.45, start: 0.1 + index * 0.45, word }))
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ duration: 4, language_probability: 0.98, text: HEARD, words }))
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, heard: () => heard, server })))
}

async function asAdmin<T>(browser: Browser, baseURL: string, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ baseURL })
  try {
    expect((await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })).ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

async function learner(browser: Browser, baseURL: string, features: string[]) {
  const email = `exam-speaking-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, baseURL, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam speaker', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  const context = await browser.newContext({ baseURL, viewport })
  const page = await context.newPage()
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)
  return { context, page }
}

const taskId = (browser: Browser, baseURL: string, title: string) =>
  asAdmin(browser, baseURL, async (request) => {
    const found = await request.get(`/api/exam-tasks?where[title][equals]=${encodeURIComponent(title)}&limit=1&depth=0`)
    return Number((await found.json()).docs[0].id)
  })

async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

/**
 * Records one answer of about three seconds, asks for the time on the way, waits for its transcript and confirms it,
 * corrected: "ß", and what the speech recognition may have left out.
 */
async function answer(page: Page, number: number, more = '') {
  const card = page.locator('li').filter({ has: page.getByText(new RegExp(`^Question ${number} of`)) })
  await card.getByRole('button', { name: 'Start recording' }).click()
  await expect(card.getByRole('status')).toHaveText('Recording')
  await page.waitForTimeout(3_000)
  await card.getByRole('button', { name: 'How long have I spoken?' }).click()
  await expect(card.getByRole('status')).toHaveText(/^0:0[2-4] of 2:00$/)
  await card.getByRole('button', { name: 'Stop recording' }).click()
  const box = card.getByRole('textbox', { name: 'What you said' })
  await expect(box).toHaveValue(HEARD, { timeout: 30_000 })
  // The recording plays beside it, from this site.
  const sound = card.getByLabel('Your recording')
  const address = await sound.getAttribute('src')
  expect((await page.request.get(address!)).status()).toBe(200)
  await expect(card.getByText(/"ss" for "ß" is not counted/)).toBeVisible()
  await box.fill(`${HEARD.replace('heisse', 'heiße')}${more}`)
  await card.getByRole('button', { name: 'This is what I said' }).click()
  // Confirmed: the text stands, and the sound is gone.
  await expect(card.getByRole('button', { name: 'Change the text' })).toBeVisible()
  await expect(card.getByRole('textbox')).toHaveCount(0)
  await expect(card.getByText(`Guten Tag, ich heiße Ada und wohne in Kassel.${more}`)).toBeVisible()
  expect((await page.request.get(address!)).status()).toBe(404)
}

test.describe('speaking alone', () => {
  test.skip(!hasBuild, 'needs the production build')
  let app: Awaited<ReturnType<typeof startApp>>
  let speech: Awaited<ReturnType<typeof speechStandIn>>
  let baseURL: string

  test.beforeAll(async () => {
    speech = await speechStandIn()
    app = await startApp({
      AI_PROVIDER: 'anthropic',
      ANTHROPIC_API_KEY: 'not-a-key',
      NODE_OPTIONS: `--import=${path.resolve('tests/e2e/support/anthropic-stand-in.mjs')}`,
      SPEECH_URL: speech.address,
    })
    baseURL = `http://localhost:${app.port}`
  })
  test.afterAll(async () => {
    await app?.stop()
    speech?.server.close()
  })

  test('Teil 2 with AI: from the task for two, record, correct, agree, and get a practice estimate', async ({ browser }) => {
    test.setTimeout(120_000)
    const { context, page } = await learner(browser, baseURL, ['ai', 'dtz-b1', 'lid'])
    const id = await taskId(browser, baseURL, 'Auf dem Markt')
    await page.goto(`/en/exams/dtz-b1/practise/speaking/${id}`)
    await page.getByRole('link', { name: 'Practise alone with recordings' }).click()
    await expect(page).toHaveURL(new RegExp(`/en/exams/dtz-b1/practise/speaking/${id}/record$`))
    await page.getByRole('button', { name: 'Start' }).click()

    // Ten words at least over the task, or nobody is asked; and a little more than the speech recognition heard.
    await answer(page, 1, ' Auf dem Bild sieht man einen Markt mit viel Obst.')
    await page.getByRole('button', { name: 'Next question' }).click()
    await answer(page, 2, ' Ich kaufe am Samstag auf dem Markt ein.')
    await fitsTheScreen(page)

    await page.getByRole('button', { name: 'Yes, have it graded by AI' }).click()
    await page.getByRole('button', { name: 'Get feedback' }).click()
    await expect(page.getByRole('heading', { name: 'Practice estimate' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('42 of 60 points')).toBeVisible()
    await expect(page.getByText(/Pronunciation is not graded here/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Say it better' })).toBeVisible()
    await expect(page.getByText('Guten Tag, ich heiße Ada und wohne seit drei Jahren in Kassel.')).toBeVisible()
    await expect(page.getByText(/words per minute/).first()).toBeVisible()
    await fitsTheScreen(page)
    await page.screenshot({ fullPage: true, path: 'test-results/speaking-alone-graded.png' })
    expect(speech.heard()).toBeGreaterThanOrEqual(2)
    await context.close()
  })

  test('Teil 1 without AI: three questions one after the other, then feedback without a grade', async ({ browser }) => {
    test.setTimeout(120_000)
    const { context, page } = await learner(browser, baseURL, ['dtz-b1', 'lid'])
    const id = await taskId(browser, baseURL, 'Über sich sprechen')
    await page.goto(`/en/exams/dtz-b1/practise/speaking/${id}/record`)
    await page.getByRole('button', { name: 'Start' }).click()
    await expect(page.getByText(/^Question 2 of 3$/)).toHaveCount(0)

    await answer(page, 1)
    await page.getByRole('button', { name: 'Next question' }).click()
    await answer(page, 2)
    await page.getByRole('button', { name: 'Next question' }).click()
    await answer(page, 3)

    await page.getByRole('button', { name: 'Get feedback' }).click()
    await expect(page.getByText(/AI is not switched on for your account/)).toBeVisible()
    await expect(page.getByText(/^\d+ words per minute$/)).toBeVisible()
    await expect(page.getByRole('list', { name: 'Did you say something about …' })).toBeVisible()
    await expect(page.getByText('A possible answer:').first()).toBeVisible()
    await fitsTheScreen(page)
    await context.close()
  })
  test('Teil 3 with the AI partner: one turn typed, one said, the partner agrees, then a practice estimate (#155)', async ({ browser }) => {
    test.setTimeout(150_000)
    const { context, page } = await learner(browser, baseURL, ['ai', 'dtz-b1', 'lid'])
    const id = await taskId(browser, baseURL, 'Einen Ausflug mit dem Kurs planen')
    await page.goto(`/en/exams/dtz-b1/practise/speaking/${id}`)
    await page.getByRole('link', { name: 'Practise with an AI partner' }).click()
    await expect(page).toHaveURL(new RegExp(`/en/exams/dtz-b1/practise/speaking/${id}/record$`))
    await expect(page.getByRole('list', { name: 'The points on your sheet' })).toContainText('Wohin?')
    await page.getByRole('button', { name: 'Yes, talk with the AI partner' }).click()
    await page.getByRole('button', { name: 'I begin' }).click()

    // Typed.
    const box = page.getByRole('textbox', { name: 'Your turn' })
    await box.fill('Wollen wir am Samstag an den See fahren? Dort können wir zusammen grillen.')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('Your partner is thinking …')).toBeVisible()
    await expect(page.getByRole('status', { name: 'Your partner says' })).toHaveText('Gute Idee! Und wann fahren wir? Was meinst du?', { timeout: 30_000 })
    await expect(page.getByText(/left$/)).toBeVisible()
    await fitsTheScreen(page)

    // Said, written down by our speech service, corrected, then sent.
    await page.getByRole('button', { name: 'Record your turn' }).click()
    await page.waitForTimeout(3_000)
    await page.getByRole('button', { name: 'Stop recording' }).click()
    await expect(box).toHaveValue(HEARD, { timeout: 30_000 })
    const sound = page.getByLabel('Your recording')
    const address = await sound.getAttribute('src')
    expect((await page.request.get(address!)).status()).toBe(200)
    await box.fill('Am Sonntag. Wir fahren mit dem Zug, das ist schnell.')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByRole('status', { name: 'Your partner says' })).toHaveText(/Vielleicht lieber mit dem Bus\?/, { timeout: 30_000 })
    // Sent: the sound is gone, the turn stays as text.
    expect((await page.request.get(address!)).status()).toBe(404)
    await expect(page.getByText('Am Sonntag. Wir fahren mit dem Zug, das ist schnell.')).toBeVisible()

    // A reload keeps every turn.
    await page.reload()
    await expect(page.getByText('Wollen wir am Samstag an den See fahren? Dort können wir zusammen grillen.')).toBeVisible()
    await page.getByRole('textbox', { name: 'Your turn' }).fill('Gut, dann nehmen wir den Bus.')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('Every point is agreed: the conversation is over.')).toBeVisible({ timeout: 30_000 })
    // In the conversation, and announced once to a screen reader.
    await expect(page.getByLabel('The conversation').getByText('Einverstanden, so machen wir das.')).toBeVisible()
    await expect(page.getByRole('status', { name: 'Your partner says' })).toHaveText('Einverstanden, so machen wir das.')
    await expect(page.getByText('[FERTIG]')).toHaveCount(0)

    await page.getByRole('button', { name: 'Get feedback' }).click()
    await expect(page.getByRole('heading', { name: 'Practice estimate' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('42 of 60 points')).toBeVisible()
    await expect(page.getByText('Planning together')).toBeVisible()
    await expect(page.getByText(/Pronunciation is not graded here/)).toBeVisible()
    await expect(page.getByText('Wollen wir am Samstag zusammen an den See fahren?')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Useful phrases' })).toBeVisible()
    await expect(page.getByText('Wie wäre es, wenn wir …?')).toBeVisible()
    await fitsTheScreen(page)
    await page.screenshot({ fullPage: true, path: 'test-results/speaking-with-ai-partner.png' })

    // Results: Teil 3 next to Teil 1 and 2.
    await page.goto('/en/exams/dtz-b1/results')
    await expect(page.getByRole('region', { name: 'Sprechen Teil 3' })).toBeVisible()
    await context.close()
  })

  test('Teil 3 without AI: partner mode only, and the page says why (#155)', async ({ browser }) => {
    const { context, page } = await learner(browser, baseURL, ['dtz-b1', 'lid'])
    const id = await taskId(browser, baseURL, 'Einen Ausflug mit dem Kurs planen')
    await page.goto(`/en/exams/dtz-b1/practise/speaking/${id}/record`)
    await expect(page.getByText(/AI is not switched on for your account/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'I begin' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Practise with a partner' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/en/exams/dtz-b1/practise/speaking/${id}$`))
    await fitsTheScreen(page)
    await context.close()
  })
})

