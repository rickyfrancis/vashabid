import { expect, test, type Page } from '@playwright/test'

// Form cards (#93). In the seed fixture sein (rank 2) and anfangen (rank 295)
// have a present change. The learner adds both, reviews them once (which
// introduces them), then gets their form cards: one answered wrong, one right.

const PASSWORD = 'a-long-enough-password'

type Doc = { id: number; [field: string]: unknown }

async function signUpAndOnboard(page: Page) {
  const email = `forms-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Form Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

async function addFromPage(page: Page, slug: string) {
  await page.goto(`/en/words/${slug}`)
  await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')
}

async function switchFormCards(page: Page, on: boolean) {
  await page.goto('/en/settings')
  const option = page.getByRole('checkbox', { name: /Form cards/ })
  await option.setChecked(on)
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
}

const own = async (page: Page, query: string): Promise<Doc[]> =>
  (await (await page.request.get(`/api/${query}&depth=0&limit=100&sort=id`)).json()).docs

test('form cards: switched on, one answered wrong and one right; off and on again refunds nothing', async ({ page }) => {
  await signUpAndOnboard(page)
  await page.goto('/en/settings')
  // Only the learner's own words, four slots a day: two words, then two form cards.
  await page.getByRole('checkbox', { name: /^Batch path/ }).uncheck()
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('4')
  const limit = page.getByRole('spinbutton', { name: 'New form cards a day' })
  await expect(limit).toBeDisabled()
  await page.getByRole('checkbox', { name: /Form cards/ }).check()
  await expect(limit).toBeEnabled()
  await expect(limit).toHaveValue('5')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  for (const slug of ['sein', 'anfangen']) await addFromPage(page, slug)

  // The first session introduces both verbs; their form cards wait for the next.
  const card = page.getByTestId('review-card')
  const done = page.getByRole('heading', { name: 'Session complete' })
  await page.goto('/en/review')
  await expect(page.getByTestId('review-preview')).toHaveText('No cards due · 2 new words today · no new form cards today')
  await page.getByRole('button', { name: 'Start review' }).click()
  for (let shown = 0; shown < 4; shown++) {
    await expect(card.getByText(`Card ${shown + 1} of 4`)).toBeVisible()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Good' }).click()
  }
  await expect(done).toBeVisible()

  await page.goto('/en/review')
  await expect(page.getByTestId('review-preview')).toHaveText('No cards due · no new words today · 2 new form cards today')
  await page.getByRole('button', { name: 'Start review' }).click()

  // sein, one form wrong: the right one is shown, and there is nothing to rate.
  await expect(card.getByText('Card 1 of 2')).toBeVisible()
  await expect(card.getByText('sein', { exact: true })).toBeVisible()
  const du = page.getByRole('textbox', { name: 'du', exact: true })
  const er = page.getByRole('textbox', { name: 'er/sie/es' })
  await expect(du).toBeFocused()
  await page.keyboard.type('bist')
  await er.fill('isst')
  await er.press('Enter')
  const answer = page.getByTestId('review-answer')
  await expect(answer.getByRole('definition').nth(0)).toContainText('Right')
  await expect(answer.getByRole('definition').nth(1)).toContainText('Not right')
  await expect(answer.getByRole('definition').nth(1).getByText('ist', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Good' })).toHaveCount(0)
  await page.keyboard.press('Space')

  // anfangen, both right, the ä from its button; rated with the keyboard.
  await expect(card.getByText('Card 2 of 2')).toBeVisible()
  await expect(du).toBeFocused()
  await page.keyboard.type('fngst an')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await page.getByRole('toolbar', { name: 'German letters for du' }).getByRole('button', { name: 'ä' }).click()
  await expect(du).toHaveValue('fängst an')
  await expect(du).toBeFocused()
  await er.fill('fängt an')
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(answer.getByText('Both right')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Again' })).toHaveCount(0)
  await page.keyboard.press('3')
  await expect(done).toBeVisible()
  await expect(page.getByTestId('review-summary-ratings')).toHaveText('Again 1 · Hard 0 · Good 1 · Easy 0')

  // Both answers are in the review log, and count for the day and the streak.
  const formCards = await own(page, 'review-cards?where[cardType][equals]=present-forms')
  expect(formCards).toHaveLength(2)
  const log = await own(page, `review-logs?where[card][in]=${formCards.map(({ id }) => id).join(',')}`)
  expect(log.map(({ rating }) => rating)).toEqual(['again', 'good'])
  await page.goto('/en/progress')
  const reviews = page.getByRole('region', { name: 'Reviews' })
  await expect(reviews.getByTestId('progress-streak')).toHaveText('1-day streak')
  await expect(reviews.getByTestId('progress-reviews-total')).toHaveText('6 reviews in the last 30 days')

  // Off: no form cards, their schedules kept. On again the same day: no slot back, no card twice.
  await switchFormCards(page, false)
  await page.goto('/en/review')
  await expect(page.getByRole('heading', { name: 'Review', exact: true })).toBeVisible()
  await expect(page.getByText(/form card/)).toHaveCount(0)
  expect(await own(page, 'review-cards?where[cardType][equals]=present-forms')).toEqual(formCards)

  await switchFormCards(page, true)
  await addFromPage(page, 'haben')
  await page.goto('/en/review')
  await expect(page.getByTestId('review-page')).not.toContainText('1 new word today')
  expect(await own(page, 'review-cards?where[cardType][equals]=present-forms')).toEqual(formCards)
})
