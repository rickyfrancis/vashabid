import { expect, test } from '@playwright/test'

// The words are the seed fixture: batch 1 of Wörter (ranks 1–100) plus die Frau,
// schön, leid, das Mädchen, die Angst, der Moment, anfangen (ranks 112, 120, 145,
// 218, 232, 244, 295), freuen (rank 387), das Okay (rank 529, no English terms),
// ängstlich (3897) and der Angsthase (7379): 111 words, six per page, 19 pages;
// das Okay, ängstlich and der Angsthase are on page 19.

test('English and Bangla routes render the published word catalogue', async ({
  page,
}) => {
  await page.goto('/en/words')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Browse the German word desk.',
    }),
  ).toBeVisible()
  await expect(page.getByTestId('word-browse-grid')).toBeVisible()
  await expect(page.locator('[data-testid^="browse-word-"]')).toHaveCount(6)
  await expect(page.getByText('111 published words')).toBeVisible()

  await page.goto('/bn/words')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'জার্মান শব্দের ডেস্ক ঘুরে দেখুন।',
    }),
  ).toBeVisible()
  await expect(page.locator('[data-testid^="browse-word-"]')).toHaveCount(6)
})

test('imported words come in rank order with their rank, batch and CEFR level', async ({
  page,
}) => {
  await page.goto('/en/words')

  const cards = page.locator('[data-testid^="browse-word-"]')
  await expect(cards.first()).toHaveAttribute('data-testid', 'browse-word-der-die-das')
  await expect(cards.first()).toContainText('Rank 1 · Batch 1')
  await expect(cards.first()).toContainText('A1')
  await expect(page.getByTestId('browse-word-sein')).toContainText('Rank 2 · Batch 1')

  // ihr (rank 19) has a CEFR level Wörter estimated from its rank.
  await page.goto('/en/words?page=4')
  const ihr = page.getByTestId('browse-word-ihr')
  await expect(ihr).toContainText('Rank 19 · Batch 1')
  await expect(ihr.getByTitle('Estimated CEFR level')).toBeVisible()
  await expect(
    page.getByTestId('browse-word-ja').getByTitle('Estimated CEFR level'),
  ).toHaveCount(0)
})

test('pagination preserves filter state and traverses all seeded words', async ({
  page,
}) => {
  await page.goto('/en/words')
  await page.getByRole('link', { name: 'Next' }).click()

  await expect(page).toHaveURL(/\/en\/words\?page=2$/)
  await expect(page.locator('[data-testid^="browse-word-"]')).toHaveCount(6)
  await expect(page.getByText('Page 2 of 19')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Previous' })).toHaveAttribute(
    'href',
    '/en/words',
  )

  await page.goto('/en/words?page=17')
  await expect(page.locator('[data-testid^="browse-word-"]')).toHaveCount(6)
  await expect(page.getByTestId('browse-word-wer')).toContainText('Rank 100 · Batch 1')
})

test('the pages list every word once, by rank, in the same order in both languages', async ({ request }) => {
  const listed = async (locale: 'bn' | 'en', filter: string, pages: number) => {
    const words: string[] = []
    for (let number = 1; number <= pages; number += 1) {
      const query = [filter, number > 1 ? `page=${number}` : ''].filter(Boolean).join('&')
      const response = await request.get(`/${locale}/words${query ? `?${query}` : ''}`)
      expect(response.status()).toBe(200)
      const html = await response.text()
      words.push(...Array.from(html.matchAll(/ data-testid="(browse-word-[^"]+)"/g), ([, word]) => word))
    }
    return words
  }

  const words = await listed('en', '', 19)
  expect(words).toHaveLength(111)
  expect(new Set(words).size).toBe(111)
  expect(words.slice(-3)).toEqual(['browse-word-das-okay', 'browse-word-aengstlich', 'browse-word-der-angsthase'])
  expect(await listed('bn', '', 19)).toEqual(words)

  // A filter keeps the order of the whole list.
  const nouns = await listed('en', 'type=noun', 3)
  expect(nouns.length).toBeGreaterThan(6)
  expect(nouns).toEqual(words.filter((word) => nouns.includes(word)))
  expect(await listed('bn', 'type=noun', 3)).toEqual(nouns)
})

test('a word without English terms is listed with its identity and an empty meaning', async ({
  page,
}) => {
  await page.goto('/en/words?page=19')

  const okay = page.getByTestId('browse-word-das-okay')
  await expect(okay).toContainText('Okay')
  await expect(okay).toContainText('Rank 529 · Batch 6')
  await expect(okay).toContainText('A1')
  await expect(okay).toContainText('No meaning in your support language yet.')
  await expect(okay.getByRole('note')).toHaveCount(0)

  await okay.getByRole('link', { name: 'das Okay' }).click()
  await expect(page).toHaveURL('/en/words/das-okay')
})

test('CEFR, word type, and topic filters combine through the URL', async ({
  page,
}) => {
  await page.goto('/en/words')
  await page.getByLabel('CEFR level').selectOption('A2')
  await page.getByLabel('Word type').selectOption('verb')
  await page.getByRole('button', { name: 'Apply filters' }).click()

  await expect(page).toHaveURL(/\/en\/words\?level=A2&type=verb$/)
  await expect(page.locator('[data-testid^="browse-word-"]')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'lassen' })).toBeVisible()

  // No fixture word has a learning topic yet (Wörter's topics come later).
  await page.getByLabel('Learning topic', { exact: true }).selectOption('reisen')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page).toHaveURL(
    /\/en\/words\?level=A2&type=verb&topic=reisen$/,
  )
  await expect(page.getByText('No words match this index')).toBeVisible()

  await page
    .getByRole('complementary')
    .getByRole('link', { name: 'Clear filters' })
    .click()
  await expect(page).toHaveURL(/\/en\/words$/)
  await expect(page.locator('[data-testid^="browse-word-"]')).toHaveCount(6)
})

test('invalid and out-of-range query state redirects to canonical URLs', async ({
  page,
}) => {
  await page.goto(
    '/en/words?level=a1&type=article&topic=private&page=01&extra=value',
  )
  await expect(page).toHaveURL(/\/en\/words$/)

  await page.goto('/en/words?page=99')
  await expect(page).toHaveURL(/\/en\/words\?page=19$/)
  await expect(page.getByText('Page 19 of 19')).toBeVisible()
})

test('support switching falls back to English where no Bangla is published', async ({
  page,
}) => {
  await page.goto('/en/words')

  // In the page's own content: a click before the streamed list is in place leaves React's hidden copy of it
  // outside main for a moment.
  const card = page.getByRole('main').getByTestId('browse-word-sein')
  await expect(card).toContainText('be')

  // The page is there before React has taken it over, and a click then may change nothing: click until it has.
  await expect(async () => {
    await page
      .getByRole('group', { name: 'Learning support' })
      .getByText('English + বাংলা', { exact: true })
      .click()
    await expect(card.getByRole('note')).toHaveText(
      'Bangla is still under review, so English is shown for now.',
      { timeout: 2_000 },
    )
  }).toPass({ timeout: 15_000 })
  await expect(card).toContainText('be')
})

test('browse layout remains usable on mobile and in dark mode', async ({
  page,
}) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/bn/words')

  await expect(page.getByTestId('word-browse-grid')).toBeVisible()
  await expect(page.getByLabel('CEFR স্তর')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)

  const layout = await page.evaluate(() => {
    const select = document.querySelector('#word-filter-level')
    const root = getComputedStyle(document.documentElement)
    return {
      colorScheme: root.colorScheme,
      hasOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      selectHeight: select?.getBoundingClientRect().height ?? 0,
    }
  })

  expect(layout.colorScheme).toBe('dark')
  expect(layout.hasOverflow).toBe(false)
  expect(layout.selectHeight).toBeGreaterThanOrEqual(44)
})
