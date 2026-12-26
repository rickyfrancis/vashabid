import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'

import { grants } from './support/grants'

/** The exam word list badge of a word page (#229), on the seed's invented exam word list. On a narrow phone. */
test.use({ viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'
const BADGE = { name: 'On the DTZ B1 word list' }
/** What only the badge would put into a page or its data. */
const TRACE = /exams\/dtz-b1\/words|lang="de">DTZ B1<|"examLists\\?":\[/

async function signIn(browser: Browser, page: Page, features: string[]) {
  const email = `word-exam-list-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  try {
    const admin = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(admin.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await context.close()
  }
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 })
}

/** The page as HTML and as the data a step within the app fetches. */
async function bodies(page: Page, path: string) {
  const html = await page.request.get(path)
  const data = await page.request.get(path, { headers: { rsc: '1' } })
  expect([html.status(), data.status()]).toEqual([200, 200])
  return [await html.text(), await data.text()]
}

test('an account with the exam sees the badge on a listed word, leading to its topic, and none on another word', async ({ browser, page }) => {
  await signIn(browser, page, ['dtz-b1'])
  await page.goto('/en/words/der-mann')

  const badge = page.getByRole('link', BADGE)
  await expect(badge).toBeVisible()
  await expect(badge).toHaveAttribute('href', '/en/exams/dtz-b1/words/person')
  expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="word-exam-lists"]').analyze()
    expect(violations.map(({ id }) => `${colorScheme}: ${id}`)).toEqual([])
  }
  // What the checks for others look for is there to be found.
  for (const body of await bodies(page, '/en/words/der-mann')) expect(body).toMatch(TRACE)

  await badge.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Angaben zur Person' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'der Mann' })).toBeVisible()

  await page.goto('/bn/words/der-mann')
  await expect(page.getByRole('link', { name: 'DTZ B1 শব্দতালিকায় আছে' })).toBeVisible()

  await page.goto('/en/words/das-okay')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('dasOkay')
  await expect(page.getByRole('link', BADGE)).toHaveCount(0)
})

test('an account without the exam gets no trace of the list', async ({ browser, page }) => {
  await signIn(browser, page, [])
  await page.goto('/en/words/der-mann')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('derMann')
  await expect(page.getByRole('link', BADGE)).toHaveCount(0)
  for (const body of await bodies(page, '/en/words/der-mann')) expect(body).not.toMatch(TRACE)
})

test('a visitor gets no trace of the list', async ({ page }) => {
  await page.goto('/en/words/der-mann')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('derMann')
  await expect(page.getByRole('link', BADGE)).toHaveCount(0)
  for (const body of await bodies(page, '/en/words/der-mann')) expect(body).not.toMatch(TRACE)
})
