import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { accessibleEverywhere, accounts, asAdmin, copyOf, expectStillOnLoad, look, overflow, signedIn, themes } from './support/player'

/**
 * The exercise player of the new design for writing, speaking, dictation, Leben in Deutschland and words (#178). The
 * `players` area stays off, so learners see today's pages; an admin, who always sees the new design, goes through each.
 */
test.use({
  launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  viewport: { height: 956, width: 440 },
})
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')
test.describe.configure({ mode: 'serial' })

const manifest = JSON.parse(readFileSync('src/lib/exam-import/example/audio/manifest.json', 'utf8'))
const tasks: Record<string, number> = {}
const formNumber = 700 + Math.floor(Math.random() * 90)
let form: number
/** The design switches as they were, to be put back. */
let switches: { exam?: boolean; frame?: boolean; players?: boolean }
let app: Awaited<ReturnType<typeof startApp>>
const base = () => `http://localhost:${app.port}`

test.beforeAll(async ({ browser }) => {
  // With AI, by the stand-in for its provider; without a speech service.
  app = await startApp({ MOCK_SHORT_FORMS: 'true', AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'not-a-key', NODE_OPTIONS: `--import=${path.resolve('tests/e2e/support/anthropic-stand-in.mjs')}` })
  await asAdmin(browser, base, async (request) => {
    const stored = await (await request.get('/api/globals/design-preview')).json()
    switches = { exam: stored.exam, frame: stored.frame, players: stored.players }
    expect((await request.post('/api/globals/design-preview', { data: { players: false } })).ok()).toBe(true)
    for (const key of ['beispiel-schreiben', 'beispiel-sprechen-1', 'beispiel-sprechen-3', 'beispiel-hoeren-1']) tasks[key] = await copyOf(request, key)
    // A short mock exam: one part to hand in, then Sprechen.
    const inForm = []
    for (const key of ['beispiel-lesen-1', 'beispiel-sprechen-1']) inForm.push(await copyOf(request, key, `form-${formNumber}`))
    const saved = await request.post('/api/exam-forms', { data: { _status: 'published', number: formNumber, tasks: inForm, title: `Probesatz ${formNumber}` } })
    expect(saved.status(), await saved.text()).toBe(201)
    form = (await saved.json()).doc.id
    tasks.formLesen = inForm[0]
    tasks.formSprechen = inForm[1]
  })
})

test.afterAll(async ({ browser }) => {
  if (app) {
    await asAdmin(browser, base, async (request) => {
      expect((await request.post('/api/globals/design-preview', { data: switches })).ok()).toBe(true)
      // The accounts first, with what they answered: a task that somebody has answered can't be deleted. Then the form,
      // which names its tasks.
      for (const address of [...accounts.map((id) => `/api/users/${id}`), `/api/exam-forms/${form}`, ...Object.values(tasks).map((id) => `/api/exam-tasks/${id}`)]) {
        const gone = await request.delete(address)
        expect(gone.status(), `${address}: ${await gone.text()}`).toBe(200)
      }
    })
  }
  await app?.stop()
})

/** In the player: the app's own navigation is out of the way, and nothing is wider than a narrow phone. */
async function inPlayer(page: Page) {
  await expect(page.locator('[data-player]')).toBeVisible()
  await expect(page.getByTestId('exam-header')).toBeHidden()
  await page.setViewportSize({ height: 740, width: 360 })
  expect(await overflow(page)).toBe(0)
  await page.setViewportSize({ height: 956, width: 440 })
}

/** The top of the page in every theme: light on a phone, dark on a desktop. */
async function snapshots(page: Page, name: string) {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    for (const element of [document.scrollingElement, ...document.querySelectorAll('[data-player] *')]) if (element) element.scrollTop = 0
  })
  for (const theme of themes) {
    await look(page, theme, 'light')
    await expect(page).toHaveScreenshot(`${name}-${theme}-440.png`, { maxDiffPixelRatio: 0.01 })
    await page.setViewportSize({ height: 864, width: 1536 })
    await look(page, theme, 'dark')
    await expect(page).toHaveScreenshot(`${name}-${theme}-1536.png`, { maxDiffPixelRatio: 0.01 })
    await page.setViewportSize({ height: 956, width: 440 })
  }
  await look(page, 'coded', 'light')
}

/** Which questions and words are asked is drawn by lot: a snapshot is of the look, so their words give way to one. */
async function sameWords(page: Page, selector: string) {
  await page.locator(selector).evaluateAll((elements) => {
    for (const element of elements) {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent?.trim() && !node.parentElement?.closest('.ds-pl-key')) node.textContent = 'Beispiel'
      }
    }
  })
}

/** Begins the short mock exam on today's pages and closes its written part: the address of its Sprechen. */
async function closedMock(page: Page): Promise<string> {
  await page.goto('/en/exams/dtz-b1/mock')
  await page.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  // The sitting loads itself anew once, for its own policy on audio: what is clicked before that is lost with the page.
  const reloaded = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Yes, begin' }).click()
  await reloaded
  await expect(page).toHaveURL(/\/exams\/dtz-b1\/mock\/\d+$/)
  const mock = new URL(page.url()).pathname
  await expect(async () => {
    await page.getByRole('button', { name: 'Hand in' }).click()
    await expect(page.getByRole('button', { name: 'Yes, hand in' })).toBeVisible({ timeout: 1000 })
  }).toPass()
  await page.getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(page.getByRole('heading', { name: 'Result of the mock exam' })).toBeVisible()
  return `${mock}/speaking`
}

/** The same page as today's, and back. */
async function asToday(page: Page, check: () => Promise<void>) {
  await page.context().addCookies([{ name: 'vb-design', url: base(), value: 'old' }])
  await page.reload()
  await expect(page.locator('[data-player]')).toHaveCount(0)
  await check()
  await page.context().clearCookies({ name: 'vb-design' })
  await page.reload()
}

test('with the players area off a learner sees today’s pages', async ({ browser }) => {
  const page = await signedIn(browser, base, 'learner')
  for (const path of [
    `/en/exams/dtz-b1/practise/writing/${tasks['beispiel-schreiben']}`,
    `/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}`,
    '/en/exams/lid/quiz/staat',
    '/en/exams/lid/cards',
    '/en/exams/dtz-b1/words/check',
    '/en/review',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('[data-player]')).toHaveCount(0)
    await expect(page.getByRole('navigation').first()).toBeVisible()
  }
  const todays = async () => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('[data-player]')).toHaveCount(0)
    await expect(page.getByRole('navigation').first()).toBeVisible()
  }
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-1']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await page.getByRole('button', { name: 'Check answers' }).click()
  await page.getByRole('button', { name: 'Yes, check' }).click()
  await page.getByRole('link', { name: 'Practise its sentences as dictation' }).click()
  await expect(page).toHaveURL(/\/dictation\/\d+$/)
  await todays()
  await page.goto('/en/exams/lid')
  await page.getByRole('combobox', { name: 'Your federal state' }).selectOption({ label: 'Bayern' })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.getByRole('button', { name: 'Begin a test' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/lid\/test\/\d+$/)
  await todays()
  await page.goto(await closedMock(page))
  await todays()
  await page.context().close()
})

test('writing: a text the browser can not keep is asked about, also on the way Back', async ({ browser }) => {
  test.setTimeout(300_000)
  // The app's service worker would carry the requests past `page.route`.
  const page = await signedIn(browser, base, 'admin', { serviceWorkers: 'block' })
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.goto('/en/exams/dtz-b1/practise')
  await page.goto(`/en/exams/dtz-b1/practise/writing/${tasks['beispiel-schreiben']}`)
  await page.getByRole('button', { name: 'Plan and write' }).click()
  const letter = page.getByRole('textbox', { name: 'Your letter' })
  await expect(letter).toBeEditable()
  // From here on nothing reaches the server.
  await page.route('**/*', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await letter.click()
  await page.keyboard.type('Sehr geehrte Frau Lorenz')
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
  await page.getByRole('link', { name: 'Leave', exact: true }).press('Enter')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Stay' }).press('Enter')
  await expect(dialog).toBeHidden()
  await page.goBack()
  await expect(dialog).toBeVisible()
  await expect(page.locator('dialog[open]')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Stay' }).press('Enter')
  await expect(letter).toHaveValue('Sehr geehrte Frau Lorenz')
  // The entry that catches Back comes again once the dialog has closed, which the browser says a moment later.
  await expect(dialog).toBeHidden()
  await expect.poll(() => page.evaluate(() => 'vashabidRecordingGuard' in (history.state ?? {}))).toBe(true)
  await page.goBack()
  await expect(dialog).toBeVisible()
  // The browser then asks its own question too, as on today's page: what it can't keep would be gone with the page.
  const asked: string[] = []
  page.on('dialog', (question) => {
    asked.push(question.type())
    void question.accept()
  })
  await dialog.getByRole('button', { name: 'Leave' }).press('Enter')
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/practise$/)
  expect(asked).toEqual(['beforeunload'])
  await page.context().close()
})

test('mock exam: Sprechen with a partner in the player, and a part done alone', async ({ browser }) => {
  test.setTimeout(300_000)
  const page = await signedIn(browser, base, 'admin')
  await page.context().addCookies([{ name: 'vb-design', url: base(), value: 'old' }])
  const speaking = await closedMock(page)
  await page.context().clearCookies({ name: 'vb-design' })
  await page.goto(speaking)
  await inPlayer(page)
  await accessibleEverywhere(page)
  await page.goto(`${speaking}/${tasks.formSprechen}/record`)
  await inPlayer(page)
  await accessibleEverywhere(page)
  await page.context().close()
})

test('writing: the letter with its save state, a reload, today’s page, and the hand-in', async ({ browser }) => {
  test.setTimeout(300_000)
  const page = await signedIn(browser, base, 'admin')
  await page.goto(`/en/exams/dtz-b1/practise/writing/${tasks['beispiel-schreiben']}`)
  await inPlayer(page)
  await page.getByRole('button', { name: 'Plan and write' }).click()
  const letter = page.getByRole('textbox', { name: 'Your letter' })
  await expect(letter).toBeEditable()
  const written = 'Sehr geehrte Frau Lorenz, ich kann nächste Woche leider nicht kommen, weil meine Mutter operiert wird und ich ihr helfen muss. Ich fehle nur einmal. Könnten Sie mir bitte schreiben, was ich zu Hause üben kann? Außerdem möchte ich wissen, welches Material ich für die nächste Stunde brauche. Vielen Dank für Ihre Hilfe! Mit freundlichen Grüßen'
  await letter.fill(written)
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()
  await expect(letter).toBeFocused()
  await page.reload()
  await expect(letter).toHaveValue(written)
  await asToday(page, async () => expect(letter).toHaveValue(written))
  await expect(letter).toHaveValue(written)

  await expectStillOnLoad(page)
  await expect(letter).toBeEditable()
  await accessibleEverywhere(page)
  await snapshots(page, 'writing')

  await page.getByRole('button', { name: 'Hand in' }).press('Enter')
  await page.getByRole('button', { name: 'Yes, have it graded by AI' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Your grade' })).toBeVisible({ timeout: 30_000 })
  await inPlayer(page)
  await accessibleEverywhere(page)
  await page.context().close()
})

test('speaking for two and alone: the steps, recording and playback with the keyboard, and leaving while recording', async ({ browser }) => {
  test.setTimeout(300_000)
  const page = await signedIn(browser, base, 'admin')
  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}`)
  await inPlayer(page)
  await page.getByRole('button', { name: 'Begin' }).press('Enter')
  await expect(page.getByRole('progressbar', { name: /^Step 1 of/ })).toBeAttached()
  await accessibleEverywhere(page)
  await snapshots(page, 'speaking')
  const steps = Number((await page.getByRole('progressbar').getAttribute('aria-valuemax')) ?? 0)
  expect(steps).toBeGreaterThan(0)
  for (let step = 1; step <= steps; step += 1) {
    // A tap right after a step came is taken for the one before.
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: step === steps ? 'Finish' : 'Next' }).press('Enter')
  }
  await expect(page.getByRole('heading', { name: 'Done!' })).toBeFocused()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeAttached()
  await accessibleEverywhere(page)

  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}/record`)
  await inPlayer(page)
  const start = page.getByRole('button', { name: 'Start recording' }).first()
  await start.focus()
  await page.keyboard.press('Enter')
  const stop = page.getByRole('button', { name: 'Stop recording' })
  await expect(stop).toBeVisible()
  // The way out asks first, since the recording is only on this page.
  await page.getByRole('link', { name: 'Leave', exact: true }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
  await expect(dialog.getByRole('button', { name: 'Stay' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.waitForTimeout(1_500)
  await stop.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Your recording').first()).toBeVisible()
  await inPlayer(page)
  await accessibleEverywhere(page)
  await page.context().close()
})

test('speaking with the AI partner: a typed conversation and its grade', async ({ browser }) => {
  test.setTimeout(300_000)
  const page = await signedIn(browser, base, 'admin')
  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-3']}/record`)
  await inPlayer(page)
  await page.getByRole('button', { name: 'Yes, talk with the AI partner' }).press('Enter')
  await page.getByRole('button', { name: 'I begin' }).press('Enter')
  const box = page.getByRole('textbox', { name: 'Your turn' })
  await box.fill('Wollen wir am Samstag an den See fahren?')
  // What is typed and not sent is only on this page.
  await page.getByRole('link', { name: 'Leave', exact: true }).press('Enter')
  await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Stay' }).press('Enter')
  await expect(box).toHaveValue('Wollen wir am Samstag an den See fahren?')
  await page.getByRole('button', { name: 'Send' }).press('Enter')
  await expect(page.getByRole('status', { name: 'Your partner says' })).toContainText('Gute Idee!', { timeout: 30_000 })
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'End the conversation' }).press('Enter')
  await page.getByRole('button', { name: 'Get feedback' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Practice estimate' })).toBeVisible({ timeout: 30_000 })
  await inPlayer(page)
  await accessibleEverywhere(page)
  await page.context().close()
})

test('dictation: the clip and the check with the keyboard, the result with its capitals, and a reload', async ({ browser }) => {
  test.setTimeout(300_000)
  const page = await signedIn(browser, base, 'admin')
  const sentence: string = manifest.tasks['beispiel-hoeren-1'].sentences[0].text
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-1']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await page.getByRole('button', { name: 'Check answers' }).click()
  await page.getByRole('button', { name: 'Yes, check' }).click()
  await page.getByRole('link', { name: 'Practise its sentences as dictation' }).click()
  await expect(page).toHaveURL(/\/dictation\/\d+$/)
  // Loaded as a page of its own, as from a reload.
  await page.reload()
  await inPlayer(page)

  const first = page.getByRole('region', { name: 'Sentence 1' })
  const play = first.getByRole('button', { name: 'Play' })
  await play.focus()
  await page.keyboard.press('Enter')
  await expect(first.getByRole('button', { name: 'Pause' })).toBeFocused()
  await page.keyboard.press('Enter')
  await accessibleEverywhere(page)
  const field = first.getByRole('textbox', { name: 'What you hear' })
  await field.fill(sentence.toLowerCase())
  await first.getByRole('button', { name: 'Check' }).press('Enter')
  await expect(first.getByText('Not quite')).toBeVisible()
  await expect(first.getByText(sentence, { exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: /^1 of \d+ sentences checked$/ })).toBeAttached()
  await page.reload()
  await expect(field).toHaveValue(sentence.toLowerCase())
  await expectStillOnLoad(page)
  await accessibleEverywhere(page)
  await asToday(page, async () => expect(field).toHaveValue(sentence.toLowerCase()))
  await expect(first.getByText('Not quite')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await snapshots(page, 'dictation')
  await page.context().close()
})

test('Leben in Deutschland: a quiz, the cards, and the test of the clock with a reload and its result', async ({ browser }) => {
  test.setTimeout(600_000)
  const page = await signedIn(browser, base, 'admin')
  await page.goto('/en/exams/lid')
  await page.getByRole('combobox', { name: 'Your federal state' }).selectOption({ label: 'Bayern' })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  const firstRadio = () => page.getByRole('radiogroup').first().getByRole('radio').first()
  const choose = async () => {
    await firstRadio().focus()
    await page.keyboard.press('Space')
    await expect(firstRadio()).toBeChecked()
  }
  await page.goto('/en/exams/lid/quiz/staat')
  await inPlayer(page)
  await expect(page.getByRole('timer')).toHaveCount(0)
  await accessibleEverywhere(page)
  await sameWords(page, '[data-player] fieldset')
  await snapshots(page, 'lid')
  await choose()
  await page.getByRole('button', { name: 'Check' }).press('Enter')
  await expect(page.getByRole('status').filter({ hasText: /right/i })).toBeVisible()
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'Next' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Question 2 of 2' })).toBeFocused()
  await choose()
  await page.getByRole('button', { name: 'Check' }).press('Enter')
  await page.getByRole('button', { name: 'See the result' }).press('Enter')
  await expect(page.getByRole('heading', { name: /of 2 right$/ })).toBeFocused()
  await accessibleEverywhere(page)

  await page.goto('/en/exams/lid/cards')
  await inPlayer(page)
  await expectStillOnLoad(page)
  await choose()
  await page.getByRole('button', { name: 'Check' }).press('Enter')
  await page.getByRole('button', { name: 'Next' }).press('Enter')
  await expect(page.getByRole('heading', { name: /^Card 2 of/ })).toBeFocused()

  await page.goto('/en/exams/lid')
  await page.getByRole('button', { name: 'Begin a test' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/lid\/test\/\d+$/)
  await inPlayer(page)
  await expect(page.getByRole('timer', { name: 'Time left' })).toBeVisible()
  await choose()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeAttached()
  await expect(firstRadio()).toBeFocused()
  await page.reload()
  await expect(firstRadio()).toBeChecked()
  await asToday(page, async () => expect(firstRadio()).toBeChecked())
  await expect(firstRadio()).toBeChecked()
  await expectStillOnLoad(page)
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'Hand in' }).press('Enter')
  await page.getByRole('button', { name: 'Hand in' }).press('Enter')
  await expect(page.getByRole('heading', { name: /of \d+ right$/ })).toBeFocused()
  await inPlayer(page)
  await accessibleEverywhere(page)
  await page.context().close()
})

test('words: the quick check and the review cards', async ({ browser }) => {
  test.setTimeout(300_000)
  const page = await signedIn(browser, base, 'admin')
  await page.goto('/en/exams/dtz-b1/words/check')
  await inPlayer(page)
  await expectStillOnLoad(page)
  await accessibleEverywhere(page)
  await sameWords(page, '[data-player] label')
  await snapshots(page, 'words')
  // The page as it was, with its own words.
  await page.reload()
  const ticks = page.getByRole('checkbox')
  await ticks.first().focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Go on' }).press('Enter')
  await expect(page.getByRole('progressbar', { name: /Question 1 of 1/ })).toBeAttached()
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: "I don't know" }).press('Enter')
  await expect(page.getByRole('heading', { name: /known word/ })).toBeFocused()
  await accessibleEverywhere(page)

  await page.goto('/en/review')
  await inPlayer(page)
  await page.getByRole('button', { name: 'Start review' }).press('Enter')
  await expect(page.getByRole('progressbar', { name: /^Card 1 of/ })).toBeAttached()
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'Show answer' }).press('Enter')
  await accessibleEverywhere(page)
  await page.context().close()
})
