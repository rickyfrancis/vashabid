import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Of the seed's 88 false friends only also is linked to a word with a page (#225).

test('the word page warns about a false friend and links to the false friends page', async ({ page }) => {
  await page.goto('/en/words/also')

  const meaning = page.getByRole('region', { name: 'Meaning and use' })
  const note = meaning.getByRole('note', { name: 'False friend' })
  await expect(note.getByTestId('word-false-friend-entry')).toHaveText(
    'also means “thus; therefore; so”, not “also”. In German, “also” is auch.',
  )
  await expect(note.locator('[lang="de"]')).toHaveText(['also', 'auch'])

  const link = note.getByRole('link', { name: 'All false friends' })
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await link.click()
  await expect(page).toHaveURL('/en/false-friends')
})

test('a word that is no false friend shows no note', async ({ page }) => {
  await page.goto('/en/words/schoen')

  await expect(page.getByRole('heading', { level: 2, name: 'Meaning and use' })).toBeVisible()
  await expect(page.getByTestId('word-false-friend-entry')).toHaveCount(0)
})

test('in Bangla', async ({ page }) => {
  await page.goto('/bn/words/also')

  const note = page.getByRole('note', { name: 'ভুয়া বন্ধু (False friend)' })
  await expect(note).toContainText('also শব্দের অর্থ “thus; therefore; so”, “also” নয়। জার্মানে “also” হলো auch।')
  await expect(note.getByRole('link', { name: 'সব false friend দেখুন' })).toBeVisible()
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits a 360 px screen without axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ height: 800, width: 360 })
    await page.goto('/en/words/also')
    await expect(page.getByRole('note', { name: 'False friend' })).toBeVisible()

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const { violations } = await new AxeBuilder({ page }).include('[role="note"]').analyze()
    expect(violations).toEqual([])
  })
}
