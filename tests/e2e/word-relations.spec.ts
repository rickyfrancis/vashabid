import { expect, test } from '@playwright/test'

// die Angst (rank 232), ängstlich (a member of its family) and der Angsthase
// (one of its compounds) are seed fixture words with their Wörter relations.

test('the word page shows the fixed preposition above the collocations', async ({ page }) => {
  await page.goto('/en/words/die-angst')

  const fixed = page.getByRole('region', { name: 'Fixed prepositions' })
  await expect(fixed.getByText('die Angst vor + Dat')).toBeVisible()
  await expect(fixed.getByText('vor + Dativ')).toBeVisible()
  await expect(fixed.getByText('fear of')).toBeVisible()
  await expect(fixed.getByText('Sie hat vor nichts Angst.')).toBeVisible()

  const collocations = page.getByRole('list', { name: 'Collocations' }).getByRole('listitem')
  await expect(collocations.first()).toBeVisible()
  // Weak collocations (furchtbare Angst) are imported but not shown.
  await expect(page.getByRole('region', { name: 'Collocations' })).not.toContainText('furchtbar')
  // haben is a fixture word: the partner links to its page.
  await expect(
    page.getByRole('region', { name: 'Collocations' }).getByRole('link', { name: 'haben', exact: true }),
  ).toHaveAttribute('href', '/en/words/haben')

  const headings = await page.getByRole('heading', { level: 2 }).allTextContents()
  expect(headings.indexOf('Fixed prepositions')).toBeLessThan(headings.indexOf('Collocations'))
})

test('family members and compounds that are list words link to their pages; the others are plain', async ({
  page,
}) => {
  await page.goto('/en/words/die-angst')

  const family = page.getByRole('region', { name: 'Word family' })
  await expect(family.getByText('verängstigen')).toBeVisible()
  await expect(family.getByRole('link', { name: 'verängstigen' })).toHaveCount(0)

  const compounds = page.getByRole('region', { name: 'Compounds' })
  await expect(compounds.getByText('Flugangst')).toBeVisible()
  await expect(compounds.getByRole('link', { name: 'Flugangst' })).toHaveCount(0)
  await compounds.getByRole('link', { name: 'Angsthase' }).click()
  await expect(page).toHaveURL(/\/en\/words\/der-angsthase$/)

  // der Angsthase is built from Angst: the part links back.
  await page
    .getByRole('region', { name: 'How the word is built' })
    .getByRole('link', { name: 'Angst', exact: true })
    .click()
  await expect(page).toHaveURL(/\/en\/words\/die-angst$/)

  await page.getByRole('region', { name: 'Word family' }).getByRole('link', { name: 'ängstlich' }).click()
  await expect(page).toHaveURL(/\/en\/words\/aengstlich$/)
})

test("Wörter's topics merge into the topic tags without duplicates", async ({ request }) => {
  const response = await request.get('/api/topic-tags?limit=200&depth=0')
  expect(response.ok()).toBe(true)
  const tags = ((await response.json()) as { docs: { name: string; slug: string }[] }).docs
  const nameKey = (name: string) =>
    name.toLocaleLowerCase('de-DE').replaceAll('&', ' und ').replace(/\s+/g, ' ').trim()

  const keys = tags.map((tag) => nameKey(tag.name))
  expect(new Set(keys).size).toBe(keys.length)
  // The hand-made Essen und Trinken took Wörter's Essen & Trinken; no second tag.
  expect(keys.filter((key) => key === 'essen und trinken')).toHaveLength(1)
  expect(tags.map((tag) => tag.name)).toContain('Gefühle & Charakter')
})

test("the word page shows the word's topics from Wörter", async ({ page }) => {
  await page.goto('/en/words/die-angst')

  await expect(page.getByRole('link', { name: 'Gefühle & Charakter' }).first()).toBeVisible()
})
