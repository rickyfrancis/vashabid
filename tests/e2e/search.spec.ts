import { expect, test } from '@playwright/test'

// The words are the seed fixture: batch 1 of Wörter, with English terms only.

test('homepage search opens localized English results', async ({ page }) => {
  await page.goto('/en')
  await page
    .getByRole('searchbox', { name: 'Search German vocabulary' })
    .fill('husband')
  await page.getByRole('button', { name: 'Search' }).click()

  await expect(page).toHaveURL(/\/en\/search\?q=husband$/)
  await expect(
    page.getByRole('heading', { name: 'Results for “husband”' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'der Mann' })).toBeVisible()
})

test('search supports German articles and the bare lemma', async ({ page }) => {
  await page.goto('/en/search?q=der+Mann')
  await expect(page.getByRole('link', { name: 'der Mann' })).toBeVisible()

  await page.goto('/en/search?q=Mann')
  await expect(page.getByRole('link', { name: 'der Mann' })).toBeVisible()
})

test('search finds a word without English terms and shows its empty meaning', async ({
  page,
}) => {
  await page.goto('/en/search?q=das+Okay')

  const result = page.getByTestId('search-word-das-okay')
  await expect(result).toBeVisible()
  await expect(result).toContainText('No meaning in your support language yet.')
})

test('CEFR and word type terms compose useful results', async ({ page }) => {
  await page.goto('/en/search?q=A2+verbs')
  await expect(page.getByRole('link', { exact: true, name: 'lassen' })).toBeVisible()
  await expect(page.getByRole('link', { exact: true, name: 'machen' })).toHaveCount(0)

  await page.goto('/en/search?q=nouns')
  await expect(page.getByRole('link', { name: 'der Mann' })).toBeVisible()
})

test('pending Bangla cannot be discovered through search', async ({ page }) => {
  await page.goto(`/en/search?q=${encodeURIComponent('রুটি')}`)

  await expect(
    page.getByRole('heading', { name: 'No published words matched' }),
  ).toBeVisible()
  await expect(page.getByTestId('search-word-das-brot')).toHaveCount(0)
})

test('search canonicalizes invalid and out-of-range URL state', async ({
  page,
}) => {
  await page.goto('/en/search?q=%20husband%20&page=01&extra=value')
  await expect(page).toHaveURL(/\/en\/search\?q=husband$/)

  await page.goto('/en/search?q=husband&page=99')
  await expect(page).toHaveURL(/\/en\/search\?q=husband$/)
})

test('Bangla search UI follows support mode and falls back to English', async ({
  page,
}) => {
  await page.goto('/bn/search?q=husband')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'আপনার প্রয়োজনের জার্মান শব্দটি খুঁজুন।',
    }),
  ).toBeVisible()

  const result = page.getByTestId('search-word-der-mann')
  await page
    .getByRole('group', { name: 'শেখার সহায়ক ভাষা' })
    .getByText('ইংরেজি + বাংলা', { exact: true })
    .click()
  await expect(result).toContainText('man')
  await expect(result.getByRole('note')).toBeVisible()
})

test('search remains usable on mobile and in dark mode', async ({ page }) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/bn/search')

  await expect(page.getByRole('search')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)

  const layout = await page.evaluate(() => {
    const searchbox = document.querySelector('#search-query')
    const root = getComputedStyle(document.documentElement)
    return {
      colorScheme: root.colorScheme,
      hasOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      searchHeight: searchbox?.getBoundingClientRect().height ?? 0,
    }
  })

  expect(layout.colorScheme).toBe('dark')
  expect(layout.hasOverflow).toBe(false)
  expect(layout.searchHeight).toBeGreaterThanOrEqual(44)
})

test('grammar topics are searchable in German, English, and approved Bangla', async ({
  page,
}) => {
  await page.goto('/en/search?q=Perfekt')
  await expect(page.getByTestId('search-grammar-grid')).toBeVisible()
  await expect(
    page.getByTestId('search-grammar-perfekt-mit-haben-und-sein'),
  ).toBeVisible()

  await page.goto('/en/search?q=modal%20verbs')
  await expect(page.getByTestId('search-grammar-modalverben')).toBeVisible()

  await page.goto('/en/search?q=%E0%A6%B8%E0%A6%B9%E0%A6%BE%E0%A7%9F%E0%A6%95')
  await expect(
    page.getByTestId('search-grammar-perfekt-mit-haben-und-sein'),
  ).toBeVisible()
})

test('unapproved Bangla grammar content is not discoverable through search', async ({
  page,
}) => {
  await page.goto(
    '/en/search?q=%E0%A6%AC%E0%A6%BF%E0%A6%9A%E0%A7%8D%E0%A6%9B%E0%A7%87%E0%A6%A6%E0%A7%8D%E0%A6%AF',
  )

  await expect(page.getByTestId('search-grammar-grid')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('বিচ্ছেদ্য উপসর্গ')
})

test('scenarios are searchable in German, English, and approved Bangla', async ({
  page,
}) => {
  await page.goto('/en/search?q=Kaffee')
  await expect(page.getByTestId('search-scenarios-grid')).toBeVisible()
  await expect(
    page.getByTestId('search-scenario-im-cafe-bestellen'),
  ).toBeVisible()

  await page.goto('/en/search?q=ordering')
  await expect(
    page.getByTestId('search-scenario-im-cafe-bestellen'),
  ).toBeVisible()

  await page.goto('/en/search?q=%E0%A6%85%E0%A6%B0%E0%A7%8D%E0%A6%A1%E0%A6%BE%E0%A6%B0')
  await expect(
    page.getByTestId('search-scenario-im-cafe-bestellen'),
  ).toBeVisible()
})

test('unapproved Bangla scenario content is not discoverable through search', async ({
  page,
}) => {
  await page.goto('/en/search?q=%E0%A6%9F%E0%A7%8D%E0%A6%B0%E0%A7%87%E0%A6%A8%E0%A7%87%E0%A6%B0')

  await expect(page.getByTestId('search-scenarios-grid')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('ট্রেনের টিকিট কিনতে')
})

test('scenario results are capped to the first page of word results', async ({
  page,
}) => {
  await page.goto('/en/search?q=der')
  const firstPageScenarios = await page
    .locator('[data-testid^="search-scenario-"]')
    .count()

  expect(firstPageScenarios).toBeLessThanOrEqual(6)

  const next = page.getByRole('link', { name: 'Next' })
  if ((await next.count()) > 0) {
    await next.click()
    await expect(page.getByTestId('search-scenarios-grid')).toHaveCount(0)
  }
})
