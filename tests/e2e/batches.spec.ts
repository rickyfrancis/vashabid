import { expect, test } from '@playwright/test'

// The seed fixture holds batch 1 of Wörter and the CEFR milestones.

test('the batch list shows the coverage per batch and where each CEFR level is reached', async ({
  page,
}) => {
  const response = await page.goto('/en/batches')

  expect(response?.ok()).toBe(true)
  await expect(page).toHaveTitle(/Batches/)
  const row = page.getByTestId('batch-row-1')
  await expect(row.getByRole('link', { name: 'Batch 1' })).toBeVisible()
  await expect(row).toContainText('61.7%')
  await expect(row).toContainText('43.3%')

  const milestones = page.getByTestId('cefr-milestones')
  for (const level of ['A1', 'A2', 'B1', 'B2', 'C1']) {
    await expect(milestones.getByTestId(`cefr-milestone-${level}`)).toBeVisible()
  }
  await expect(milestones.getByTestId('cefr-milestone-A1')).toContainText('Reached at batch 15')

  await row.getByRole('link', { name: 'Batch 1' }).click()
  await expect(page).toHaveURL(/\/en\/batches\/1$/)
})

test("batch 1's page lists its 100 words in rank order and its coverage", async ({ page }) => {
  const response = await page.goto('/en/batches/1')

  expect(response?.ok()).toBe(true)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Batch 1')
  const words = page.getByTestId('batch-words').getByRole('listitem')
  await expect(words).toHaveCount(100)
  const ranks = await words.evaluateAll((items) => items.map((item) => Number(item.dataset.rank)))
  expect(ranks).toEqual(Array.from({ length: 100 }, (_, index) => index + 1))
  await expect(words.first()).toContainText('der / die / das')

  const coverage = page.getByTestId('batch-coverage')
  await expect(coverage).toContainText('61.7%')
  await expect(coverage).toContainText('43.3%')

  await words.filter({ hasText: 'Mann' }).getByRole('link').click()
  await expect(page).toHaveURL(/\/en\/words\/der-mann$/)
})

test('a batch Wörter does not have is not found', async ({ page }) => {
  await page.goto('/en/batches/999')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('the word page shows rank, batch (linking to the batch page) and the coverage up to the word', async ({
  page,
}) => {
  await page.goto('/en/words/der-mann')

  const facts = page.getByRole('heading', { name: 'At a glance' }).locator('..')
  await expect(facts.locator('dd').filter({ hasText: /^81$/ })).toBeVisible()
  await expect(facts.getByText('Coverage of film and TV German')).toBeVisible()
  await expect(facts.getByText('Coverage of the news')).toBeVisible()
  await facts.getByRole('link', { name: '1', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/batches\/1$/)
})

test('the Bangla batch page uses the localized UI', async ({ page }) => {
  const response = await page.goto('/bn/batches/1')

  expect(response?.ok()).toBe(true)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ব্যাচ 1')
})
