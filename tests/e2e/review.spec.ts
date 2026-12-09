import { expect, test, type Page } from '@playwright/test'

// The seed fixture holds batch 1 of Wörter: rank 1 is "der / die / das" (an
// article: a meaning card), rank 2 "sein" (a strong verb: meaning and
// principal parts), rank 3 "ich".

const PASSWORD = 'a-long-enough-password'

async function signUpAndOnboard(page: Page, label: string) {
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Review Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  // The batch path is among the recommended options onboarding starts with.
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

async function setDailyLimit(page: Page, limit: number) {
  await page.goto('/en/settings')
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill(String(limit))
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
}

test('a visitor is asked to sign up; there is no review without an account', async ({ page }) => {
  await page.goto('/en/review')

  await expect(page.getByRole('heading', { name: 'Review needs an account' })).toBeVisible()
  await expect(page.getByTestId('review-signup-prompt').getByRole('link', { name: 'Sign up' })).toHaveAttribute(
    'href',
    '/en/signup',
  )
  await expect(page.getByRole('button', { name: 'Start review' })).toHaveCount(0)
  await expect(page.getByTestId('review-link')).toHaveCount(0)
})

test("a learner's first review session: today's new words, their cards, FSRS answers and the review log", async ({
  page,
}) => {
  await signUpAndOnboard(page, 'review')
  await setDailyLimit(page, 2)

  await page.getByTestId('review-link').click()
  await expect(page).toHaveURL(/\/en\/review$/)
  await expect(page.getByTestId('review-preview')).toHaveText('No cards due · 2 new words today')
  await page.getByRole('button', { name: 'Start review' }).click()

  // 1. The article's meaning card.
  const card = page.getByTestId('review-card')
  await expect(card.getByText('Card 1 of 3')).toBeVisible()
  await expect(card.getByText('What does it mean?')).toBeVisible()
  await expect(card.locator('[lang="de"]').first()).toHaveText('der / die / das')
  await expect(page.getByRole('button', { name: 'Good' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByTestId('review-answer').getByText('Meaning')).toBeVisible()
  await page.getByRole('button', { name: 'Good' }).click()

  // 2. sein's meaning card, from the keyboard.
  await expect(card.getByText('Card 2 of 3')).toBeVisible()
  await expect(card.locator('[lang="de"]').first()).toHaveText('sein')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('review-answer')).toBeVisible()
  await page.keyboard.press('3')

  // 3. sein's principal parts.
  await expect(card.getByText('Card 3 of 3')).toBeVisible()
  await expect(card.getByText('Principal parts?')).toBeVisible()
  await page.getByRole('button', { name: 'Show answer' }).click()
  const answer = page.getByTestId('review-answer')
  await expect(answer.getByText('war', { exact: true })).toHaveAttribute('lang', 'de')
  await expect(answer.getByText('ist gewesen')).toBeVisible()
  await page.getByRole('button', { name: 'Again' }).click()

  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await expect(page.getByText('You answered 3 cards.')).toBeVisible()
  await expect(page.getByTestId('review-summary-ratings')).toHaveText('Again 1 · Hard 0 · Good 2 · Easy 0')

  // Every answer rescheduled its card and wrote a review log entry with the FSRS state before and after.
  const cards = await (await page.request.get('/api/review-cards?depth=0&sort=id')).json()
  expect(cards.totalDocs).toBe(3)
  for (const stored of cards.docs) {
    expect(stored.reps).toBe(1)
    expect(new Date(stored.due).getTime()).toBeGreaterThan(Date.now() - 60_000)
    expect(stored.state).not.toBe('new')
  }
  const log = await (await page.request.get('/api/review-logs?depth=0&sort=id')).json()
  expect(log.totalDocs).toBe(3)
  expect(log.docs.map((entry: { rating: string }) => entry.rating)).toEqual(['good', 'good', 'again'])
  for (const entry of log.docs) {
    expect(entry.reviewNumber).toBe(1)
    expect(entry.before).toMatchObject({ reps: 0, stability: 0, state: 'new' })
    expect(entry.after.reps).toBe(1)
    expect(entry.after.stability).toBeGreaterThan(0)
  }

  // The batch-path words entered the vocabulary.
  await page.goto('/en/batches/1')
  await expect(page.getByTestId('batch-progress')).toHaveText('2/100 words in your vocabulary')

  // The daily limit is used up; the answered cards come back in minutes, not now.
  await page.goto('/en/review')
  await expect(page.getByText(/Nothing to review right now/)).toBeVisible()
})

test('the review screen speaks Bangla', async ({ page }) => {
  await signUpAndOnboard(page, 'review-bn')

  await page.goto('/bn/review')
  await expect(page.getByRole('button', { name: 'রিভিউ শুরু করুন' })).toBeVisible()
})

test("deleting a learner who has reviewed removes their review cards and review log", async ({ page, request }) => {
  await signUpAndOnboard(page, 'review-delete')
  await setDailyLimit(page, 1)
  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.getByRole('button', { name: 'Good' }).click()
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  const me = await (await page.request.get('/api/users/me')).json()
  const learnerId = me.user.id as number

  expect(
    (await request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })).ok(),
  ).toBe(true)
  const count = async (collection: string) =>
    (await (await request.get(`/api/${collection}?where[learner][equals]=${learnerId}&depth=0`)).json()).totalDocs
  expect(await count('review-cards')).toBe(1)
  expect(await count('review-logs')).toBe(1)

  expect((await request.delete(`/api/users/${learnerId}`)).status()).toBe(200)
  expect(await count('review-cards')).toBe(0)
  expect(await count('review-logs')).toBe(0)
})

test("tapping a linked word in a meaning card's example opens its word page (#24)", async ({ page }) => {
  await signUpAndOnboard(page, 'review-links')
  await setDailyLimit(page, 1)

  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  const card = page.getByTestId('review-card')
  await expect(card.getByText('What does it mean?')).toBeVisible()
  // The example: its words link to their word pages; the card's own word is marked, not linked.
  const example = card.locator('p[lang="de"]').filter({ has: page.getByRole('link') })
  await expect(example).toHaveCount(1)
  await expect(example.locator('strong')).not.toHaveCount(0)
  const word = example.getByRole('link').first()
  const href = await word.getAttribute('href')
  expect(href).toMatch(/^\/en\/words\/[^/]+$/)

  await word.click()

  await expect(page).toHaveURL(new RegExp(`${href}$`))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})
