import { expect, test, type Page } from '@playwright/test'

// The seed fixture holds batch 1 of Wörter (100 words, ranks 1–100).

const PASSWORD = 'a-long-enough-password'

function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
}

async function signUpAndOnboard(page: Page, label: string) {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Vocabulary Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail(label))
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

test('a visitor is asked to sign up on a word page, and the page stays open', async ({ page }) => {
  await page.goto('/en/words/sein')

  await expect(page.getByTestId('word-detail-sein')).toBeVisible()
  const prompt = page.getByTestId('vocabulary-signup-prompt')
  await expect(prompt.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/en/signup')
  await expect(page.getByRole('button', { name: 'Add to my vocabulary' })).toHaveCount(0)
})

test('a visitor sees no batch progress', async ({ page }) => {
  await page.goto('/en/batches')
  await expect(page.getByTestId('batch-row-1')).toBeVisible()
  await expect(page.getByTestId('batch-progress')).toHaveCount(0)

  await page.goto('/en/batches/1')
  await expect(page.getByTestId('batch-1')).toBeVisible()
  await expect(page.getByTestId('batch-progress')).toHaveCount(0)
})

test('a learner adds a word from its page, marks another as known, and sees the batch progress', async ({
  page,
}) => {
  await signUpAndOnboard(page, 'vocabulary')

  await page.goto('/en/batches/1')
  await expect(page.getByTestId('batch-progress')).toHaveText('0/100 words in your vocabulary')

  await page.goto('/en/words/sein')
  await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')
  await page.reload()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')
  await expect(page.getByRole('button', { name: 'Add to my vocabulary' })).toHaveCount(0)

  await page.goto('/en/words/ich')
  await page.getByRole('button', { name: 'I know this word' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('You know this word')
  await page.reload()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('You know this word')
  await expect(page.getByRole('button', { name: 'I know this word' })).toHaveCount(0)

  // Either way of adding counts the same.
  await page.goto('/en/batches/1')
  await expect(page.getByTestId('batch-progress')).toHaveText('2/100 words in your vocabulary')

  await page.goto('/en/batches')
  const row = page.getByTestId('batch-row-1')
  await expect(row.getByTestId('batch-progress')).toHaveText('2/100')
  await expect(row.getByText('Current batch')).toBeVisible()
})

test('after adding a word, Back shows the new progress on the batch page and the batch list', async ({
  page,
}) => {
  await signUpAndOnboard(page, 'vocabulary-back')

  // Only clicks and Back from here: no page.goto for the return.
  await page.goto('/en/batches')
  await expect(page.getByTestId('batch-row-1').getByTestId('batch-progress')).toHaveText('0/100')
  await page.getByTestId('batch-row-1').getByRole('link', { name: 'Batch 1' }).click()
  await expect(page).toHaveURL(/\/en\/batches\/1$/)
  await expect(page.getByTestId('batch-progress')).toHaveText('0/100 words in your vocabulary')
  await page.getByTestId('batch-words').locator('a[href="/en/words/sein"]').click()
  await expect(page).toHaveURL(/\/en\/words\/sein$/)
  await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')

  await page.goBack()
  await expect(page).toHaveURL(/\/en\/batches\/1$/)
  await expect(page.getByTestId('batch-progress')).toHaveText('1/100 words in your vocabulary')

  await page.goBack()
  await expect(page).toHaveURL(/\/en\/batches$/)
  await expect(page.getByTestId('batch-row-1').getByTestId('batch-progress')).toHaveText('1/100')
})

test('a learner sets their daily new-word limit in settings', async ({ page }) => {
  await signUpAndOnboard(page, 'daily-limit')

  await page.goto('/en/settings')
  const limit = page.getByRole('spinbutton', { name: 'Daily new words' })
  await expect(limit).toHaveValue('20')
  await limit.fill('35')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.reload()
  await expect(page.getByRole('spinbutton', { name: 'Daily new words' })).toHaveValue('35')
})

test('the word page controls speak Bangla', async ({ page }) => {
  await signUpAndOnboard(page, 'vocabulary-bn')

  await page.goto('/bn/words/sein')
  await expect(page.getByRole('button', { name: 'আমার শব্দভান্ডারে যোগ করুন' })).toBeVisible()
})
