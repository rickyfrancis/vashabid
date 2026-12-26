import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// "sein" (a strong verb) has two review cards: its meaning and its principal parts.

const PASSWORD = 'a-long-enough-password'
const DATE = /Next review: [A-Z][a-z]{2} \d{1,2}, \d{4}/

async function signUpAndOnboard(page: Page) {
  const email = `review-status-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Status Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

/** The review status on the word page. */
const statusOn = (page: Page) => page.getByRole('main').getByRole('group', { name: 'Review status' })

test('a visitor sees no review status', async ({ page }) => {
  await page.goto('/en/words/sein')

  await expect(page.getByTestId('vocabulary-signup-prompt')).toBeVisible()
  await expect(statusOn(page)).toHaveCount(0)
})

test('a learner sees a word waiting to be learnt, then its stage and next review, then nothing once known', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  await signUpAndOnboard(page)
  // One new word a day: the word added by hand is the one the review takes in.
  await page.goto('/en/settings')
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('1')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto('/en/words/sein')
  await expect(page.getByTestId('vocabulary-controls')).toBeVisible()
  await expect(statusOn(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
  // Without a reload.
  await expect(statusOn(page)).toHaveText('Waiting to be learnt')

  // To the review and back within the site, so the word page seen a moment ago is held by the browser.
  await page.getByRole('link', { name: 'Review', exact: true }).first().click()
  await expect(page).toHaveURL(/\/en\/review$/)
  await page.getByRole('button', { name: 'Start review' }).click()
  // Left early: the session has made the word's cards, but none is answered.
  await expect(page.getByTestId('review-card').getByText('Card 1 of 2')).toBeVisible()
  await page.goBack()
  await expect(statusOn(page)).toHaveText('Waiting to be learnt')

  await page.getByRole('link', { name: 'Review', exact: true }).first().click()
  await page.getByRole('button', { name: 'Start review' }).click()
  for (const card of [1, 2]) {
    await expect(page.getByTestId('review-card').getByText(`Card ${card} of 2`)).toBeVisible()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Easy' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/en\/words\/sein$/)
  await expect(statusOn(page)).toContainText('Stage: learning')
  await expect(statusOn(page)).toContainText(DATE)

  // A date worked out on the server reads the same after hydration.
  await page.reload()
  await expect(statusOn(page)).toContainText(DATE)
  await page.goto('/bn/words/sein')
  await expect(page.getByRole('main').getByRole('group', { name: 'রিভিউয়ের অবস্থা' })).toContainText(/পরের রিভিউ: [০-৯]/)
  expect(errors).toEqual([])

  // A due date that has passed.
  const cards = (await (await page.request.get('/api/review-cards?depth=0')).json()).docs as { id: number }[]
  expect(
    (await page.request.patch(`/api/review-cards/${cards[0].id}`, { data: { due: '2026-01-01T00:00:00.000Z' } })).ok(),
  ).toBe(true)
  await page.goto('/en/words/sein')
  await expect(statusOn(page)).toContainText('Next review: due now')

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ height: 800, width: 360 })
    await page.reload()
    await expect(statusOn(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const { violations } = await new AxeBuilder({ page }).include('[role="group"][aria-label="Review status"]').analyze()
    expect(violations).toEqual([])
  }

  await page.getByRole('button', { name: 'I know this word' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('You know this word')
  await expect(statusOn(page)).toHaveCount(0)
})
