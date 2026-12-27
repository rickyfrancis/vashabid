import { readFileSync } from 'node:fs'

import { expect, test, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { accessibleEverywhere, asAdmin, axe, copyOf, expectStillOnLoad, inBangla, look, looksPerTheme, overflow, shift, signedIn as signedInTo, themes } from './support/player'
import { removeExamTask } from './support/exam-data'

/**
 * The exercise player of the new design (#177). The `players` area stays off, so learners see today's pages; an admin,
 * who always sees the new design, goes through reading, listening and a mock exam in it.
 */
test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }, viewport: { height: 956, width: 440 } })
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const exampleTask = (key: string) => JSON.parse(readFileSync(`src/lib/exam-import/example/tasks/${key}.json`, 'utf8'))
const formNumber = 800 + Math.floor(Math.random() * 90)

let app: Awaited<ReturnType<typeof startApp>>
const created: { forms: number[]; tasks: number[] } = { forms: [], tasks: [] }
const tasks: Record<string, number> = {}
const base = () => `http://localhost:${app.port}`
const signedIn = (browser: Browser, role: 'admin' | 'learner') => signedInTo(browser, base, role, { features: ['dtz-b1', 'lid'] })

test.beforeAll(async ({ browser }) => {
  app = await startApp({ MOCK_SHORT_FORMS: 'true' })
  await asAdmin(browser, base, async (request) => {
    const copy = async (key: string, pool: string) => {
      const id = await copyOf(request, key, pool)
      created.tasks.push(id)
      return id
    }
    for (const key of ['beispiel-lesen-2', 'beispiel-hoeren-1', 'beispiel-hoeren-4']) tasks[key] = await copy(key, 'practice')
    const form = []
    for (const key of ['beispiel-hoeren-1', 'beispiel-hoeren-4', 'beispiel-lesen-1', 'beispiel-lesen-2', 'beispiel-lesen-3', 'beispiel-schreiben', 'beispiel-schreiben']) form.push(await copy(key, `form-${formNumber}`))
    const saved = await request.post('/api/exam-forms', { data: { _status: 'published', number: formNumber, tasks: form, title: `Probesatz ${formNumber}` } })
    expect(saved.status(), await saved.text()).toBe(201)
    created.forms.push((await saved.json()).doc.id)
  })
})

test.afterAll(async ({ browser }) => {
  if (app) {
    await asAdmin(browser, base, async (request) => {
      for (const id of created.forms) await request.delete(`/api/exam-forms/${id}`)
      for (const id of created.tasks) await removeExamTask(request, id)
    })
  }
  await app?.stop()
})

test('with the players area off a learner sees today’s pages', async ({ browser }) => {
  const page = await signedIn(browser, 'learner')
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks['beispiel-lesen-2']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page).toHaveURL(/\/reading\/attempt\/\d+$/)
  await expect(page.getByRole('button', { name: 'Check answers' })).toBeVisible()
  await expect(page.locator('[data-player]')).toHaveCount(0)
  await expect(page.getByTestId('exam-header')).toBeVisible()
  await expect(page.getByRole('combobox').first()).toBeVisible()
  await page.context().close()
})

test('reading: answers, saves and results in the new player, the same attempt in today’s page', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, 'admin')
  const { items } = exampleTask('beispiel-lesen-2') as { items: { answer: string; prompt: string }[] }
  await page.setViewportSize({ height: 740, width: 360 })
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks['beispiel-lesen-2']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page).toHaveURL(/\/reading\/attempt\/\d+$/)
  await expect(page.locator('[data-player]')).toBeVisible()
  await expect(page.getByTestId('exam-header')).toBeHidden()
  expect(await overflow(page)).toBe(0)
  const shown = page.getByRole('group', { name: 'Show' })
  await expect(shown.getByRole('radio', { name: 'Ads' })).toBeChecked()
  await shown.getByRole('radio', { name: /^Questions/ }).check()

  // With the keyboard, and the focus stays on the key after the save.
  const question = (number: number) => page.getByRole('group', { name: `${number}. ${items[number - 1].prompt}` })
  const first = question(1).getByRole('radio', { name: new RegExp(`^${items[0].answer} `) })
  await first.focus()
  await page.keyboard.press('Space')
  await expect(first).toBeChecked()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()
  await expect(first).toBeFocused()

  // An answer given while a save is on its way goes too.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/answers', async (route) => {
    await held
    await route.continue()
  }, { times: 1 })
  await question(2).getByRole('radio', { name: new RegExp(`^${items[1].answer} `) }).check()
  await expect(page.locator('.ds-pl-save[data-state="saving"]')).toBeVisible()
  await question(3).getByRole('radio', { name: new RegExp(`^${items[2].answer} `) }).check()
  release()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()

  // "Clear answer" goes with the answer; the focus moves to the question's first key.
  const clear = question(3).getByRole('button', { name: 'Clear answer' })
  await clear.focus()
  await page.keyboard.press('Enter')
  await expect(question(3).getByRole('radio').first()).toBeFocused()
  await question(3).getByRole('radio', { name: new RegExp(`^${items[2].answer} `) }).check()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()

  // The switch turns back to where each side was read, and the text takes the keyboard once.
  await question(5).scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 40))
  const readTo = await page.evaluate(() => window.scrollY)
  await shown.getByRole('radio', { name: 'Ads' }).check()
  await shown.getByRole('radio', { name: /^Questions/ }).check()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(readTo)
  await expect(page.locator('.ds-pl-source section[tabindex]')).toHaveCount(0)

  // A reload in the middle: all there.
  await page.reload()
  await page.getByRole('group', { name: 'Show' }).getByRole('radio', { name: /^Questions/ }).check()
  for (const number of [1, 2, 3]) await expect(question(number).getByRole('radio', { name: new RegExp(`^${items[number - 1].answer} `) })).toBeChecked()

  // Today's page shows the same attempt with the same answers, and takes one more.
  await page.context().addCookies([{ name: 'vb-design', url: base(), value: 'old' }])
  await page.reload()
  await expect(page.locator('[data-player]')).toHaveCount(0)
  for (const number of [1, 2, 3]) await expect(page.getByRole('combobox', { name: items[number - 1].prompt })).toHaveValue(items[number - 1].answer)
  await page.getByRole('combobox', { name: items[3].prompt }).selectOption(items[3].answer)
  await expect(page.getByText('Your answers are saved.')).toBeVisible()
  await page.context().clearCookies({ name: 'vb-design' })
  await page.reload()
  await page.getByRole('group', { name: 'Show' }).getByRole('radio', { name: /^Questions/ }).check()
  await expect(question(4).getByRole('radio', { name: new RegExp(`^${items[3].answer} `) })).toBeChecked()
  await expect(page.getByRole('progressbar', { name: `4 of ${items.length} answered` })).toBeAttached()

  // As the page was loaded, before the test changes its look and size.
  await expectStillOnLoad(page)
  await inBangla(page)
  await accessibleEverywhere(page)

  await looksPerTheme(page, 'reading')

  await page.getByRole('button', { name: 'Check answers' }).click()
  await page.getByRole('button', { name: 'Yes, check' }).click()
  const result = page.getByRole('heading', { name: `4 of ${items.length} right` })
  await expect(result).toBeFocused()
  await expect(page.getByRole('article').first()).toContainText('Right')
  await accessibleEverywhere(page)
  await page.setViewportSize({ height: 740, width: 360 })
  expect(await overflow(page)).toBe(0)
  await page.context().close()
})

test('listening on a phone: Play stays in view down to the last question', async ({ browser }) => {
  const page = await signedIn(browser, 'admin')
  await page.setViewportSize({ height: 640, width: 440 })
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-4']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page.locator('[data-player]')).toBeVisible()
  const play = page.getByRole('region', { name: 'Recording' }).getByRole('button', { name: 'Play' })
  await expect(play).toBeVisible()
  const last = page.locator('.ds-pl-question').last()
  await last.getByRole('radio').last().focus()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(play).toBeInViewport({ ratio: 1 })
  expect((await play.boundingBox())!.y).toBeGreaterThanOrEqual((await page.locator('.ds-pl-bar').boundingBox())!.height - 1)
  await page.context().close()
})

/** Begins the short mock exam with a new account. */
async function beginMock(browser: Browser): Promise<Page> {
  const page = await signedIn(browser, 'admin')
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Hören' })).toBeVisible()
  return page
}

test('mock Hören on a small phone: the bar stays one row, and nothing focused lies under it', async ({ browser }) => {
  const page = await beginMock(browser)
  await page.setViewportSize({ height: 640, width: 360 })
  await page.locator('.ds-pl-question').first().getByRole('radio').first().check()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()
  const bar = page.locator('.ds-pl-bar')
  expect((await bar.boundingBox())!.height).toBeLessThan(70)
  expect(await overflow(page)).toBe(0)
  // From the end upwards with the keyboard: each focused question stays clear of the bar and the recording.
  await page.getByRole('button', { name: 'Hand in' }).focus()
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press('Shift+Tab')
    const clear = await page.evaluate(() => {
      const focused = document.activeElement!.closest('label') ?? document.activeElement!
      const under = Math.max(...['.ds-pl-bar', '.ds-pl-rec'].map((part) => document.querySelector(part)!.getBoundingClientRect().bottom))
      const top = focused.getBoundingClientRect().top
      return document.activeElement!.closest('.ds-pl-rec, .ds-pl-bar') !== null || top >= under - 1 ? true : `${focused.outerHTML.slice(0, 120)} top ${top}, covered to ${under}, scrolled ${window.scrollY}`
    })
    expect(clear, `step ${step}`).toBe(true)
  }
  await page.context().close()
})

test('mock Hören: nothing jumps as the recording is about to start, starts and ends', async ({ browser }) => {
  test.setTimeout(150_000)
  const page = await beginMock(browser)
  await expect(page.getByText(/^Read the questions/)).toBeVisible()
  await page.evaluate(() => ((window as unknown as { shift: number }).shift = 0))
  await expect(page.getByText('Recording 2 of 2')).toBeVisible({ timeout: 120_000 })
  expect(await shift(page)).toBeLessThan(0.05)
  await page.context().close()
})

test('listening: the recording with the keyboard, the questions and the result', async ({ browser }) => {
  test.slow()
  const page = await signedIn(browser, 'admin')
  const { items } = exampleTask('beispiel-hoeren-1') as { items: { answer: string; prompt: string }[] }
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-1']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page).toHaveURL(/\/listening\/attempt\/\d+$/)
  const recording = page.getByRole('region', { name: 'Recording' })
  const play = recording.getByRole('button', { name: 'Play' })
  await play.focus()
  await page.keyboard.press('Enter')
  await expect(recording.getByRole('button', { name: 'Pause' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(play).toBeFocused()
  for (const name of ['Back 5 seconds', 'From the start', 'Slower', 'How far?']) {
    await page.keyboard.press('Tab')
    await expect(recording.getByRole('button', { name })).toBeFocused()
  }
  const key = page.getByRole('group', { name: items[0].prompt }).getByRole('radio', { name: new RegExp(`^${items[0].answer} `) })
  await key.focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()
  await expect(key).toBeFocused()
  await expectStillOnLoad(page)
  await accessibleEverywhere(page)
  await page.setViewportSize({ height: 740, width: 360 })
  expect(await overflow(page)).toBe(0)
  await page.setViewportSize({ height: 956, width: 440 })
  await inBangla(page)
  await expect(page.getByRole('region', { name: 'Recording' }).getByRole('button', { name: 'Play' })).toBeVisible()
  await looksPerTheme(page, 'listening')

  await page.getByRole('button', { name: 'Check answers' }).click()
  const yes = page.getByRole('button', { name: 'Yes, check' })
  if (await yes.count()) await yes.click()
  await expect(page.getByRole('heading', { name: /of \d+ right$/ })).toBeFocused()
  await expect(page.getByRole('region', { name: 'Transcript' })).toBeVisible()
  await accessibleEverywhere(page)
  await page.context().close()
})

test('a mock exam: the question before leaving, the parts in order and the result', async ({ browser }) => {
  // Five states, each checked in every look.
  test.setTimeout(300_000)
  const page = await signedIn(browser, 'admin')
  const hoeren = exampleTask('beispiel-hoeren-1') as { items: { answer: string; prompt: string }[] }
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Hören' })).toBeFocused()
  await expect(page.getByRole('timer', { name: 'Time left in Hören' })).toBeVisible()
  await expect(page.getByText('Listen. The recording plays once.')).toBeVisible({ timeout: 30_000 })

  // While it plays, the way out asks first. Stay has the focus, Escape stays, Tab leads to Leave.
  await page.getByRole('link', { name: 'Leave', exact: true }).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Leave while the recording plays?' })
  await expect(dialog.getByRole('button', { name: 'Stay' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('link', { name: 'Leave', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByRole('button', { name: 'Leave' })).toBeFocused()
  for (const theme of themes) {
    for (const mode of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: mode as 'dark' | 'light', reducedMotion: 'reduce' })
      await look(page, theme, mode)
      expect(await axe(page), `${theme} ${mode}`).toEqual([])
    }
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await look(page, 'coded', 'light')
  await dialog.getByRole('button', { name: 'Stay' }).click()

  await page.getByRole('group', { name: hoeren.items[0].prompt }).getByRole('radio', { name: new RegExp(`^${hoeren.items[0].answer} `) }).check()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeVisible()
  await page.setViewportSize({ height: 740, width: 360 })
  expect(await overflow(page)).toBe(0)
  await page.setViewportSize({ height: 956, width: 440 })
  await accessibleEverywhere(page)
  const changing = [page.getByRole('timer'), page.locator('.ds-pl-rec'), page.locator('.ds-pl-column > .ds-t-meta'), page.locator('.ds-pl-save')]
  await looksPerTheme(page, 'mock', changing)
  // Under exam conditions "Hand in" asks once.
  await page.getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByText("Hand in this part? Answers can't be changed afterwards.")).toBeVisible()
  await page.getByRole('button', { name: 'Keep working' }).click()
  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('button', { name: 'Hand in' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Lesen' })).toBeFocused()
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('button', { name: 'Hand in' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeFocused()
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'Write task A' }).click()
  await page.getByRole('textbox', { name: /letter/i }).fill('Sehr geehrte Damen und Herren, ich kann leider morgen nicht kommen. Mit freundlichen Grüßen')
  await expect(page.getByText(/saved/i).first()).toBeVisible()
  await accessibleEverywhere(page)
  await page.getByRole('button', { name: 'Hand in' }).click()
  if (await page.getByRole('button', { name: 'Keep working' }).count()) await page.getByRole('button', { name: 'Hand in' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Result of the mock exam' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-player]')).toBeVisible()
  await accessibleEverywhere(page)
  await page.setViewportSize({ height: 740, width: 360 })
  expect(await overflow(page)).toBe(0)
  await page.context().close()
})
