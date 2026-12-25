import { expect, test, type Browser, type Page } from '@playwright/test'
import { grants } from './support/grants'

/** Readiness per area and the exam day page (#161), on a narrow phone. */
test.use({ viewport: { height: 740, width: 360 } })

const password = 'a-long-enough-password'

async function account(browser: Browser, name: string, features: string[]): Promise<string> {
  const email = `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const context = await browser.newContext()
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    const created = await context.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Exam learner', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await context.close()
  }
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/en/login')
  await page.locator('input[name=email]').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).not.toHaveURL(/\/login/)
}

/** Nothing sticks out to the side of a narrow phone. */
async function fitsTheScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

/** Enters a practice exam on paper with points for Writing alone; the form folds away once there is one. */
async function enterPaper(page: Page, writing: string, name = '') {
  const adding = page.locator('details').filter({ has: page.getByText('Enter the points of a practice exam', { exact: true }) })
  if ((await adding.getAttribute('open')) === null) await adding.getByText('Enter the points of a practice exam', { exact: true }).click()
  const form = adding.locator('form')
  await form.getByLabel(/^Writing/).fill(writing)
  await form.getByLabel(/^Name/).fill(name)
  const papers = await page.getByRole('article').count()
  await form.getByRole('button', { name: 'Save points' }).click()
  await expect(page.getByRole('article')).toHaveCount(papers + 1)
}

test('readiness per area on Results: nothing guessed, first attempts only, the gap to B1', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'readiness', ['dtz-b1', 'lid']))
  await page.goto('/en/exams/dtz-b1/results')
  const readiness = page.getByRole('region', { name: 'How ready you are' })
  await expect(readiness).toBeVisible()
  for (const area of ['Listening', 'Reading', 'Writing', 'Speaking']) {
    await expect(readiness.getByRole('region', { name: `Readiness: ${area}` }).getByText('Not enough data yet.')).toBeVisible()
  }
  await expect(page.getByRole('region', { name: 'Mistakes that come back' }).getByText('Nothing has come back yet.')).toBeVisible()

  const writing = readiness.getByRole('region', { name: 'Readiness: Writing' })
  await enterPaper(page, '12')
  await expect(writing.getByText('Readiness needs at least 2 results: graded letters, mock exams or practice exams on paper.')).toBeVisible()
  await enterPaper(page, '14')
  await expect(writing.getByText('Latest level: A2')).toBeVisible()
  await expect(writing.getByText('13 of 20')).toBeVisible()
  await expect(writing.getByText('2 points to B1')).toBeVisible()

  // The same practice exam again is a repeat: shown, but readiness stays.
  await enterPaper(page, '20', 'Übungssatz 1')
  await expect(writing.getByText('17 of 20')).toBeVisible()
  await enterPaper(page, '0', 'Übungssatz 1')
  await expect(writing.getByText('17 of 20')).toBeVisible()
  await expect(writing.getByText('B1 reached.')).toBeVisible()
  await writing.getByText('All results').click()
  await expect(writing.getByText('(Repeat, not counted)')).toBeVisible()
  await fitsTheScreen(page)
  await page.screenshot({ fullPage: true, path: 'test-results/exam-readiness.png' })
})

test('the exam day page: what to bring, the times, the rules; printable', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'exam-day', ['dtz-b1', 'lid']))
  await page.goto('/en/exams/dtz-b1')
  await page.getByRole('link', { name: 'Exam day: what to bring and what happens' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Exam day' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'What to bring' }).getByText(/photo ID/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'The order of the day' }).getByText('about 25 minutes')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Rules in the room' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'What is allowed' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Your phrases to read before' }).getByText(/no phrase cards yet/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Print this page' })).toBeVisible()
  await fitsTheScreen(page)

  // On paper the page stands alone: no header, navigation or button.
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('navigation', { name: 'Exam practice' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Print this page' })).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Exam day' })).toBeVisible()
  await page.emulateMedia({ media: 'screen' })
  await page.screenshot({ fullPage: true, path: 'test-results/exam-day.png' })
})

test('without the exam feature there is neither readiness nor an exam day page', async ({ browser, page }) => {
  await signIn(page, await account(browser, 'no-exam', []))
  for (const path of ['/results', '/day']) {
    // The status is sent before the page is known, as everywhere on the site with a loading state.
    await page.goto(`/en/exams/dtz-b1${path}`)
    await expect(page.getByRole('heading', { name: 'Page not found' }), path).toBeVisible()
    await expect(page.getByText('How ready you are'), path).toHaveCount(0)
  }
})
