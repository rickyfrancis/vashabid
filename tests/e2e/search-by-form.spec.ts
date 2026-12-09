import { expect, test, type Page } from '@playwright/test'

// Search by any form (#29), on the seed fixture: gehen, gut and die Frau are
// in batch 1, anfangen (rank 295) is added to it.

const results = (page: Page) => page.getByTestId('search-result-grid').locator('[data-testid^="search-word-"]')

async function search(page: Page, locale: 'bn' | 'en', q: string) {
  await page.goto(`/${locale}/search?q=${encodeURIComponent(q)}`)
}

for (const locale of ['en', 'bn'] as const) {
  test.describe(`search by any form (${locale} UI)`, () => {
    for (const [q, slug] of [
      ['ging', 'gehen'],
      ['Frauen', 'die-frau'],
      ['besser', 'gut'],
      ['fängt an', 'anfangen'],
      ['fängt … an', 'anfangen'],
      ['anzufangen', 'anfangen'],
      ['der / die / das', 'der-die-das'],
      ['ein / eine', 'ein-eine'],
      ['alle / alles', 'alle-alles'],
      ['kein / keine', 'kein-keine'],
    ] as const) {
      test(`${q} finds ${slug} first`, async ({ page }) => {
        await search(page, locale, q)

        await expect(results(page).first()).toHaveAttribute('data-testid', `search-word-${slug}`)
      })
    }

    test('an English term finds its words', async ({ page }) => {
      await search(page, locale, 'begin')
      await expect(page.getByTestId('search-word-anfangen')).toBeVisible()

      await search(page, locale, 'WOMAN')
      await expect(results(page).first()).toHaveAttribute('data-testid', 'search-word-die-frau')
    })

    test('an ambiguous form lists every word it belongs to', async ({ page }) => {
      await search(page, locale, 'sein')

      await expect(results(page).nth(0)).toHaveAttribute('data-testid', 'search-word-sein')
      await expect(results(page).nth(1)).toHaveAttribute('data-testid', 'search-word-sein-article-determiner')
    })
  })
}

test('the result opens the word page', async ({ page }) => {
  await search(page, 'en', 'ging')
  await page.getByTestId('search-word-gehen').getByRole('link', { name: 'gehen' }).click()

  await expect(page).toHaveURL(/\/en\/words\/gehen$/)
})
