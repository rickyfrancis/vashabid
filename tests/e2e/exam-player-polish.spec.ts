import { expect, test, type Browser, type Page } from '@playwright/test'

import en from '../../messages/en.json' with { type: 'json' }
import { hasBuild, startApp } from './support/app-server'
import { accounts, asAdmin, copyOf, look, overflow, signedIn as signedInTo, themes } from './support/player'

/**
 * Polish of the exercise players (#187): the recording that stays in view, the bar, time up, layout shift, the question
 * before leaving and motion. An admin goes through them, as the `players` area stays off.
 */
test.use({
  launchOptions: { args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  viewport: { height: 956, width: 440 },
})
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const tasks: Record<string, number> = {}
const forms: number[] = []
const made: number[] = []
/** A whole written part to listen to, and one that is a single part of Lesen. */
const listeningForm = 500 + Math.floor(Math.random() * 90)
const readingForm = 600 + Math.floor(Math.random() * 90)
let switches: { players?: boolean }
let app: Awaited<ReturnType<typeof startApp>>
const base = () => `http://localhost:${app.port}`
const signedIn = (browser: Browser, options?: Parameters<typeof signedInTo>[3]) => signedInTo(browser, base, 'admin', options)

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
    for (const key of ['beispiel-lesen-2', 'beispiel-hoeren-4', 'beispiel-sprechen-1']) tasks[key] = await copy(key)
    for (const [number, keys] of [[listeningForm, ['beispiel-hoeren-1', 'beispiel-hoeren-4']], [readingForm, ['beispiel-lesen-1']]] as const) {
      const inForm = []
      for (const key of keys) inForm.push(await copy(key, `form-${number}`))
      const saved = await request.post('/api/exam-forms', { data: { _status: 'published', number, tasks: inForm, title: `Probesatz ${number}` } })
      expect(saved.status(), await saved.text()).toBe(201)
      forms.push((await saved.json()).doc.id)
    }
  })
})

test.afterAll(async ({ browser }) => {
  if (app) {
    await asAdmin(browser, base, async (request) => {
      expect((await request.post('/api/globals/design-preview', { data: switches })).ok()).toBe(true)
      for (const address of [...accounts.map((id) => `/api/users/${id}`), ...forms.map((id) => `/api/exam-forms/${id}`), ...made.map((id) => `/api/exam-tasks/${id}`)]) {
        const gone = await request.delete(address)
        expect(gone.status(), `${address}: ${await gone.text()}`).toBe(200)
      }
    })
  }
  await app?.stop()
})

async function beginMock(page: Page, number: number) {
  await page.goto('/en/exams/dtz-b1/mock')
  const card = page.getByRole('region', { name: `Probesatz ${number}` })
  await card.getByRole('button', { name: `Begin practice exam ${number}` }).click()
  await card.getByRole('button', { name: 'Yes, begin' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/dtz-b1\/mock\/\d+$/)
  await expect(page.locator('[data-player]')).toBeVisible()
}

/** Backwards from `from` with the keyboard: each focused answer stays clear of the bar and of a recording that sticks. */
async function clearGoingUp(page: Page, from: string, steps: number) {
  await page.locator(from).focus()
  for (let step = 0; step < steps; step++) {
    await page.keyboard.press('Shift+Tab')
    const covered = await page.evaluate(() => {
      const focused = document.activeElement!
      if (!focused.closest('.ds-pl-question')) return null
      const stuck = ['.ds-pl-bar', '.ds-pl-rec'].map((part) => document.querySelector<HTMLElement>(part)!).filter((part) => getComputedStyle(part).position === 'sticky')
      const under = Math.max(...stuck.map((part) => part.getBoundingClientRect().bottom))
      const box = (focused.closest('label') ?? focused).getBoundingClientRect()
      const answers = document.querySelector('.ds-pl-answerbar')?.getBoundingClientRect().top ?? window.innerHeight
      return box.top >= under - 1 && box.bottom <= answers + 1 ? null : `top ${box.top} bottom ${box.bottom}, covered to ${under}, answer bar at ${answers}`
    })
    expect(covered, `step ${step}`).toBeNull()
  }
}

/** The recording never takes more than this of the screen. */
async function heldSmall(page: Page) {
  const { height, window: screen } = await page.locator('.ds-pl-rec').evaluate((element) => ({ height: element.getBoundingClientRect().height, window: window.innerHeight }))
  expect(height).toBeLessThanOrEqual(Math.min(320, screen / 2) + 1)
}

test('mock Hören in Bangla on a small phone: what was played away and the next recording never cover the question', async ({ browser }) => {
  test.setTimeout(180_000)
  const page = await signedIn(browser)
  await beginMock(page, listeningForm)
  await expect(page.getByText(en.ExamListening.playing)).toBeVisible({ timeout: 90_000 })
  // Gone while it plays, and back: it counts as played, and the page says so above the next one.
  await page.setViewportSize({ height: 640, width: 360 })
  await page.goto(page.url().replace('/en/', '/bn/'))
  await expect(page.locator('.ds-pl-rec .ds-pl-alert')).toBeVisible()
  expect(await overflow(page)).toBe(0)
  await heldSmall(page)
  await clearGoingUp(page, '.ds-pl-answerbar button', 8)
  // A phone with a notch: the bar is taller by it.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-top', '47px')
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  await clearGoingUp(page, '.ds-pl-answerbar button', 8)
  await page.context().close()
})

test('listening: a recording that fails to load leaves the question in view, loading and with the retry', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.setViewportSize({ height: 640, width: 360 })
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/audio', async (route) => {
    await held
    await route.abort()
  })
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-4']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page.locator('.ds-pl-rec').getByText(en.ExamListening.loading)).toBeVisible()
  await heldSmall(page)
  answer()
  await expect(page.getByRole('button', { name: en.ExamListening.retry })).toBeVisible()
  await heldSmall(page)
  await clearGoingUp(page, '.ds-pl-answerbar button', 8)
  await page.context().close()
})

test('listening on a phone held sideways: the recording stops sticking and the questions have the room', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.setViewportSize({ height: 390, width: 844 })
  await page.goto(`/en/exams/dtz-b1/practise/listening/${tasks['beispiel-hoeren-4']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page.getByRole('region', { name: 'Recording' }).getByRole('button', { name: 'Play' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.locator('.ds-pl-rec')).not.toBeInViewport()
  await clearGoingUp(page, '.ds-pl-answerbar button', 8)
  await page.context().close()
})

test('a mock on a small phone with an answer not sent: the bar still names the part', async ({ browser }) => {
  const page = await signedIn(browser, { serviceWorkers: 'block' })
  await beginMock(page, listeningForm)
  await page.setViewportSize({ height: 740, width: 360 })
  await page.route('**/answers', (route) => route.abort())
  await page.locator('.ds-pl-question').first().getByRole('radio').first().check()
  for (const language of ['en', 'bn']) {
    if (language === 'bn') {
      await page.goto(page.url().replace('/en/', '/bn/'))
      await page.locator('.ds-pl-question').first().getByRole('radio').nth(1).check()
    }
    await expect(page.locator('.ds-pl-save[data-state="unsent"]')).toBeVisible()
    const title = page.locator('.ds-pl-title')
    for (const theme of themes) {
      await look(page, theme, 'light')
      expect(await title.evaluate((element) => element.scrollWidth - element.clientWidth), `${language} ${theme}`).toBe(0)
      expect((await page.locator('.ds-pl-bar').boundingBox())!.height).toBeLessThan(70)
      expect(await overflow(page)).toBe(0)
    }
  }
  await page.context().close()
})

test('time runs out with the hand-in question open: it closes, the part is handed in and the focus goes to the result', async ({ browser }) => {
  const page = await signedIn(browser, { serviceWorkers: 'block' })
  await page.clock.install()
  await beginMock(page, readingForm)
  await page.getByRole('button', { name: 'Hand in' }).press('Enter')
  await expect(page.getByText(en.ExamItems.handInSure)).toBeVisible()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/answers', async (route) => {
    if (route.request().postDataJSON().end) await held
    await route.continue()
  })
  await page.clock.fastForward('03:00:00')
  await expect(page.getByText(en.ExamItems.handInSure)).toBeHidden()
  // Read with the focus it takes, and no alert besides.
  await expect(page.locator('.ds-pl-end [role="group"]')).toBeFocused()
  await expect(page.locator('.ds-pl-end [role="alert"]')).toHaveCount(0)
  release()
  await expect(page.getByRole('heading', { level: 1, name: en.ExamMock.result.title })).toBeFocused()
  await page.context().close()
})

test('reading: an English reload after a Bangla visit moves nothing', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks['beispiel-lesen-2']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page).toHaveURL(/\/reading\/attempt\/\d+$/)
  const url = page.url()
  for (const [width, height] of [[360, 740], [440, 956], [1536, 864]]) {
    await page.setViewportSize({ height, width })
    await page.goto(url.replace('/en/', '/bn/'))
    await expect(page.locator('[data-player]')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await page.goto(url)
    await page.reload()
    await expect(page.locator('[data-player]')).toBeVisible()
    await page.waitForLoadState('networkidle')
    const moved = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const found: string[] = []
          let total = 0
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as unknown as Array<{ sources?: Array<{ currentRect: DOMRect; node: Element | null; previousRect: DOMRect }>; value: number }>) {
              total += entry.value
              for (const source of entry.sources ?? []) {
                const node = source.node instanceof Element ? source.node : (source.node as Node | null)?.parentElement
                found.push(`${entry.value.toFixed(3)} ${node?.tagName}.${node?.className} ${source.previousRect.y},${source.previousRect.height} → ${source.currentRect.y},${source.currentRect.height}`)
              }
            }
          }).observe({ buffered: true, type: 'layout-shift' })
          setTimeout(() => resolve(total < 0.05 ? [] : found), 500)
        }),
    )
    expect(moved, `${width} px`).toEqual([])
  }
  await page.context().close()
})

test('speaking: the step is said once, in the bar', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}`)
  await page.getByRole('button', { name: 'Begin' }).press('Enter')
  await expect(page.locator('.ds-pl-count')).toBeVisible()
  // On the page it is only for a screen reader, with the heading that takes the focus.
  const line = page.locator('.ds-pl-column').getByText(/^Step 1 of/)
  expect((await line.boundingBox())!.width).toBeLessThanOrEqual(1)
  await expect(page.getByRole('heading', { level: 2 })).toHaveAccessibleDescription(/^Step 1 of/)
  await page.context().close()
})

test('the question before leaving, with the app’s service worker at work', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.goto('/en/exams/dtz-b1/practise')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}/record`)
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await page.getByRole('button', { name: 'Start recording' }).first().press('Enter')
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible()
  const dialog = page.getByRole('dialog', { name: en.Player.unsaved.title })
  await page.getByRole('link', { name: 'Leave', exact: true }).press('Enter')
  await expect(dialog).toContainText('Your recording is only on this page.')
  await dialog.getByRole('button', { name: 'Stay' }).press('Enter')
  await expect(dialog).toBeHidden()
  await page.goBack()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Stay' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible()
  // The entry that catches Back comes again once the dialog has closed, which the browser says a moment later.
  await expect(dialog).toBeHidden()
  await expect.poll(() => page.evaluate(() => 'vashabidRecordingGuard' in (history.state ?? {}))).toBe(true)
  // The browser's own question too: the recording would be gone with the page.
  page.on('dialog', (question) => void question.accept())
  await page.getByRole('link', { name: 'Leave', exact: true }).press('Enter')
  await dialog.getByRole('button', { name: 'Leave' }).press('Enter')
  await expect(page).not.toHaveURL(/\/record$/)
  await page.context().close()
})

test('with reduced motion asked for, nothing in a player moves', async ({ browser }) => {
  const page = await signedIn(browser)
  await page.goto(`/en/exams/dtz-b1/practise/reading/${tasks['beispiel-lesen-2']}`)
  await page.getByRole('button', { name: 'Practise' }).click()
  await expect(page.locator('[data-player]')).toBeVisible()
  const moving = () =>
    page.evaluate(() => {
      const found = new Set<string>()
      for (const element of document.querySelectorAll('[data-player] *')) {
        for (const pseudo of [undefined, '::before', '::after', '::backdrop']) {
          if (pseudo === '::backdrop' && !element.matches('dialog[open]')) continue
          const style = getComputedStyle(element, pseudo)
          // The site's rule leaves a hundredth of a millisecond, so that what waits for a transition's end still hears it.
          const lasts = (times: string) => times.split(', ').some((time) => parseFloat(time) > 0.001)
          const moves = lasts(style.transitionDuration) || (style.animationName !== 'none' && lasts(style.animationDuration))
          if (moves && !element.matches('.ds-spinner, .animate-spin')) found.add(`${element.tagName}.${element.className} ${pseudo ?? ''}`)
        }
      }
      return [...found]
    })
  expect(await moving()).toEqual([])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await moving()).not.toEqual([])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/en/exams/dtz-b1/practise/speaking/${tasks['beispiel-sprechen-1']}/record`)
  await page.getByRole('button', { name: 'Start recording' }).first().press('Enter')
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible()
  await page.getByRole('link', { name: 'Leave', exact: true }).press('Enter')
  await expect(page.getByRole('dialog', { name: en.Player.unsaved.title })).toBeVisible()
  expect(await moving()).toEqual([])
  await page.context().close()
})
