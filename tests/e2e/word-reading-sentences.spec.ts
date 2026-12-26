import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// The seed fixture's reading sentences (batches 1 and 10): `Ihnen` is in three
// of batch 1 and one of batch 10, `an` in one of each, `nein` in none.

const section = (page: Page) => page.getByRole('region', { name: 'In the reading sentences' })

test('a word page shows three reading sentences that contain its word, earliest batch first', async ({ page }) => {
  await page.goto('/en/words/ihnen')

  const sentences = section(page).getByRole('listitem')
  await expect(sentences).toHaveCount(3)
  // Each contains the word: the page's own word is marked where it stands, not linked.
  for (const item of await sentences.all()) await expect(item.locator('p[lang="de"] strong')).toHaveText(/^ihnen$/i)
  await expect(sentences.first().locator('p[lang="de"]')).toHaveText(
    'Ich habe ihnen gesagt, dass sie das nicht tun sollen.',
  )
  await expect(sentences.first()).toContainText("I've told them not to do that.")

  // A recording with its credit, where the sentence has one.
  const recorded = sentences.nth(2)
  await expect(recorded.locator('audio')).toHaveAttribute('src', 'https://tatoeba.org/audio/download/717887')
  await expect(recorded.getByTestId('recording-credit')).toContainText('driini')
  await expect(section(page).locator('audio')).toHaveCount(1)

  await sentences.first().getByRole('link', { name: 'Reading after batch 1' }).click()
  await expect(page).toHaveURL(/\/en\/batches\/1\/reading$/)
  await expect(page.getByTestId('reading-sentences')).toContainText(
    'Ich habe ihnen gesagt, dass sie das nicht tun sollen.',
  )
})

test('a sentence among the examples is not repeated, and the section comes right after them', async ({ page }) => {
  // Batch 1's sentence with `an` is one of the word's examples; batch 10's is not.
  await page.goto('/en/words/an')

  await expect(page.getByRole('region', { name: 'German examples' })).toContainText('Wenn es an mir wäre')
  const sentences = section(page).getByRole('listitem')
  await expect(sentences).toHaveCount(1)
  await expect(sentences.locator('p[lang="de"]')).toHaveText('An seinem Geburtstag feiern wir immer.')
  await expect(sentences.getByRole('link', { name: 'Reading after batch 10' })).toHaveAttribute(
    'href',
    '/en/batches/10/reading',
  )
  const headings = await page.locator('article h2').allTextContents()
  const before = headings.includes('Seen in the news') ? 'Seen in the news' : 'German examples'
  expect(headings[headings.indexOf('In the reading sentences') - 1]).toBe(before)
})

test('a word in no reading sentence has no section', async ({ page }) => {
  await page.goto('/en/words/nein')

  await expect(page.getByRole('heading', { level: 1, name: 'nein' })).toBeVisible()
  await expect(section(page)).toHaveCount(0)
})

test('with comprehensible input on, the sentences say how they read', async ({ context, page }) => {
  // The learning options cookie (#35): comprehensible input only, current batch 3.
  await context.addCookies([{ name: 'vashabid_learning_options', url: 'http://localhost', value: '01000.3' }])
  await page.goto('/en/words/ihnen')

  // Said once on the page, under the examples.
  await expect(page.getByTestId('comprehensible-input-note')).toHaveCount(1)
  await expect(section(page).getByTestId('comprehension')).toHaveCount(3)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`at 360 px in ${colorScheme}, the section in Bangla fits, has 44 px targets and no accessibility violations`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ height: 800, width: 360 })
    await page.goto('/bn/words/ihnen')

    const bangla = page.getByRole('region', { name: 'পড়ার বাক্যে' })
    await expect(bangla.getByRole('listitem')).toHaveCount(3)
    await expect(bangla.locator('p[lang="de"]')).toHaveCount(3)
    const link = bangla.getByRole('link', { name: 'ব্যাচ 1-এর পরে পড়া' }).first()
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect((await bangla.locator('audio').boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await link.focus()
    await expect(link).toBeFocused()

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    const { violations } = await new AxeBuilder({ page })
      .include('section[aria-labelledby="word-reading-sentences-title"]')
      .analyze()
    expect(violations).toEqual([])
  })
}
