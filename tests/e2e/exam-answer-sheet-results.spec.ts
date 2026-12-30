import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

/**
 * What finished answer sheets say (#259): why answers were wrong, the Results page, readiness, leaving a sheet out, and
 * the open sheet on Today, on a narrow phone. Everything typed here is invented.
 */
const password = 'a-long-enough-password'
const admin = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const phone = { height: 740, width: 360 }

test.use({ hasTouch: true, viewport: phone })

async function account(browser: Browser, page: Page): Promise<number> {
  const email = `sheet-results-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  expect((await context.request.post('/api/users/login', { data: admin })).ok()).toBe(true)
  const created = await context.request.post('/api/users', {
    data: { accountStatus: 'active', displayName: 'Sheet learner', email, exams: ['dtz-b1'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
  })
  expect(created.status()).toBe(201)
  await context.close()
  const signedIn = await page.request.post('/api/users/login', { data: { email, password } })
  expect(signedIn.ok()).toBe(true)
  return ((await signedIn.json()) as { user: { id: number } }).user.id
}

const main = (page: Page) => page.getByRole('main')
const paper = (page: Page) => page.getByRole('region', { name: 'Antwortbogen' })
const box = (page: Page, number: number, letter: string) => paper(page).locator(`[data-box="${number}-${letter}"]`)
const saved = (page: Page) => expect(main(page).getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 })

async function looksRight(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
}

/** Taps a button that saves, and waits until the server has answered: the page shows the tap before that. */
async function tapAndKeep(page: Page, button: Locator) {
  const answered = page.waitForResponse((response) => response.request().method() === 'POST' && response.url() === page.url())
  await button.tap()
  await answered
}

/** Begins a sheet of Hören Teil 1, four questions, for a book. */
async function begin(page: Page, testName: string) {
  await page.goto('/en/exams/dtz-b1/practise/sheets')
  await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
  await main(page).getByLabel('Name of the test').fill(testName)
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await expect(paper(page)).toBeVisible()
  return page.url()
}

/** Answers all four with "a", question 3 unsure, and marks `right` as the right boxes where "a" was not. */
async function finish(page: Page, right: Record<number, 'b' | 'c'>) {
  for (const number of [1, 2, 3, 4]) await box(page, number, 'a').tap()
  await paper(page).getByRole('button', { name: 'Frage 3 unsicher' }).tap()
  await saved(page)
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(main(page).getByRole('heading', { name: 'Now compare with the solutions' })).toBeVisible()
  // The first tap says that the answer was wrong, the second which box was right.
  for (const [number, letter] of Object.entries(right)) {
    await box(page, Number(number), 'a').tap()
    await box(page, Number(number), letter).tap()
  }
  await saved(page)
  await main(page).getByRole('button', { name: 'Show my score' }).click()
  await expect(main(page).getByRole('heading', { name: 'Your score' })).toBeVisible()
}

const why = (page: Page, number: number) => main(page).getByRole('group', { name: `Why was question ${number} wrong?` })
const results = '/en/exams/dtz-b1/results'
const sheetList = (page: Page) => main(page).getByRole('list', { name: 'Answer sheets' })

test('a wrong answer gets its reason, the sheets count on Results, and a bad test can be left out', async ({ browser, page }) => {
  test.setTimeout(180_000)
  await account(browser, page)
  const name = `Modelltest ${Date.now()}`
  const first = await begin(page, `${name} A`)
  await finish(page, { 1: 'c', 2: 'b' })

  await expect(main(page).getByText('Unsure, but right: 3.')).toBeVisible()
  await expect(main(page).getByText('Sure, but wrong: 1, 2.')).toBeVisible()
  const trap = why(page, 1).getByRole('button', { name: 'Fell for a trap' })
  await tapAndKeep(page, trap)
  await tapAndKeep(page, why(page, 2).getByRole('button', { name: 'Too fast' }))
  await expect(trap).toHaveAttribute('aria-pressed', 'true')
  const counts = main(page).getByRole('table', { name: 'How often each reason came up' })
  await expect(counts.getByRole('row', { name: 'Fell for a trap 1 1' })).toBeVisible()
  await looksRight(page)
  await page.reload()
  await expect(trap).toHaveAttribute('aria-pressed', 'true')

  // Four answers of a Teil are not yet enough to call it the weakest.
  await page.goto(results)
  await expect(sheetList(page).getByRole('link')).toHaveCount(1)
  await expect(sheetList(page).getByRole('link')).toContainText('2 of 4 right')
  await expect(sheetList(page).getByRole('link')).toContainText('First try')
  await expect(main(page).getByText('Not enough answers yet to name your weakest part: it takes 8 questions of a part.')).toBeVisible()
  await looksRight(page)

  const second = await begin(page, `${name} B`)
  await finish(page, { 1: 'b', 2: 'b', 3: 'b', 4: 'b' })
  await page.goto(results)
  const weakest = main(page).getByRole('region', { name: 'Weakest of late: Hören Teil 1' })
  await expect(weakest.getByText('2 of 8 right (25 %), based on 8 questions.')).toBeVisible()
  const teil = main(page).getByRole('region', { exact: true, name: 'Hören Teil 1' })
  await expect(teil.getByRole('img', { name: 'Hören Teil 1: 2 first tries, the latest 0 % right. The B1 line is at 73 %.' })).toBeVisible()
  await teil.getByText('All results').click()
  await expect(teil.getByRole('row')).toHaveCount(3)
  // Readiness has its eight answers from the two sheets.
  const readiness = main(page).getByRole('region', { name: 'Readiness: Listening' })
  await readiness.getByText('All results').click()
  await expect(readiness.getByRole('cell', { name: 'Answer sheet' })).toHaveCount(2)
  await looksRight(page)

  await weakest.getByRole('link', { name: 'Practise Hören Teil 1' }).click()
  await expect(page).toHaveURL(/\/practise\/listening\/\d+$/)

  // The second test was bad: it counts nowhere until it is taken back.
  await page.goto(second)
  await tapAndKeep(page, main(page).getByRole('button', { name: 'Leave this sheet out' }))
  await expect(main(page).getByText('Left out: this sheet counts nowhere.')).toBeVisible()
  await looksRight(page)
  await page.goto(results)
  await expect(sheetList(page).getByRole('link', { name: new RegExp(`${name} B`) })).toContainText('Left out, counts nowhere')
  await expect(weakest).toHaveCount(0)
  // Readiness has one sheet's answers less. (Eight are too few for a level either way.)
  await readiness.getByText('All results').click()
  await expect(readiness.getByRole('cell', { name: 'Answer sheet' })).toHaveCount(1)
  await sheetList(page).getByRole('link', { name: new RegExp(`${name} B`) }).click()
  await expect(page).toHaveURL(second)
  await tapAndKeep(page, main(page).getByRole('button', { name: 'Count it again' }))
  await expect(main(page).getByRole('button', { name: 'Leave this sheet out' })).toBeVisible()
  await page.goto(results)
  await expect(weakest).toBeVisible()

  // An open sheet is offered on Today.
  await begin(page, `${name} C`)
  await page.goto('/en/exams/dtz-b1')
  const unfinished = main(page).getByRole('region', { name: 'Unfinished answer sheet' })
  await expect(unfinished).toContainText(`${name} C`)
  await looksRight(page)
  await unfinished.getByRole('link', { name: `Go on: ${name} C` }).click()
  await expect(paper(page)).toBeVisible()
  expect(first).not.toBe(second)
})

test('a save whose answer is lost is not called refused, and without a connection the page stays', async ({ browser, context, page }) => {
  test.setTimeout(120_000)
  await account(browser, page)
  await begin(page, `Modelltest ${Date.now()}`)
  await finish(page, { 1: 'b' })
  const sheet = page.url()
  const unsure = main(page).getByRole('alert')
  const leftOut = main(page).getByText('Left out: this sheet counts nowhere.')
  await tapAndKeep(page, why(page, 1).getByRole('button', { name: 'Guessed' }))

  // The server takes it; its answer never arrives.
  await page.route(sheet, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await main(page).getByRole('button', { name: 'Leave this sheet out' }).tap()
  await expect(unsure).toHaveText('We could not tell if that was saved.')
  await expect(leftOut).toBeVisible()
  await expect(main(page).getByText('Sheets left out are not in this column.')).toBeVisible()
  await looksRight(page)
  await page.unroute(sheet)

  await context.setOffline(true)
  await main(page).getByRole('button', { name: 'Count it again' }).tap()
  await expect(unsure).toHaveText('We could not tell if that was saved.')
  await expect(main(page).getByRole('heading', { name: 'Your score' })).toBeVisible()
  // With one again the page is loaded anew. The server never had the tap: still left out.
  const anew = page.waitForResponse((response) => response.request().method() === 'GET' && response.url().startsWith(sheet) && response.request().headers().rsc === '1')
  await context.setOffline(false)
  await anew
  await expect(leftOut).toBeVisible()
})

/** The new design for everyone, or for admins alone again (the four themes and the app frame belong to it). */
async function switchNewDesign(browser: Browser, on: boolean) {
  const context = await browser.newContext()
  expect((await context.request.post('/api/users/login', { data: admin })).ok()).toBe(true)
  expect((await context.request.post('/api/globals/design-preview', { data: { exam: on, frame: on, players: on } })).ok()).toBe(true)
  await context.close()
}

test.describe('in the new design', () => {
  test.beforeAll(({ browser }) => switchNewDesign(browser, true))
  test.afterAll(({ browser }) => switchNewDesign(browser, false))

  test('a long name without a space sticks out of no page that names the test', async ({ browser, page }) => {
    test.setTimeout(120_000)
    await account(browser, page)
    // As long as a name may be.
    const name = 'Modelltest'.repeat(12)
    const beyond = (region: Locator) => region.evaluate((element) => element.scrollWidth - element.clientWidth)
    await begin(page, name)
    await looksRight(page)
    await finish(page, {})
    await looksRight(page)
    await page.goto(results)
    const teil = main(page).getByRole('region', { exact: true, name: 'Hören Teil 1' })
    await teil.getByText('All results').click()
    await expect(teil.getByRole('cell', { name })).toBeVisible()
    expect(await beyond(teil)).toBe(0)
    await looksRight(page)

    const open = `${name.slice(1)}B`
    await begin(page, open)
    // The start page lists the open sheet and the finished test; Practise offers to go on.
    for (const address of ['/en/exams/dtz-b1/practise/sheets', '/en/exams/dtz-b1/practise']) {
      await page.goto(address)
      await expect(main(page).getByText(open)).toBeVisible()
      await looksRight(page)
    }
    // Doing it again, the form names the test in its heading.
    await page.goto('/en/exams/dtz-b1/practise/sheets')
    await main(page).getByRole('button', { name: `Do it again: ${name}` }).tap()
    await looksRight(page)
    await page.goto('/en/exams/dtz-b1')
    const unfinished = main(page).getByRole('region', { name: 'Unfinished' })
    await expect(unfinished).toBeVisible()
    expect(await beyond(unfinished)).toBe(0)
    await looksRight(page)
  })

  test('score, Results and Today in four themes, light and dark: no axe violation, nothing sticks out', async ({ browser, page }) => {
    test.setTimeout(300_000)
    const user = await account(browser, page)
    const name = `Modelltest ${Date.now()}`
    await begin(page, `${name} A`)
    await finish(page, { 1: 'c', 2: 'b' })
    const sheet = await begin(page, `${name} B`)
    await finish(page, { 1: 'b', 2: 'b', 3: 'b', 4: 'b' })
    await why(page, 1).getByRole('button', { name: 'Guessed' }).tap()
    await begin(page, `${name} C`)

    for (const theme of ['coded', 'quiet', 'quiet-blue', 'native']) {
      for (const colorMode of ['light', 'dark']) {
        expect((await page.request.patch(`/api/users/${user}`, { data: { colorMode, theme } })).ok()).toBe(true)
        await page.goto(sheet)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await expect(why(page, 1).getByRole('button', { name: 'Guessed' })).toHaveAttribute('aria-pressed', 'true')
        await looksRight(page)
        await page.goto(results)
        await expect(main(page).getByRole('region', { name: 'Weakest of late: Hören Teil 1' })).toBeVisible()
        for (const summary of await main(page).getByRole('region', { exact: true, name: 'Hören Teil 1' }).getByText('All results').all()) await summary.click()
        await looksRight(page)
        await page.goto('/en/exams/dtz-b1')
        await expect(main(page).getByRole('region', { name: 'Unfinished' }).getByRole('link', { name: 'Go on' })).toBeVisible()
        await looksRight(page)
      }
    }
  })
})
