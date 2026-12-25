import { expect, test, type Page } from '@playwright/test'

import en from '../../messages/en.json' with { type: 'json' }
import { hasBuild, startApp } from './support/app-server'
import { accounts, asAdmin, axe, copyOf, look, overflow, signedIn as signedInTo, themes } from './support/player'

/**
 * What a player shows while it loads, when something fails, without a connection and when the time is up (#187): each
 * exercise stays in the player, and how one of each looks is kept, per theme in the light.
 */
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const tasks: Record<string, number> = {}
const made: number[] = []
const formNumber = 300 + Math.floor(Math.random() * 90)
let form: number
let switches: { players?: boolean }
let app: Awaited<ReturnType<typeof startApp>>
const base = () => `http://localhost:${app.port}`
const signedIn = (browser: Parameters<typeof signedInTo>[0]) => signedInTo(browser, base, 'admin', { serviceWorkers: 'block' })

test.beforeAll(async ({ browser }) => {
  app = await startApp({ MOCK_SHORT_FORMS: 'true' })
  await asAdmin(browser, base, async (request) => {
    const stored = await (await request.get('/api/globals/design-preview')).json()
    switches = { players: stored.players }
    expect((await request.post('/api/globals/design-preview', { data: { players: false } })).ok()).toBe(true)
    const copy = async (key: string, pool?: string) => {
      const id = await copyOf(request, key, pool)
      made.push(id)
      return id
    }
    for (const key of ['beispiel-lesen-2', 'beispiel-hoeren-1', 'beispiel-schreiben', 'beispiel-sprechen-1']) tasks[key] = await copy(key)
    const saved = await request.post('/api/exam-forms', { data: { _status: 'published', number: formNumber, tasks: [await copy('beispiel-lesen-1', `form-${formNumber}`)], title: `Probesatz ${formNumber}` } })
    expect(saved.status(), await saved.text()).toBe(201)
    form = (await saved.json()).doc.id
  })
})

test.afterAll(async ({ browser }) => {
  if (app) {
    await asAdmin(browser, base, async (request) => {
      expect((await request.post('/api/globals/design-preview', { data: switches })).ok()).toBe(true)
      for (const address of [...accounts.map((id) => `/api/users/${id}`), `/api/exam-forms/${form}`, ...made.map((id) => `/api/exam-tasks/${id}`)]) {
        const gone = await request.delete(address)
        expect(gone.status(), `${address}: ${await gone.text()}`).toBe(200)
      }
    })
  }
  await app?.stop()
})

/** The state is in the player, fits the screen and has no violation. */
async function seen(page: Page, what: string) {
  await expect(page.locator('[data-player]')).toBeVisible()
  expect(await overflow(page), what).toBe(0)
  expect(await axe(page), what).toEqual([])
}

/** One picture of the state per theme, in the light. */
async function pictured(page: Page, name: string) {
  await seen(page, name)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (const theme of themes) {
    await look(page, theme, 'light')
    // The clock and the form's name are another in every run.
    await expect(page).toHaveScreenshot(`${name}-${theme}.png`, { mask: [page.getByRole('timer'), page.locator('.ds-pl-column > .ds-t-meta')], maxDiffPixelRatio: 0.01 })
  }
  await look(page, 'coded', 'light')
}

/** From now on nothing the page sends arrives. */
const nothingArrives = (page: Page) => page.route('**/*', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))

async function practise(page: Page, part: 'listening' | 'reading', key: string) {
  await page.goto(`/en/exams/dtz-b1/practise/${part}/${tasks[key]}`)
  await page.getByRole('button', { exact: true, name: en.ExamReading.begin.practice }).click()
  await expect(page).toHaveURL(/\/attempt\/\d+$/)
}

test('loading and error: a recording on its way, then not to be had', async ({ browser }) => {
  const page = await signedIn(browser)
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/audio', async (route) => {
    await held
    await route.abort()
  })
  await practise(page, 'listening', 'beispiel-hoeren-1')
  await expect(page.getByText(en.ExamListening.loading)).toBeVisible()
  await pictured(page, 'loading')
  answer()
  await expect(page.getByRole('button', { name: en.ExamListening.retry })).toBeVisible()
  await pictured(page, 'error')
  await page.context().close()
})

test('offline: reading says that the answer is not sent', async ({ browser }) => {
  const page = await signedIn(browser)
  await practise(page, 'reading', 'beispiel-lesen-2')
  await page.context().setOffline(true)
  await page.locator('.ds-pl-switch label').nth(1).click()
  await page.locator('.ds-pl-question').first().getByRole('radio').first().check()
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  await pictured(page, 'offline')
  await page.context().setOffline(false)
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible({ timeout: 30_000 })
  await page.context().close()
})

test('time-up: the mock says so while it hands in', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.clock.install()
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: en.ExamMock.beginYes }).click()
  await expect(page.locator('[data-player]')).toBeVisible()
  // The hand-in does not get through while the pictures are taken.
  await page.route('**/answers', (route) => (route.request().postDataJSON().end ? route.abort() : route.continue()))
  await page.clock.fastForward('03:00:00')
  await expect(page.getByText(en.ExamItems.timeOverWaiting)).toBeVisible()
  await pictured(page, 'time-up')
  await page.context().close()
})

test('mock and listening without a connection', async ({ browser }) => {
  const page = await signedIn(browser)
  await practise(page, 'listening', 'beispiel-hoeren-1')
  await page.context().setOffline(true)
  await page.locator('.ds-pl-question').first().getByRole('radio').first().check()
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  await seen(page, 'listening offline')
  await page.context().setOffline(false)
  await page.context().close()
})

test('writing without a connection', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.goto(`/en/exams/dtz-b1/practise/writing/${tasks['beispiel-schreiben']}`)
  await page.getByRole('button', { name: en.ExamWriting.start.practice }).click()
  const letter = page.getByRole('textbox', { name: en.ExamWriting.write.label })
  await expect(letter).toBeEditable()
  await page.context().setOffline(true)
  await letter.fill('Sehr geehrte Frau Lorenz')
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  await seen(page, 'writing offline')
  await page.context().setOffline(false)
  await page.context().close()
})

test('speaking: a step whose time is up, and a finished task that could not be kept', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.clock.install()
  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}`)
  await page.getByRole('button', { name: en.ExamSpeaking.begin }).press('Enter')
  await page.getByRole('button', { name: en.ExamSpeaking.start }).press('Enter')
  await page.clock.fastForward('30:00')
  await expect(page.getByRole('status').filter({ hasText: en.ExamSpeaking.timeUp })).toBeVisible()
  await seen(page, 'speaking time up')
  await nothingArrives(page)
  const bar = page.getByRole('progressbar')
  const steps = Number(await bar.getAttribute('aria-valuemax'))
  for (let step = 1; step <= steps; step += 1) {
    await page.clock.fastForward(1_000)
    await page.getByRole('button', { exact: true, name: step === steps ? en.ExamSpeaking.finish : en.ExamSpeaking.next }).press('Enter')
  }
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  await seen(page, 'speaking not kept')
  await page.context().close()
})

test('dictation, a Leben in Deutschland quiz and words when a request fails', async ({ browser }) => {
  const page = await signedIn(browser)
  await practise(page, 'listening', 'beispiel-hoeren-1')
  await page.getByRole('button', { name: en.ExamItems.check }).click()
  await page.getByRole('button', { name: en.ExamItems.yesCheck }).click()
  await page.getByRole('link', { name: en.ExamListening.toDictation }).click()
  await expect(page).toHaveURL(/\/dictation\/\d+$/)
  await nothingArrives(page)
  await page.getByRole('textbox', { name: en.ExamDictation.yourText }).first().fill('Hallo')
  await page.getByRole('button', { exact: true, name: en.ExamDictation.check }).first().press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: en.ExamDictation.failed })).toBeVisible()
  await seen(page, 'dictation error')
  await page.unroute('**/*')

  await page.goto('/en/exams/lid/quiz/staat')
  await nothingArrives(page)
  await page.getByRole('radiogroup').first().getByRole('radio').first().check()
  await page.getByRole('button', { exact: true, name: en.ExamLid.check }).press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
  await seen(page, 'quiz error')
  await page.unroute('**/*')

  await page.goto('/en/exams/dtz-b1/words/check')
  await nothingArrives(page)
  await page.getByRole('button', { name: en.ExamArea.words.goOn }).press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: en.ExamArea.words.error })).toBeVisible()
  await seen(page, 'words error')
  await page.context().close()
})

test('a Leben in Deutschland test without a connection, and with its time up', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.goto('/en/exams/lid')
  await page.getByRole('combobox', { name: en.ExamLid.state }).selectOption({ label: 'Bayern' })
  await page.getByRole('button', { exact: true, name: en.ExamLid.save }).click()
  await expect(page.getByText(en.ExamLid.saved)).toBeVisible()
  await page.clock.install()
  await page.goto('/en/exams/lid')
  await page.getByRole('button', { name: en.ExamLid.beginTest }).click()
  await expect(page).toHaveURL(/\/lid\/test\/\d+$/)
  // All of the page has arrived, its title with it, before the connection goes.
  await expect(page.locator('[data-player]')).toBeVisible()
  await expect(page).toHaveTitle(/\S/)
  await page.context().setOffline(true)
  await page.getByRole('radiogroup').first().getByRole('radio').first().check()
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  await seen(page, 'test offline')
  await page.clock.fastForward('03:00:00')
  await expect(page.getByText(en.ExamItems.timeOverWaiting).or(page.getByText(en.ExamItems.timeOver))).toBeVisible()
  await seen(page, 'test time up')
  await page.context().setOffline(false)
  await expect(page.locator('.ds-pl-result')).toBeVisible({ timeout: 30_000 })
  await page.context().close()
})
