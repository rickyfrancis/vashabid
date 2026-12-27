import { readFileSync } from 'node:fs'
import path from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import bn from '../../messages/bn.json' with { type: 'json' }
import en from '../../messages/en.json' with { type: 'json' }
import { hasBuild, startApp } from './support/app-server'
import { accounts, asAdmin, copyOf, look, overflow, signedIn, themes, chooseState } from './support/player'

/**
 * The sweep over the players of the new design (#187): every exercise in progress, with the hand-in question, at the
 * leave question and on its result, in both languages. Every theme and mode at the target phone (440 px) and the laptop
 * (1536 px); at the small phone and the large desktop, where only the layout differs, Coded light and dark. One test per
 * exercise and width, so that each is small enough to run again by itself, with the two languages side by side.
 */
test.use({
  actionTimeout: 20_000,
  launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
})
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const widths = [[360, 740], [440, 956], [1536, 864], [2048, 1152]] as const
const fullWidths: number[] = [440, 1536]
const modes = ['light', 'dark'] as const
/** The rules a theme or mode can break: they change tokens only, so the page's structure is the same in all of them. */
const byLook = ['color-contrast', 'link-in-text-block', 'target-size']
const languages = [['en', en], ['bn', bn]] as const
const manifest = JSON.parse(readFileSync('src/lib/exam-import/example/audio/manifest.json', 'utf8'))
const tasks: Record<string, number> = {}
const made: number[] = []
const formNumber = 400 + Math.floor(Math.random() * 90)
let form: number
let switches: { players?: boolean }
let app: Awaited<ReturnType<typeof startApp>>
const base = () => `http://localhost:${app.port}`

test.beforeAll(async ({ browser }) => {
  app = await startApp({ MOCK_SHORT_FORMS: 'true', AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'not-a-key', NODE_OPTIONS: `--import=${path.resolve('tests/e2e/support/anthropic-stand-in.mjs')}` })
  await asAdmin(browser, base, async (request) => {
    const stored = await (await request.get('/api/globals/design-preview')).json()
    switches = { players: stored.players }
    expect((await request.post('/api/globals/design-preview', { data: { players: false } })).ok()).toBe(true)
    const copy = async (key: string, pool?: string) => {
      const id = await copyOf(request, key, pool)
      made.push(id)
      return id
    }
    for (const key of ['beispiel-lesen-2', 'beispiel-hoeren-1', 'beispiel-schreiben', 'beispiel-sprechen-1', 'beispiel-sprechen-3']) tasks[key] = await copy(key)
    const inForm = []
    for (const key of ['beispiel-hoeren-1', 'beispiel-lesen-1', 'beispiel-schreiben', 'beispiel-schreiben']) inForm.push(await copy(key, `form-${formNumber}`))
    const saved = await request.post('/api/exam-forms', { data: { _status: 'published', number: formNumber, tasks: inForm, title: `Probesatz ${formNumber}` } })
    expect(saved.status(), await saved.text()).toBe(201)
    form = (await saved.json()).doc.id
  })
})

test.afterAll(async ({ browser }) => {
  if (app) {
    await asAdmin(browser, base, async (request) => {
      expect((await request.post('/api/globals/design-preview', { data: switches })).ok()).toBe(true)
      // The accounts first: a task that somebody has answered can't be deleted.
      for (const address of [...accounts.map((id) => `/api/users/${id}`), `/api/exam-forms/${form}`, ...made.map((id) => `/api/exam-tasks/${id}`)]) {
        const gone = await request.delete(address)
        expect(gone.status(), `${address}: ${await gone.text()}`).toBe(200)
      }
    })
  }
  await app?.stop()
})

/**
 * With the keyboard through the page: the focus goes on in the order of the document, and whatever has it looks
 * different from how it looks without.
 */
async function walk(page: Page, state: string) {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo(0, 0)
    ;(window as unknown as { walked: Element[] }).walked = []
  })
  for (let step = 0; step < 25; step++) {
    await page.keyboard.press('Tab')
    const found = await page.evaluate(() => {
      const walked = (window as unknown as { walked: Element[] }).walked
      const focused = document.activeElement
      if (!focused || focused === document.body || walked.includes(focused)) return 'round'
      const before = walked.at(-1)
      walked.push(focused)
      const around = [focused, focused.closest('label'), focused.parentElement].filter((each) => each !== null)
      const drawn = () => around.map((each) => { const style = getComputedStyle(each); return [style.outlineStyle, style.outlineWidth, style.boxShadow, style.borderColor, style.backgroundColor, style.textDecorationLine].join() }).join()
      const withIt = drawn()
      ;(focused as HTMLElement).blur()
      const without = drawn()
      ;(focused as HTMLElement).focus({ focusVisible: true } as FocusOptions)
      const name = `${focused.tagName} ${focused.getAttribute('aria-label') ?? focused.textContent?.trim().slice(0, 30)}`
      if (withIt === without) return `no visible focus: ${name}`
      // Not wholly under a bar that sticks (WCAG 2.4.11).
      const box = (focused.closest('label') ?? focused).getBoundingClientRect()
      const covering = ['.ds-pl-bar', '.ds-pl-answerbar', '.ds-pl-rec', '.ds-pl-switch']
        .flatMap((part) => [...document.querySelectorAll(part)])
        .filter((part) => getComputedStyle(part).position === 'sticky' && !part.contains(focused))
        .map((part) => part.getBoundingClientRect())
      const hidden = covering.some((over) => over.height > 0 && box.top >= over.top - 1 && box.bottom <= over.bottom + 1)
      if (hidden) return `focus under a bar: ${name}`
      // A dialog goes round inside itself, and so may start anywhere.
      if (before && !focused.closest('dialog') && !(before.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING)) return `out of order: ${name}`
      return null
    })
    if (found === 'round') break
    expect(found, state).toBeNull()
  }
}

/** The state as it is: nothing wider than the screen, no violation in any theme and mode, and the keyboard's way. */
async function swept(page: Page, state: string) {
  const found: string[] = []
  await page.evaluate(() => document.fonts.ready)
  const looks = fullWidths.includes(page.viewportSize()!.width) ? themes : themes.slice(0, 1)
  for (const theme of looks) {
    for (const mode of modes) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' })
      await look(page, theme, mode)
      // What lies half under a bar that sticks is a matter of scrolling, so the bars let go for the size of targets.
      // That the keyboard never ends up under one is checked by `walk`.
      await page.evaluate(() => document.adoptedStyleSheets[0].insertRule('.ds-pl-bar, .ds-pl-answerbar, .ds-pl-rec, .ds-pl-switch { position: static !important }'))
      expect(await overflow(page), `${state} ${theme}: wider than the screen`).toBe(0)
      // Legacy mode: otherwise every run opens a blank page to merge what cross-origin frames found, and there are none.
      const axe = new AxeBuilder({ page }).setLegacyMode(true)
      const isFirst = theme === themes[0] && mode === modes[0]
      const { violations } = await (isFirst ? axe.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).disableRules(['document-title']) : axe.withRules(byLook)).analyze()
      for (const violation of violations) found.push(`${theme} ${mode}: ${violation.id} ${violation.nodes.map(({ any, target }) => `${target.join(' ')} [${any[0]?.message ?? ''}]`).slice(0, 3).join(', ')}`)
    }
  }
  expect(found, state).toEqual([])
  // Apart from axe, which looks once: after an answer the page comes anew, and its title a moment after it.
  await expect(page, `${state}: has a title`).toHaveTitle(/\S/)
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await look(page, 'coded', 'light')
  await walk(page, state)
}

type Words = typeof en
type Flow = (page: Page, locale: string, m: Words) => Promise<void>

/** One test per width; in it, both languages, each with an account of its own. */
function sweep(exercise: string, flow: Flow) {
  for (const [width, height] of widths) {
    test(`${exercise} at ${width} px`, async ({ browser }) => {
      // The longest takes about 25 seconds.
      test.setTimeout(120_000)
      // Signed in one after the other, then side by side.
      const signedInFor: [Page, string, Words][] = []
      for (const [locale, m] of languages) signedInFor.push([await signedIn(browser, base, 'admin', { serviceWorkers: 'block', viewport: { height, width } }), locale, m as Words])
      await Promise.all(signedInFor.map(async ([page, locale, m]) => {
        await flow(page, locale, m)
        await page.context().close()
      }))
    })
  }
}

const inLanguage = (page: Page, locale: string) => page.goto(page.url().replace('/en/', `/${locale}/`))
const player = (page: Page) => expect(page.locator('[data-player]')).toBeVisible()
const button = (page: Page, name: string) => page.getByRole('button', { exact: true, name })
/** On a narrow screen a text and its questions are turned to; on a wide one they stand side by side. */
async function toQuestions(page: Page) {
  const turn = page.locator('.ds-pl-switch label').nth(1)
  if (await turn.isVisible()) await turn.click()
}

/** A practice task of reading or listening: in progress, the question before checking, the result. */
function practice(part: 'listening' | 'reading', key: string): Flow {
  return async (page, locale) => {
    await page.goto(`/en/exams/dtz-b1/practise/${part}/${tasks[key]}`)
    await button(page, en.ExamReading.begin.practice).click()
    await expect(page).toHaveURL(/\/attempt\/\d+$/)
    await inLanguage(page, locale)
    await player(page)
    if (part === 'reading') await toQuestions(page)
    // The question before checking asks about what is left open: a task with one item is left as it is.
    const questions = page.locator('.ds-pl-question')
    if ((await questions.count()) > 1) {
      await questions.first().getByRole('radio').first().check()
      await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeAttached()
    }
    await swept(page, 'in progress')
    await page.locator('.ds-pl-end-row button').click()
    await swept(page, 'the question before checking')
    await page.locator('.ds-pl-ask button').first().click()
    await expect(page.locator('.ds-pl-result')).toBeVisible()
    await swept(page, 'result')
  }
}

sweep('reading', practice('reading', 'beispiel-lesen-2'))
sweep('listening', practice('listening', 'beispiel-hoeren-1'))

sweep('mock exam', async (page, locale, m) => {
  await page.clock.install()
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Probesatz ${formNumber}` })
  await card.getByRole('button', { name: `Begin practice exam ${formNumber}` }).click()
  await card.getByRole('button', { name: en.ExamMock.beginYes }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  await inLanguage(page, locale)
  await player(page)
  await swept(page, 'Hören')
  // Past the time to read, and no further: the part's own time runs on.
  await page.clock.fastForward('00:35')
  await expect(page.getByText(m.ExamListening.playing)).toBeVisible()
  // The recording is short, and the question goes when it ends: it plays as slowly as a browser lets it.
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => (audio.playbackRate = 0.0625))
  await page.getByRole('link', { exact: true, name: m.Player.leave }).press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await swept(page, 'the leave question')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: m.ExamMock.stay }).press('Enter')

  const handIn = () => page.locator('.ds-pl-end-row button').click()
  const sure = () => page.locator('.ds-pl-ask button').first().click()
  await handIn()
  await swept(page, 'the hand-in question')
  await sure()
  await expect(page.getByRole('heading', { level: 1, name: 'Lesen' })).toBeFocused()
  await swept(page, 'Lesen')
  await handIn()
  await sure()
  await expect(page.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeFocused()
  await swept(page, 'Schreiben, the tasks')
  await button(page, m.ExamMock.writeA).click()
  await page.getByRole('textbox', { name: m.ExamWriting.write.label }).fill('Sehr geehrte Damen und Herren, ich kann leider morgen nicht kommen. Mit freundlichen Grüßen')
  await swept(page, 'Schreiben, the letter')
  await button(page, m.ExamWriting.write.handIn).click()
  await swept(page, 'the question before the letter is handed in')
  await page.getByRole('button', { name: new RegExp(`^(${m.ExamWriting.consent.agree}|${m.ExamWriting.write.handIn})$`) }).last().click()
  await expect(page.getByRole('heading', { level: 1, name: m.ExamMock.result.title })).toBeVisible({ timeout: 30_000 })
  await swept(page, 'result')
})

sweep('writing', async (page, locale, m) => {
  const address = `/${locale}/exams/dtz-b1/practise/writing/${tasks['beispiel-schreiben']}`
  // A text the browser can not keep and the server does not get is asked about.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('full')) return
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.goto(address)
  await player(page)
  await button(page, m.ExamWriting.start.practice).click()
  const letter = page.getByRole('textbox', { name: m.ExamWriting.write.label })
  await letter.fill('Sehr geehrte Frau Lorenz, ich kann nächste Woche leider nicht kommen, weil ich arbeiten muss. Könnten Sie mir bitte schreiben, was ich zu Hause üben kann? Mit freundlichen Grüßen')
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeAttached()
  await swept(page, 'in progress')
  await page.evaluate(() => sessionStorage.setItem('full', 'yes'))
  await page.reload()
  await expect(letter).toBeEditable()
  await page.route('**/*', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
  await letter.press('End')
  await letter.pressSequentially(' P.S.')
  await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
  await swept(page, 'not sent')
  await page.getByRole('link', { exact: true, name: m.Player.leave }).press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await swept(page, 'the leave question')
  await page.getByRole('dialog').getByRole('button', { name: m.Player.unsaved.stay }).press('Enter')
  await page.unroute('**/*')
  await page.evaluate(() => sessionStorage.removeItem('full'))
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeAttached({ timeout: 30_000 })
  await button(page, m.ExamWriting.write.handIn).press('Enter')
  await swept(page, 'the hand-in question')
  await button(page, m.ExamWriting.consent.agree).press('Enter')
  await expect(page.getByRole('heading', { name: m.ExamWriting.grade.title })).toBeVisible({ timeout: 30_000 })
  await swept(page, 'result')
})

sweep('speaking for two and alone', async (page, locale, m) => {
  const address = `/${locale}/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}`
  await page.goto(address)
  await player(page)
  await swept(page, 'setup')
  await button(page, m.ExamSpeaking.begin).press('Enter')
  const bar = page.getByRole('progressbar')
  await expect(bar).toBeAttached()
  await swept(page, 'a step')
  const steps = Number(await bar.getAttribute('aria-valuemax'))
  for (let step = 1; step <= steps; step += 1) {
    await expect(bar).toHaveAttribute('aria-valuenow', String(step))
    // A tap right after a step came is taken for the one before: the button says when it takes one.
    const next = button(page, step === steps ? m.ExamSpeaking.finish : m.ExamSpeaking.next)
    await expect(next).toHaveAttribute('aria-disabled', 'false')
    await next.press('Enter')
  }
  await expect(page.getByRole('heading', { name: m.ExamSpeaking.doneTitle })).toBeFocused()
  await swept(page, 'done')

  await page.goto(`${address}/record`)
  await player(page)
  await page.getByRole('button', { name: m.ExamSpeakingPractice.record.start }).first().press('Enter')
  const stop = button(page, m.ExamSpeakingPractice.record.stop)
  await expect(stop).toBeVisible()
  await swept(page, 'recording')
  await page.getByRole('link', { exact: true, name: m.Player.leave }).press('Enter')
  await swept(page, 'the leave question')
  await page.getByRole('dialog').getByRole('button', { name: m.Player.unsaved.stay }).press('Enter')
  // Something has been recorded once its clock has gone on.
  const clock = page.locator('.ds-pl-main p.tabular-nums')
  const then = await clock.textContent()
  await expect(clock).not.toHaveText(then!)
  await stop.press('Enter')
  await expect(page.locator('audio').first()).toBeAttached()
  await swept(page, 'recorded')
})

sweep('speaking with the AI partner', async (page, locale, m) => {
  await page.goto(`/${locale}/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-3']}/record`)
  await player(page)
  await button(page, m.ExamConversation.consent.agree).press('Enter')
  await button(page, m.ExamConversation.begin.learner).press('Enter')
  const box = page.getByRole('textbox', { name: m.ExamConversation.compose.label })
  await box.fill('Wollen wir am Samstag an den See fahren?')
  await swept(page, 'in progress')
  await page.getByRole('link', { exact: true, name: m.Player.leave }).press('Enter')
  await swept(page, 'the leave question')
  await page.getByRole('dialog').getByRole('button', { name: m.Player.unsaved.stay }).press('Enter')
  await button(page, m.ExamConversation.compose.send).press('Enter')
  await expect(page.getByText('Gute Idee!').first()).toBeVisible({ timeout: 30_000 })
  await button(page, m.ExamConversation.end).press('Enter')
  await swept(page, 'the question before feedback')
  await button(page, m.ExamConversation.handIn.button).press('Enter')
  await expect(page.getByRole('heading', { name: m.ExamSpeakingPractice.grade.title })).toBeVisible({ timeout: 30_000 })
  await swept(page, 'result')
})

sweep('dictation', async (page, locale, m) => {
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-1']}`)
  await button(page, en.ExamListening.begin.practice).click()
  await button(page, en.ExamItems.check).click()
  await button(page, en.ExamItems.yesCheck).click()
  await page.getByRole('link', { name: en.ExamListening.toDictation }).click()
  await expect(page).toHaveURL(/\/dictation\/\d+$/)
  await inLanguage(page, locale)
  await player(page)
  await swept(page, 'in progress')
  const sentence: string = manifest.tasks['beispiel-hoeren-1'].sentences[0].text
  const field = page.getByRole('textbox', { name: m.ExamDictation.yourText }).first()
  await field.fill(sentence.toLowerCase())
  await button(page, m.ExamDictation.check).first().press('Enter')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await swept(page, 'checked')
})

sweep('Leben in Deutschland', async (page, locale, m) => {
  await page.goto('/en/exams/lid')
  await chooseState(page)
  const choose = () => page.getByRole('radiogroup').first().getByRole('radio').first().check()
  await page.goto(`/${locale}/exams/lid/quiz/staat`)
  await player(page)
  await swept(page, 'quiz')
  for (const last of [false, true]) {
    await choose()
    await button(page, m.ExamLid.check).press('Enter')
    await button(page, last ? m.ExamLid.seeResult : m.ExamLid.next).press('Enter')
  }
  await expect(page.locator('.ds-pl-result')).toBeVisible()
  await swept(page, 'quiz result')

  await page.goto(`/${locale}/exams/lid`)
  await button(page, m.ExamLid.beginTest).click()
  await expect(page).toHaveURL(/\/exams\/lid\/test\/\d+$/)
  await player(page)
  await choose()
  await expect(page.locator('.ds-pl-save[data-state="saved"]')).toBeAttached()
  await swept(page, 'test')
  await page.locator('.ds-pl-end-row button').press('Enter')
  await swept(page, 'the hand-in question')
  await page.locator('.ds-pl-ask button').first().press('Enter')
  await expect(page.locator('.ds-pl-result')).toBeVisible()
  await swept(page, 'test result')
})

sweep('words', async (page, locale, m) => {
  await page.goto(`/${locale}/exams/dtz-b1/words/check`)
  await player(page)
  await swept(page, 'quick check')
  await page.getByRole('checkbox').first().press('Space')
  await button(page, m.ExamArea.words.goOn).press('Enter')
  await expect(page.getByRole('progressbar')).toBeAttached()
  await swept(page, 'a question')
  await button(page, m.ExamArea.words.dontKnow).press('Enter')
  await swept(page, 'result of the group')

  await page.goto(`/${locale}/review`)
  await player(page)
  await button(page, m.Review.start).press('Enter')
  await expect(page.getByRole('progressbar')).toBeAttached()
  await swept(page, 'a card')
  await button(page, m.Review.showAnswer).press('Enter')
  await swept(page, 'its answer')
})
