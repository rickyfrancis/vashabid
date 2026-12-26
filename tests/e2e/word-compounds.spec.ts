import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// die Frau is a seed fixture word with compounds it ends (Hausfrau) and starts
// (Frauenarzt, linking letters en).

test('the compounds are grouped by where the word stands, with the linking letters', async ({ page }) => {
  await page.goto('/en/words/die-frau')
  const compounds = page.getByRole('main').getByRole('region', { name: 'Compounds' })

  const end = compounds.getByRole('list', { name: 'Ending in Frau' })
  await expect(end.getByRole('listitem').filter({ hasText: 'Hausfrau' })).toHaveText('Hausfrau')
  await expect(end).not.toContainText('Frauenarzt')
  await expect(compounds.getByText('Compound nouns that end in it usually take its gender and plural.')).toBeVisible()

  const start = compounds.getByRole('list', { name: 'Starting with Frau' })
  await expect(start.getByRole('listitem').filter({ hasText: 'Frauenarzt' })).toHaveText(
    'Frauenarzt · linking letters -en-',
  )
  await expect(compounds.getByRole('heading', { level: 3 })).toHaveText(['Ending in Frau', 'Starting with Frau'])
})

test('the compound groups fit a 360 px screen and have no axe violations, light and dark', async ({ page }) => {
  await page.setViewportSize({ height: 800, width: 360 })
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    for (const locale of ['en', 'bn']) {
      await page.goto(`/${locale}/words/die-frau`)
      await expect(page.getByRole('main').locator('section[aria-labelledby="word-compounds-title"]')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
      const results = await new AxeBuilder({ page }).include('section[aria-labelledby="word-compounds-title"]').analyze()
      expect(results.violations).toEqual([])
    }
  }
})
