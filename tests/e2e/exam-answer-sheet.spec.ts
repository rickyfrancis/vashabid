import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/** The answer sheet for a test from outside the site (#256), on a narrow phone. Everything typed here is invented. */
const password = 'a-long-enough-password'
const phone = { height: 740, width: 360 }

test.use({ hasTouch: true, viewport: phone })

async function asAdmin<T>(browser: Browser, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext()
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

async function account(browser: Browser): Promise<string> {
  const email = `sheet-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, async (request) => {
    const created = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Sheet learner', email, exams: ['dtz-b1'], features: [], startPage: 'dtz-b1', password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  })
  return email
}

async function signIn(page: Page, email: string) {
  const response = await page.request.post('/api/users/login', { data: { email, password } })
  expect(response.ok()).toBe(true)
}

/** A second device of the same learner, or another learner's. */
async function device(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ hasTouch: true, viewport: phone })
  const page = await context.newPage()
  await signIn(page, email)
  return page
}

const main = (page: Page) => page.getByRole('main')
const paper = (page: Page) => page.getByRole('region', { name: 'Antwortbogen' })
const box = (page: Page, number: number, letter: string) => paper(page).locator(`[data-box="${number}-${letter}"]`)
const crossed = (page: Page, number: number, letter: string) => expect(box(page, number, letter)).toHaveAttribute('aria-checked', 'true')
const empty = (page: Page, number: number, letter: string) => expect(box(page, number, letter)).toHaveAccessibleName(letter)
const filled = (page: Page, number: number, letter: string) => expect(box(page, number, letter)).toHaveAccessibleName(`${letter}, ausgefüllt`)
/** Hören and Lesen are each a page of the sheet. */
const turnTo = (page: Page, area: '1 Hören' | '2 Lesen') => main(page).getByRole('button', { name: area }).click()
/** The server has everything that was done on this page. The line says so once nothing can be taken back any more. */
const saved = (page: Page) => expect(main(page).getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 })

async function looksRight(page: Page) {
  // The address changes while the loading skeleton, which has no heading yet, may still be shown.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
}

/** Fills the start page for a book, with Hören 1 and Lesen 4: seven questions. */
async function begin(page: Page, testName: string): Promise<string> {
  await page.goto('/en/exams/dtz-b1/practise/sheets')
  await main(page).getByLabel('Link or name of the book').fill('Musterbuch')
  await main(page).getByLabel('Name of the test').fill(testName)
  await main(page).getByRole('group', { name: 'Hören' }).getByRole('checkbox', { name: /^Teil 1/ }).check()
  await main(page).getByRole('group', { name: 'Lesen' }).getByRole('checkbox', { name: /^Teil 4/ }).check()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await expect(paper(page)).toBeVisible()
  return page.url()
}

async function handIn(page: Page) {
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
}

const score = (page: Page, of: string) => expect(main(page).getByText(of, { exact: true })).toBeVisible()

test('a test from outside is done on the sheet, checked, scored and done again', async ({ browser, page }) => {
  test.setTimeout(120_000)
  const email = await account(browser)
  await signIn(page, email)

  await page.goto('/en/exams/dtz-b1/practise')
  await main(page).getByRole('link', { name: /Open the answer sheet/ }).click()
  await expect(page).toHaveURL(/\/practise\/sheets$/)
  await looksRight(page)
  const testName = `Modelltest ${Date.now()}`
  const sheet = await begin(page, testName)
  await looksRight(page)

  // The pen: another box fills the one that was crossed, and that one can't be used again.
  await box(page, 1, 'a').tap()
  await box(page, 1, 'b').tap()
  await crossed(page, 1, 'b')
  await filled(page, 1, 'a')
  await box(page, 1, 'a').tap({ force: true })
  await filled(page, 1, 'a')
  await main(page).getByRole('button', { name: 'Undo' }).tap()
  await crossed(page, 1, 'a')
  await empty(page, 1, 'b')
  await box(page, 1, 'b').tap()

  // By keyboard: the arrows move, the space bar marks.
  await box(page, 2, 'a').focus()
  await page.keyboard.press('ArrowRight')
  await expect(box(page, 2, 'b')).toBeFocused()
  await page.keyboard.press('Space')
  await crossed(page, 2, 'b')

  const unsure = paper(page).getByRole('button', { name: 'Frage 3 unsicher' })
  await box(page, 3, 'c').tap()
  await unsure.tap()
  await expect(unsure).toHaveAttribute('aria-pressed', 'true')
  await turnTo(page, '2 Lesen')
  await box(page, 37, 'richtig').click()
  await turnTo(page, '1 Hören')

  await paper(page).getByRole('button', { name: 'Unterschreiben' }).click()
  await expect(paper(page).getByRole('button', { name: 'Ganzen Kopf zeigen' })).toBeFocused()
  await saved(page)

  await page.reload()
  await crossed(page, 1, 'b')
  await filled(page, 1, 'a')
  await turnTo(page, '2 Lesen')
  await crossed(page, 37, 'richtig')
  await turnTo(page, '1 Hören')
  await expect(unsure).toHaveAttribute('aria-pressed', 'true')
  await expect(paper(page).getByRole('button', { name: 'Ganzen Kopf zeigen' })).toBeVisible()

  // A request that fails is sent again until it has worked.
  await page.route('**/answers', (route) => route.abort())
  await box(page, 4, 'a').tap()
  await expect(main(page).getByText('Not saved yet. Keep this page open.')).toBeVisible()
  await page.unroute('**/answers')
  await saved(page)

  // Another device goes on where this one is, and of two answers the one given last counts.
  const other = await device(browser, email)
  await other.goto(sheet)
  await crossed(other, 4, 'a')
  await box(other, 4, 'b').tap()
  await saved(other)
  await box(page, 4, 'c').tap()
  await saved(page)
  await other.reload()
  await crossed(other, 4, 'c')
  await other.context().close()

  // Before the hand-in the learner is told what it means.
  await main(page).getByRole('button', { name: 'Hand in and check' }).click()
  await expect(main(page).getByText('2 questions have no answer.')).toBeVisible()
  await main(page).getByRole('button', { name: 'Yes, hand in' }).click()
  await expect(main(page).getByRole('heading', { name: 'Now compare with the solutions' })).toBeVisible()
  await looksRight(page)

  // Question 1 was wrong and c was right; the empty ones get their right box too.
  await box(page, 1, 'b').tap()
  await box(page, 1, 'c').tap()
  await turnTo(page, '2 Lesen')
  await box(page, 38, 'falsch').click()
  await box(page, 39, 'richtig').click()
  await saved(page)
  await main(page).getByRole('button', { name: 'Show my score' }).click()
  await score(page, '4 / 7')
  await looksRight(page)

  // The repeat knows every answer and scores itself.
  await main(page).getByRole('link', { name: 'Do it again' }).click()
  await expect(main(page).getByRole('heading', { name: `Do “${testName}” again` })).toBeVisible()
  await main(page).getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/\/practise\/sheets\/\d+$/)
  await expect(main(page).getByText('Part of this test’s key is known already and scores itself.')).toBeVisible()
  await box(page, 1, 'c').tap()
  await box(page, 2, 'b').tap()
  await box(page, 3, 'c').tap()
  await box(page, 4, 'c').tap()
  await turnTo(page, '2 Lesen')
  await box(page, 37, 'richtig').click()
  await box(page, 38, 'falsch').click()
  await handIn(page)
  await score(page, '6 / 7')
  await expect(main(page).getByText('Attempt 2 of this test')).toBeVisible()

  // Correcting one sheet corrects the key, and so the other sheet of the test.
  await main(page).getByRole('button', { name: 'Correct the check' }).click()
  await box(page, 2, 'b').tap()
  await box(page, 2, 'a').tap()
  await main(page).getByRole('button', { name: 'Save corrections' }).click()
  await score(page, '5 / 7')
  await page.goto(sheet)
  await score(page, '3 / 7')
})

test('a sheet is its learner’s alone, and an open one can be thrown away', async ({ browser, page }) => {
  await signIn(page, await account(browser))
  const testName = `Modelltest ${Date.now()}`
  const sheet = await begin(page, testName)

  const stranger = await device(browser, await account(browser))
  expect((await stranger.goto(sheet))?.status()).toBe(404)
  for (const route of ['answers', 'check']) {
    const refused = await stranger.request.post(`${sheet}/${route}`, { data: { answers: {}, end: false } })
    expect(refused.status()).toBe(404)
  }
  await stranger.context().close()

  await page.goto('/en/exams/dtz-b1/practise/sheets')
  await main(page).getByRole('button', { name: `Throw away: ${testName}` }).click()
  await main(page).getByRole('button', { name: 'Yes, throw it away' }).click()
  await expect(main(page).getByText(testName)).toHaveCount(0)
  expect((await page.goto(sheet))?.status()).toBe(404)
})
