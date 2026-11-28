import { expect, test } from '@playwright/test'

// The seed fixture's grammar topics: every A1 topic and relative clauses
// (B1), each with the topics it builds on: 32 topics.
const FIXTURE_TOPICS = 32

test('English and Bangla routes list every topic on one page, in learning order', async ({
  page,
}) => {
  await page.goto('/en/grammar')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Learn the patterns behind German.' }),
  ).toBeVisible()
  const cards = page.locator('[data-testid^="browse-grammar-"]')
  await expect(cards).toHaveCount(FIXTURE_TOPICS)
  await expect(page.getByText(`${FIXTURE_TOPICS} topics in learning order`)).toBeVisible()
  await expect(cards.first()).toHaveAttribute('data-testid', 'browse-grammar-noun-gender')
  await expect(cards.nth(1)).toHaveAttribute('data-testid', 'browse-grammar-articles')
  await expect(page.getByRole('link', { name: 'Next' })).toHaveCount(0)

  await page.goto('/bn/grammar')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
  await expect(
    page.getByRole('heading', { level: 1, name: 'জার্মানের পেছনের নিয়মগুলো শিখুন।' }),
  ).toBeVisible()
  await expect(page.locator('[data-testid^="browse-grammar-"]')).toHaveCount(FIXTURE_TOPICS)
})

test('each card shows the CEFR level, the German title and the topics it builds on', async ({
  page,
}) => {
  await page.goto('/en/grammar')

  const accusative = page.getByTestId('browse-grammar-accusative')
  await expect(accusative.getByRole('link', { name: 'The accusative case' })).toHaveAttribute(
    'href',
    '/en/grammar/accusative',
  )
  await expect(accusative.getByText('A1', { exact: true })).toBeVisible()
  await expect(accusative.getByText('Der Akkusativ')).toBeVisible()
  await expect(accusative.getByText('Topic 14')).toBeVisible()
  await expect(accusative.getByLabel('Builds on')).toContainText('The nominative case (A1)')

  await expect(
    page.getByTestId('browse-grammar-noun-gender').getByText('A starting point: builds on no other topic'),
  ).toBeVisible()
  await expect(
    page.getByTestId('browse-grammar-relative-clauses').getByText('B1', { exact: true }),
  ).toBeVisible()
})

test('CEFR and topic filters combine through the URL', async ({ page }) => {
  await page.goto('/en/grammar')
  await page.getByLabel('CEFR level').selectOption('A1')
  await page.getByLabel('Learning topic', { exact: true }).selectOption('arbeit-und-studium')
  await page.getByRole('button', { name: 'Apply filters' }).click()

  await expect(page).toHaveURL(/\/en\/grammar\?level=A1&topic=arbeit-und-studium$/)
  await expect(page.locator('[data-testid^="browse-grammar-"]')).toHaveCount(1)
  await expect(page.getByTestId('browse-grammar-separable-verbs')).toBeVisible()

  await page.goto('/en/grammar?level=B1')
  await expect(page.locator('[data-testid^="browse-grammar-"]')).toHaveCount(2)
  await expect(page.getByTestId('browse-grammar-genitive')).toBeVisible()
  await expect(page.getByTestId('browse-grammar-relative-clauses')).toBeVisible()
})

test('an unmatched filter combination explains how to recover', async ({ page }) => {
  await page.goto('/en/grammar?level=C2')

  await expect(page.getByRole('heading', { name: 'No topics match this workbook' })).toBeVisible()
  await expect(page.getByTestId('grammar-browse-grid')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Clear filters' }).first()).toHaveAttribute(
    'href',
    '/en/grammar',
  )
})

test('non-canonical query state redirects to a clean URL', async ({ page }) => {
  await page.goto('/en/grammar?page=2&level=NOPE&extra=value')
  await expect(page).toHaveURL('/en/grammar')

  await page.goto('/en/grammar?topic=does-not-exist')
  await expect(page).toHaveURL('/en/grammar')
})

test('the workbook stays usable on mobile and in dark mode', async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/bn/grammar')

  await expect(page.getByTestId('grammar-browse-grid')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)

  const layout = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    return {
      colorScheme: root.colorScheme,
      hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }
  })

  expect(layout.colorScheme).toBe('dark')
  expect(layout.hasOverflow).toBe(false)
})
