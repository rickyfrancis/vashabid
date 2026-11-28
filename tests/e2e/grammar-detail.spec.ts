import { expect, test } from '@playwright/test'

test("a topic page shows Wörter's topic: titles, summary, explanations with their tables", async ({
  page,
}) => {
  await page.goto('/en/grammar/accusative')

  await expect(page.getByRole('heading', { level: 1, name: 'The accusative case' })).toBeVisible()
  await expect(page.getByText('Der Akkusativ', { exact: true })).toHaveAttribute('lang', 'de')
  await expect(page.getByText('The accusative marks the direct object', { exact: false }).first()).toBeVisible()

  const firstTable = page.getByRole('table').first()
  await expect(firstTable).toBeVisible()
  await expect(firstTable.getByRole('row').first()).toBeVisible()
  await expect(page.getByRole('table').filter({ hasText: 'einen Bleistift' }).first()).toBeVisible()
})

test('a topic page shows its learning order and measured figures at a glance', async ({ page }) => {
  await page.goto('/en/grammar/accusative')

  const facts = page.getByRole('complementary')
  await expect(facts.getByText('A1', { exact: true })).toBeVisible()
  await expect(facts.getByText('Topic 14')).toBeVisible()
  await expect(facts.getByText('Cases')).toBeVisible()
  await expect(facts.getByText('Batch 1', { exact: true })).toBeVisible()
  await expect(facts.getByText('47.78% of sentences')).toBeVisible()
})

test('prerequisites link to the topics a topic builds on', async ({ page }) => {
  await page.goto('/en/grammar/accusative')

  await page.getByTestId('grammar-prerequisite-nominative').click()
  await expect(page).toHaveURL('/en/grammar/nominative')
  await expect(page.getByRole('heading', { level: 1, name: 'The nominative case' })).toBeVisible()

  await page.goto('/en/grammar/noun-gender')
  await expect(page.getByText('A starting point: builds on no other topic')).toBeVisible()
})

test('a topic without Bangla falls back to English with a notice', async ({ page }) => {
  await page.goto('/bn/grammar/accusative')

  await expect(page.getByTestId('grammar-detail-accusative')).toBeVisible()
  await expect(page.getByRole('table').first()).toBeVisible()
  await expect(page.getByText('এই অংশের জন্য বাংলা নির্দেশনা এখনও নেই')).toBeVisible()
})

test('related words and the index link navigate correctly', async ({ page }) => {
  await page.goto('/en/grammar/perfekt-haben')

  await page.getByTestId('grammar-related-word-machen').getByRole('link', { name: 'machen' }).click()
  await expect(page).toHaveURL('/en/words/machen')

  await page.goto('/en/grammar/perfekt-haben')
  await page.getByRole('link', { name: 'Back to grammar index' }).click()
  await expect(page).toHaveURL('/en/grammar')
})

test('a word links back to the grammar topics that use it', async ({ page }) => {
  await page.goto('/en/words/machen')

  await expect(page.getByRole('heading', { name: 'Grammar behind this word' })).toBeVisible()
  await page.getByTestId('word-grammar-perfekt-haben').getByRole('link').click()
  await expect(page).toHaveURL('/en/grammar/perfekt-haben')
})

test('unknown topics render the localized not-found state', async ({ page }) => {
  await page.goto('/en/grammar/not-a-real-topic')

  await expect(page).toHaveURL('/en/grammar/not-a-real-topic')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('wide tables scroll inside the explanation on mobile, in dark mode', async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/bn/grammar/accusative')

  await expect(page.getByTestId('grammar-detail-accusative')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)

  const layout = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const backLink = document.querySelector('main a')
    return {
      colorScheme: root.colorScheme,
      hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      linkHeight: backLink?.getBoundingClientRect().height ?? 0,
    }
  })

  expect(layout.colorScheme).toBe('dark')
  expect(layout.hasOverflow).toBe(false)
  expect(layout.linkHeight).toBeGreaterThan(0)
})
