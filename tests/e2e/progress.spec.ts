import { expect, test, type Page } from '@playwright/test'

// The seed fixture holds batch 1 of Wörter: rank 1 is "der / die / das" (a
// meaning card), rank 2 "sein" (meaning and principal parts), rank 3 "ich".
// Their coverage shares (% of film and TV German / of the news):
// der / die / das 5.886217 / 10.464854, sein 4.15792 / 1.995341,
// ich 3.885979 / 0.206818. 107 of the fixture's words are A1 (schön, #33, among them).

const PASSWORD = 'a-long-enough-password'

async function signUpAndOnboard(page: Page) {
  const email = `progress-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Progress Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  // The recommended options: the batch path and coverage tracking among them.
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

/** Two new words through review (three cards), and one word marked known from its page. */
async function learnSomeWords(page: Page) {
  await page.goto('/en/settings')
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('2')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.getByTestId('review-link').click()
  await page.getByRole('button', { name: 'Start review' }).click()
  const card = page.getByTestId('review-card')
  for (const [index, rating] of (['Good', 'Good', 'Again'] as const).entries()) {
    await expect(card.getByText(`Card ${index + 1} of 3`)).toBeVisible()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: rating }).click()
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()

  await page.goto('/en/words/ich')
  await page.getByRole('button', { name: 'I know this word' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('You know this word')
}

test('a visitor is asked to sign in; there is no progress without an account', async ({ page }) => {
  await page.goto('/en/progress')

  await expect(page.getByRole('heading', { level: 1, name: 'Progress needs an account' })).toBeVisible()
  const prompt = page.getByTestId('progress-signin-prompt')
  await expect(prompt.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/login')
  await expect(prompt.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/en/signup')
  await expect(page.getByTestId('progress-vocabulary')).toHaveCount(0)
  await expect(page.getByTestId('progress-link')).toHaveCount(0)
})

test('a learner with some reviews sees every figure, and today’s snapshot is kept', async ({ page }) => {
  await signUpAndOnboard(page)
  await learnSomeWords(page)

  await page.getByTestId('progress-link').click()
  await expect(page).toHaveURL(/\/en\/progress$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Your progress' })).toBeVisible()

  // Vocabulary by learning stage: two words learning (answered once), one known.
  const vocabulary = page.getByRole('region', { exact: true, name: 'Vocabulary' })
  await expect(vocabulary.getByTestId('progress-words-total')).toHaveText('3words in your vocabulary')
  await expect(vocabulary.getByTestId('progress-words-learning')).toHaveText('Learning2')
  await expect(vocabulary.getByTestId('progress-words-learnt')).toHaveText('Learnt0')
  await expect(vocabulary.getByTestId('progress-words-known')).toHaveText('Known1')

  // Coverage: the sum of the words' shares; learnt is the known word's.
  const coverage = page.getByRole('region', { name: 'Coverage' })
  await expect(coverage.getByTestId('progress-coverage-spoken')).toContainText('Seen13.9%')
  await expect(coverage.getByTestId('progress-coverage-spoken')).toContainText('Learnt3.9%')
  await expect(coverage.getByTestId('progress-coverage-written')).toContainText('Seen12.7%')
  await expect(coverage.getByTestId('progress-coverage-written')).toContainText('Learnt0.2%')

  // The coverage history, as a table: today's snapshot.
  await coverage.getByText('Show the coverage history as a table').click()
  const history = coverage.getByRole('table', { name: 'Coverage history' })
  const today = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' })
  await expect(history.getByRole('row')).toHaveCount(2)
  await expect(history.getByRole('row').nth(1)).toContainText(today)
  await expect(history.getByRole('row').nth(1)).toContainText('13.9%')

  // Reviews per day and the streak.
  const reviews = page.getByRole('region', { name: 'Reviews' })
  await expect(reviews.getByTestId('progress-streak')).toHaveText('1-day streak')
  await expect(reviews.getByTestId('progress-reviews-total')).toHaveText('3 reviews in the last 30 days')
  await reviews.getByText('Show reviews per day as a table').click()
  const days = reviews.getByRole('table', { name: 'Reviews per day' })
  await expect(days.getByRole('row')).toHaveCount(31)
  await expect(days.getByRole('row').last()).toHaveText(`${today}3`)

  // Progress per batch.
  const batch = page.getByRole('region', { name: 'Batches' }).getByTestId('progress-batch-1')
  await expect(batch.getByRole('link', { name: 'Batch 1' })).toHaveAttribute('href', '/en/batches/1')
  await expect(batch).toHaveText('Batch 13/1001')

  // CEFR levels.
  await expect(page.getByRole('region', { name: 'CEFR levels' }).getByTestId('progress-cefr-A1')).toHaveText(
    'A13/1072.8%',
  )

  // Grammar topics ready and done; sentences now comprehensible.
  const grammar = page.getByRole('region', { name: 'Grammar' })
  await expect(grammar.getByTestId('progress-grammar-ready')).toHaveText(/^\d+ of 32 topics ready$/)
  await expect(grammar.getByTestId('progress-grammar-done')).toHaveText('0 done')
  const sentences = page.getByRole('region', { name: 'Comprehensible sentences' })
  await expect(sentences.getByTestId('progress-comprehensible-examples')).toHaveText(/^Example sentences\d+$/)
  await expect(sentences.getByTestId('progress-comprehensible-reading')).toHaveText(/^Reading sentences\d+$/)

  // A snapshot row for today, read as the learner (who reads only their own).
  const response = await page.request.get('/api/progress-snapshots?depth=0')
  expect(response.ok()).toBe(true)
  const { docs } = (await response.json()) as {
    docs: { coverageLearntSpoken: number; coverageSeenSpoken: number; day: string; wordsKnown: number; wordsLearning: number }[]
  }
  expect(docs).toHaveLength(1)
  expect(docs[0].day.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10))
  expect(docs[0].coverageSeenSpoken).toBeCloseTo(13.930116, 5)
  expect(docs[0].coverageLearntSpoken).toBeCloseTo(3.885979, 5)
  expect(docs[0].wordsLearning).toBe(2)
  expect(docs[0].wordsKnown).toBe(1)
})

test('a learner with coverage tracking off is told how to switch it on', async ({ page }) => {
  await signUpAndOnboard(page)
  await page.goto('/en/settings')
  await page.getByRole('checkbox', { name: /^Coverage tracking/ }).uncheck()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto('/en/progress')

  const coverage = page.getByRole('region', { name: 'Coverage' })
  await expect(coverage.getByTestId('progress-coverage-off')).toBeVisible()
  await expect(coverage.getByRole('link', { name: 'Learning options' })).toHaveAttribute('href', '/en/settings')
  // Exact: until the browser has measured it, the table inside is a region too, and its name holds the word.
  await expect(page.getByRole('region', { exact: true, name: 'Vocabulary' })).toBeVisible()
})
