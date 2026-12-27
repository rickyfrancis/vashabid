import { readFileSync } from 'node:fs'

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { grants } from './support/grants'
import { removeExamTask } from './support/exam-data'

/**
 * Native navigation (#190), in the production build: pages seen before show at once and are refreshed in place, the
 * tabs are ready in advance, a slow step keeps the current screen, exercise pages and accounts are never shown stale.
 */
test.use({ viewport: { height: 956, width: 440 } })
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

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

async function account(browser: Browser, name: string, features: string[], baseURL?: string, displayName = 'Exam learner') {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, baseURL, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName, email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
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

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Tabs', exact: true })
const tab = (page: Page, name: string) => tabs(page).getByRole('link', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })
const plan = (page: Page) => page.getByRole('list', { name: 'Today’s plan' })
const doneBoxes = (page: Page) => plan(page).getByRole('checkbox', { name: /^Done: / })

/** Client navigation requests carry `rsc: 1`; hold them back so the app has to deal with a slow round trip. */
async function delayRsc(page: Page, ms = 3000) {
  await page.route('**/*', async (route) => {
    if (route.request().headers()['rsc'] === '1') {
      await new Promise((resolve) => setTimeout(resolve, ms))
    }
    await route.continue()
  })
}

/** Records whether a skeleton ever appeared in the document, from now on (RSC navigations do not reload the page). */
async function watchSkeletons(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __skeletonSeen?: boolean }
    w.__skeletonSeen = false
    const check = () => {
      if (document.querySelector('.ds-skeleton')) w.__skeletonSeen = true
    }
    check()
    new MutationObserver(check).observe(document.documentElement, { attributes: true, childList: true, subtree: true })
  })
}

async function skeletonSeen(page: Page) {
  return page.evaluate(() => (window as unknown as { __skeletonSeen?: boolean }).__skeletonSeen === true)
}

/** Cumulative layout shift of the page, from now on. */
async function watchLayoutShift(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __cls?: number }
    w.__cls = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number }
        if (!shift.hadRecentInput) w.__cls = (w.__cls ?? 0) + shift.value
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

async function layoutShift(page: Page) {
  return page.evaluate(() => (window as unknown as { __cls?: number }).__cls ?? 0)
}

const switchAreas = (browser: Browser, baseURL: string | undefined, on: boolean) =>
  asAdmin(browser, baseURL, async (request) => {
    const saved = await request.post('/api/globals/design-preview', { data: { exam: on, frame: on, players: on } })
    expect(saved.ok(), await saved.text()).toBe(true)
  })

test.beforeAll(async ({ browser }, info) => switchAreas(browser, info.project.use.baseURL, true))
test.afterAll(async ({ browser }, info) => {
  await switchAreas(browser, info.project.use.baseURL, false)
  // The switches are cached on disk, which an app another spec starts from this build reads too: a page read now writes
  // them there as they are.
  await asAdmin(browser, info.project.use.baseURL, (request) => request.get('/en'))
})

async function learner(browser: Browser, page: Page, name: string, baseURL: string | undefined, displayName?: string) {
  await signIn(page, await account(browser, `native-${name}`, ['dtz-b1', 'lid'], baseURL, displayName))
  await expect(heading(page, 'Today')).toBeVisible()
}

/** Ticks the first entry of the plan in a second tab of the same account, and says what it is called. */
async function tickElsewhere(page: Page) {
  const other = await page.context().newPage()
  await other.goto('/en/exams/dtz-b1')
  const box = doneBoxes(other).first()
  const label = (await box.evaluate((input) => (input as HTMLInputElement).labels?.[0]?.textContent ?? '')).trim()
  await box.click()
  await expect(other.getByRole('list', { name: 'Done today' }).getByRole('checkbox', { name: label })).toBeChecked()
  await other.waitForLoadState('networkidle')
  await other.close()
  return page.getByRole('checkbox', { exact: true, name: label })
}

/** The tabs are fetched once the app is idle: after this they are there. */
const settle = (page: Page) => page.waitForLoadState('networkidle').then(() => page.waitForTimeout(2500)).then(() => page.waitForLoadState('networkidle'))

test('a tab seen before shows at once, and its figures are brought up to date in place', async ({ browser, page }, info) => {
  await learner(browser, page, 'seen', info.project.use.baseURL)
  await settle(page)
  await tab(page, 'Progress').click()
  await expect(heading(page, 'Progress')).toBeVisible()
  await tab(page, 'Today').click()
  await expect(heading(page, 'Today')).toBeVisible()
  await settle(page)
  const box = await tickElsewhere(page)

  await watchSkeletons(page)
  await delayRsc(page)
  await tab(page, 'Progress').click()
  await expect(heading(page, 'Progress')).toBeVisible({ timeout: 1000 })
  await tab(page, 'Today').click()
  await expect(heading(page, 'Today')).toBeVisible({ timeout: 1000 })
  // What was seen, until the answer is here.
  await expect(box).not.toBeChecked({ timeout: 500 })
  await expect(box).toBeChecked({ timeout: 10_000 })
  expect(await skeletonSeen(page)).toBe(false)
})

test('the first tap on a tab after a quiet moment shows the page at once', async ({ browser, page }, info) => {
  await learner(browser, page, 'first', info.project.use.baseURL)
  await settle(page)
  await watchSkeletons(page)
  await delayRsc(page)
  for (const name of ['Progress', 'Practise', 'Words', 'Exams']) {
    await tab(page, name).click()
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Today', { timeout: 1000 })
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'page', { timeout: 1000 })
  }
  expect(await skeletonSeen(page)).toBe(false)
})

test('coming back to the app refreshes the page in place, keeping the scroll position and the focus', async ({ browser, page }, info) => {
  await page.setViewportSize({ height: 600, width: 440 })
  await learner(browser, page, 'visible', info.project.use.baseURL)
  await settle(page)
  const box = await tickElsewhere(page)
  const shortDay = page.getByRole('switch').first()
  await shortDay.focus()
  // The page scrolls smoothly to what has the focus: wait until it has come to rest.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await page.waitForTimeout(800)
  const scrollY = await page.evaluate(() => window.scrollY)
  await watchSkeletons(page)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(box).toBeChecked({ timeout: 10_000 })
  await expect(shortDay).toBeFocused()
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollY)).toBeLessThan(120)
  expect(await skeletonSeen(page)).toBe(false)
})

test('coming back to the app leaves a round of question cards where it is', async ({ browser, page }, info) => {
  await learner(browser, page, 'round', info.project.use.baseURL)
  await page.goto('/en/exams/lid/cards')
  await expect(page.getByRole('heading', { name: /^Card 1 of \d+$/ })).toBeVisible()

  for (let n = 2; n <= 3; n++) {
    await page.getByRole('radiogroup').getByRole('radio').first().check()
    await page.getByRole('button', { name: 'Check' }).click()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page.getByRole('heading', { name: new RegExp(`^Card ${n} of`) })).toBeVisible()
  }

  // "Card 3 of 9", not only "Card 3": the cards still due would be fewer.
  const card = page.getByRole('heading', { name: /^Card 3 of/ })
  const where = await card.textContent()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(3000)
  expect(await card.textContent()).toBe(where)
})

test('coming back to the app leaves a quiz question and the chosen answer together', async ({ browser, page }, info) => {
  await learner(browser, page, 'round', info.project.use.baseURL)
  await page.goto('/en/exams/lid/quiz/gesellschaft')
  await page.getByRole('radiogroup').getByRole('radio').first().check()
  const before = await page.getByRole('radiogroup').textContent()

  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(3000)
  expect(await page.getByRole('radiogroup').textContent()).toBe(before)
  await expect(page.getByRole('radiogroup').getByRole('radio').first()).toBeChecked()
})

test('a slow step keeps the current screen and marks the tapped tab busy, without a layout shift', async ({ browser, page }, info) => {
  // Nothing is fetched ahead: every answer is slow from the start.
  await delayRsc(page)
  await learner(browser, page, 'slow', info.project.use.baseURL)
  await watchSkeletons(page)
  await watchLayoutShift(page)
  await tab(page, 'Progress').click()
  await expect(tab(page, 'Progress').locator('[data-busy]')).toHaveCount(1)
  await page.waitForTimeout(800)
  await expect(heading(page, 'Today')).toBeVisible()
  await expect(heading(page, 'Progress')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('[data-busy]')).toHaveCount(0)
  expect(await skeletonSeen(page)).toBe(false)
  expect(await layoutShift(page)).toBeLessThan(0.05)
})

test('a tick of the learner’s own shows on Today and Progress at once', async ({ browser, page }, info) => {
  await learner(browser, page, 'own', info.project.use.baseURL)
  await settle(page)
  await tab(page, 'Progress').click()
  await expect(page.getByText('0 min in 7 days').first()).toBeVisible()
  await tab(page, 'Practise').click()
  await expect(heading(page, 'Practise')).toBeVisible()
  await tab(page, 'Today').click()
  const row = plan(page).getByRole('listitem').first()
  const minutes = (await row.locator('.ed-plan-min').innerText()).replace(/\D/g, '')
  const label = (await row.getByRole('checkbox').evaluate((input) => (input as HTMLInputElement).labels?.[0]?.textContent ?? '')).trim()
  await page.getByRole('checkbox', { exact: true, name: label }).click()
  await page.waitForLoadState('networkidle')
  await tab(page, 'Progress').click()
  await expect(page.getByText(`${minutes} min in 7 days`).first()).toBeVisible()
  await tab(page, 'Today').click()
  await expect(page.getByRole('checkbox', { exact: true, name: label })).toBeChecked({ timeout: 1000 })
})

async function signOutHere(page: Page) {
  await page.getByRole('button', { name: /Account and settings/ }).first().click()
  await page.getByTestId('logout').click()
  await page.getByTestId('sign-out-confirm').click()
}

test('where a server action redirects, the page it brings is not fetched a second time', async ({ browser, page }, info) => {
  await learner(browser, page, 'redirect', info.project.use.baseURL)
  await page.goto('/en/exams/lid')
  // In the new design the state is in the exam's settings sheet (#216).
  await page.getByRole('button', { name: 'Test date and federal state' }).click()
  const sheet = page.getByRole('dialog', { name: 'Settings' })
  await sheet.getByRole('combobox', { name: 'Your federal state' }).selectOption({ label: 'Bayern' })
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet.getByText('Saved.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  const again: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/exams/lid/test/') && request.headers().rsc === '1') again.push(request.url())
  })
  await page.getByRole('button', { name: 'Begin a test' }).click()
  await expect(page).toHaveURL(/\/en\/exams\/lid\/test\/\d+$/)
  await page.waitForTimeout(1500)
  expect(again).toEqual([])
})

test('after signing out, another account sees nothing of the first one’s pages', async ({ browser, page }, info) => {
  await learner(browser, page, 'first-account', info.project.use.baseURL, 'Erstes Konto')
  await settle(page)
  await tab(page, 'Progress').click()
  await expect(heading(page, 'Progress')).toBeVisible()
  await signOutHere(page)
  await expect(page).not.toHaveURL(/sign-out/)
  await learner(browser, page, 'second-account', info.project.use.baseURL, 'Zweites Konto')
  for (const name of ['Progress', 'Today']) {
    await tab(page, name).click()
    await expect(heading(page, name)).toBeVisible()
    expect(await page.content()).not.toContain('Erstes Konto')
  }
})

test('an account changed in another tab leaves nothing of the first one behind', async ({ browser, page }, info) => {
  await learner(browser, page, 'here', info.project.use.baseURL, 'Erstes Konto')
  await settle(page)
  await tab(page, 'Progress').click()
  await expect(heading(page, 'Progress')).toBeVisible()
  await settle(page)
  const other = await page.context().newPage()
  await other.goto('/en/exams/dtz-b1')
  await signOutHere(other)
  await expect(other).not.toHaveURL(/sign-out/)
  await learner(browser, other, 'there', info.project.use.baseURL, 'Zweites Konto')
  // Today was seen under the first account: the step there is a page load, with nothing of it left.
  await tab(page, 'Today').click()
  await expect(heading(page, 'Today')).toBeVisible()
  await expect.poll(() => page.content()).not.toContain('Erstes Konto')
  expect(await page.content()).toContain('Zweites Konto')
})

/** Keeps note of whether something was on the screen at any moment from now on. */
async function watchFor(page: Page, selector: string, text: string) {
  await page.evaluate(
    ([selector, text]) => {
      const w = window as unknown as { __old?: boolean }
      w.__old = false
      const check = () => {
        if ([...document.querySelectorAll(selector)].some((element) => element.textContent?.trim() === text)) w.__old = true
      }
      check()
      new MutationObserver(check).observe(document.documentElement, { childList: true, characterData: true, subtree: true })
    },
    [selector, text],
  )
}
const sawIt = (page: Page) => page.evaluate(() => (window as unknown as { __old?: boolean }).__old === true)

/** A reading task of its own to practise, published. */
async function practiceTask(browser: Browser, baseURL: string | undefined): Promise<number> {
  return asAdmin(browser, baseURL, async (request) => {
    const { items, key, ...rest } = JSON.parse(readFileSync('src/lib/exam-import/example/tasks/beispiel-lesen-4.json', 'utf8'))
    expect(key).toBeTruthy()
    const created = await request.post('/api/exam-tasks', {
      data: { ...rest, _status: 'published', items: items.map(({ options, ...item }: { options?: string[] }) => ({ ...item, ...(options ? { options: options.map((text) => ({ text })) } : {}) })), pool: 'practice' },
    })
    expect(created.status(), await created.text()).toBe(201)
    return (await created.json()).doc.id as number
  })
}

const removeTask = (browser: Browser, baseURL: string | undefined, task: number) =>
  asAdmin(browser, baseURL, (request) => removeExamTask(request, task))

/** Hands in the attempt at `address` in a second tab of the same account. */
async function handInElsewhere(page: Page, address: string) {
  const other = await page.context().newPage()
  await other.goto(address)
  await other.getByRole('button', { name: 'Check answers' }).click()
  const confirm = other.getByRole('button', { name: /^Yes/ })
  await expect(other.getByRole('article').first().or(confirm)).toBeVisible()
  if (await confirm.isVisible()) await confirm.click()
  await expect(other.getByRole('article').first()).toBeVisible()
  await other.close()
}

test('an attempt handed in elsewhere never shows as still open, also not by going forward to it again', async ({ browser, page }, info) => {
  const task = await practiceTask(browser, info.project.use.baseURL)
  try {
    await learner(browser, page, 'attempt', info.project.use.baseURL)
    await page.goto(`/en/exams/dtz-b1/practise/reading/${task}`)
    await page.getByRole('button', { name: 'Practise' }).click()
    await expect(page.getByRole('button', { name: 'Check answers' })).toBeVisible()
    const address = page.url()
    await page.goBack()
    await expect(page.getByRole('button', { name: 'Check answers' })).toHaveCount(0)

    await handInElsewhere(page, address)

    await watchFor(page, 'button', 'Check answers')
    await page.goForward()
    await expect(page.getByRole('article').first()).toBeVisible()
    expect(await sawIt(page)).toBe(false)
  } finally {
    await removeTask(browser, info.project.use.baseURL, task)
  }
})

test('nor where the attempt was begun by an action and nothing was written since: the page a redirect brings is not kept', async ({ browser, page }, info) => {
  const task = await practiceTask(browser, info.project.use.baseURL)
  try {
    await learner(browser, page, 'redirected', info.project.use.baseURL)
    await page.goto(`/en/exams/dtz-b1/practise/reading/${task}`)
    // What the attempt's page sends when it opens never arrives: otherwise that write would empty the client cache.
    await page.route('**/*', (route) => {
      const request = route.request()
      // What the frame sends for every page it shows writes nothing of this attempt, and is let through (#221).
      return request.method() === 'POST' && !request.headers()['next-action'] && !request.url().endsWith('/on-screen') ? undefined : route.fallback()
    })
    await page.getByRole('button', { name: 'Practise' }).click()
    await expect(page.getByRole('button', { name: 'Check answers' })).toBeVisible()
    const address = page.url()
    await page.goBack()
    await expect(page.getByRole('button', { name: 'Check answers' })).toHaveCount(0)
    await handInElsewhere(page, address)

    await watchFor(page, 'button', 'Check answers')
    await page.goForward()
    await expect(page.getByRole('article').first()).toBeVisible()
    expect(await sawIt(page)).toBe(false)
  } finally {
    await removeTask(browser, info.project.use.baseURL, task)
  }
})

test.describe('a running mock exam', () => {
  let app: Awaited<ReturnType<typeof startApp>>
  const made: string[] = []
  const number = 800 + Math.floor(Math.random() * 90)
  const url = () => `http://localhost:${app.port}`

  test.beforeAll(async ({ browser }) => {
    app = await startApp({ MOCK_CLOCK_FACTOR: '0.2', MOCK_SHORT_FORMS: 'true' })
    await asAdmin(browser, url(), async (request) => {
      const tasks: number[] = []
      for (const key of ['beispiel-hoeren-1', 'beispiel-lesen-3', 'beispiel-schreiben', 'beispiel-schreiben']) {
        const [doc] = (await (await request.get(`/api/exam-tasks?depth=0&where[importKey][equals]=${key}`)).json()).docs
        expect(doc, `${key} is seeded`).toBeTruthy()
        const task = JSON.parse(JSON.stringify(doc), (name, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(name) ? undefined : value))
        const copy = await request.post('/api/exam-tasks', { data: { ...task, _status: 'published', pool: `form-${number}` } })
        expect(copy.status(), await copy.text()).toBe(201)
        const id = (await copy.json()).doc.id as number
        made.push(`/api/exam-tasks/${id}`)
        tasks.push(id)
      }
      const form = await request.post('/api/exam-forms', { data: { _status: 'published', number, tasks, title: `Probesatz ${number}` } })
      expect(form.status(), await form.text()).toBe(201)
      made.unshift(`/api/exam-forms/${(await form.json()).doc.id}`)
    })
  })

  test.afterAll(async ({ browser }) => {
    if (app) await asAdmin(browser, url(), async (request) => {
      for (const path of made) await request.delete(path)
    })
    await app?.stop()
  })

  test('shows the section it is in when it is come back to, never the one that has closed', async ({ browser }) => {
    test.slow()
    const context = await browser.newContext({ baseURL: url(), viewport: { height: 956, width: 440 } })
    const page = await context.newPage()
    await learner(browser, page, 'mock', url())
    await page.goto('/en/exams/dtz-b1/mock')
    const card = page.getByRole('region', { name: `Probesatz ${number}` })
    await card.getByRole('button', { name: `Begin practice exam ${number}` }).click()
    await card.getByRole('button', { name: 'Yes, begin' }).click()
    await expect(heading(page, 'Hören')).toBeVisible()
    await page.goBack()
    await expect(heading(page, 'Hören')).toHaveCount(0)
    // Hören closes by its clock.
    await page.waitForTimeout(32_000)
    await watchFor(page, 'h1', 'Hören')
    await page.goForward()
    await expect(heading(page, 'Lesen')).toBeVisible()
    expect(await sawIt(page)).toBe(false)
    await context.close()
  })
})

/** A page fetched ahead stores nothing: what it shows is stored once it is on the learner's screen (#221). */
test.describe('on a phone 360 px wide', () => {
  test.use({ viewport: { height: 780, width: 360 } })

  test('Today fetched ahead from "Leben in Deutschland" begins no plan of the day; seen, it does', async ({ browser, page }, info) => {
    const { baseURL } = info.project.use
    const email = await account(browser, 'native-plan', ['dtz-b1', 'lid'], baseURL)
    const plannedDay = () =>
      asAdmin(browser, baseURL, async (request) => {
        const found = await request.get(`/api/exam-profiles?depth=0&where[learner.email][equals]=${encodeURIComponent(email)}`)
        expect(found.ok()).toBe(true)
        return ((await found.json()) as { docs: { plannedDay?: null | string }[] }).docs[0]?.plannedDay ?? null
      })
    expect((await page.request.post('/api/users/login', { data: { email, password } })).ok()).toBe(true)

    const todayFetched = page.waitForResponse((response) => new URL(response.url()).pathname === '/en/exams/dtz-b1' && response.request().headers()['rsc'] === '1')
    await page.goto('/en/exams/lid')
    await todayFetched
    await settle(page)
    expect(await plannedDay()).toBeNull()

    await tab(page, 'Exams').click()
    await page.getByRole('main').getByRole('link', { name: /^DTZ B1/ }).click()
    await expect(heading(page, 'Today')).toBeVisible()
    await expect.poll(plannedDay).not.toBeNull()

    // A tick set at once stays.
    const box = doneBoxes(page).first()
    const label = (await box.evaluate((input) => (input as HTMLInputElement).labels?.[0]?.textContent ?? '')).trim()
    await box.click()
    await settle(page)
    await page.reload()
    await expect(page.getByRole('list', { name: 'Done today' }).getByRole('checkbox', { name: label })).toBeChecked()
  })
})
