import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'

// Mostly spoken or mostly written (#227), on the seed fixture: ich is flagged
// spoken and sein neutral. The fixture has no word flagged written, and only
// the Wörter import may write measured figures, so the spec flags *der Moment*
// in the database and takes the flag back. Nothing else shows the flag.

test.describe.configure({ mode: 'serial' })

const SOURCE = 'Measured by comparing film and TV subtitles with the news.'

async function flag(slug: string, value: 'neutral' | 'written') {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI || process.env.PLAYWRIGHT_TEST_BASE_URL) {
      throw new Error('DATABASE_URL is not set: name the database of the app under test')
    }
    process.loadEnvFile('.env.local')
  }
  const db = drizzle(process.env.DATABASE_URL!)
  try {
    await db.execute(sql`UPDATE words SET measures_register_flag = ${value} WHERE slug = ${slug}`)
  } finally {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end()
  }
}

const atAGlance = (page: Page) =>
  page.locator('dl').filter({ has: page.getByText('Word type', { exact: true }) })

async function fitsTheScreen(page: Page) {
  await page.setViewportSize({ width: 360, height: 800 })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0)
}

test('a word flagged spoken says it is more common in speech, also at 360 px', async ({ page }) => {
  await page.goto('/en/words/ich')

  await expect(atAGlance(page).getByText('More common in speech')).toBeVisible()
  await expect(atAGlance(page).getByText(SOURCE)).toBeVisible()
  await fitsTheScreen(page)
})

test('a word says how common it is in speech and in writing (#272)', async ({ page }) => {
  await page.goto('/en/words/ich')

  for (const label of ['In speech (film and TV)', 'In writing (news)']) {
    await expect(atAGlance(page).locator('div').filter({ has: page.getByText(label, { exact: true }) })).toContainText('Very common')
  }
  await fitsTheScreen(page)

  await page.goto('/bn/words/ich')
  await expect(page.getByText('কথাবার্তায় (চলচ্চিত্র ও টিভি)', { exact: true })).toBeVisible()
  await fitsTheScreen(page)
})

test("a fixed preposition shows no remark about its source (#273)", async ({ page }) => {
  await page.goto('/en/words/gut')

  await expect(page.getByRole('region', { name: 'Fixed prepositions' })).toContainText('gut in + Dat')
  await expect(page.getByRole('main')).not.toContainText('Tatoeba')
})

test('the row passes the accessibility check, light and dark', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('/en/words/ich')
    await expect(atAGlance(page).getByText(SOURCE)).toBeVisible()

    const { violations } = await new AxeBuilder({ page }).include('dl').analyze()
    expect(violations.map(({ id, nodes }) => `${colorScheme}: ${id} ${nodes[0]?.target}`)).toEqual([])
  }
})

test('the line is in Bangla on the Bangla page', async ({ page }) => {
  await page.goto('/bn/words/ich')

  await expect(page.getByText('কথাবার্তায় বেশি দেখা যায়')).toBeVisible()
  await fitsTheScreen(page)
})

test('a word flagged written says it is more common in writing', async ({ page }) => {
  await flag('der-moment', 'written')
  try {
    await page.goto('/en/words/der-moment')

    await expect(atAGlance(page).getByText('More common in writing')).toBeVisible()
    await expect(atAGlance(page).getByText(SOURCE)).toBeVisible()
    await fitsTheScreen(page)
  } finally {
    await flag('der-moment', 'neutral')
  }
})

test('a neutral word shows neither line', async ({ page }) => {
  await page.goto('/en/words/sein')

  await expect(atAGlance(page)).toBeVisible()
  await expect(page.getByText(/More common in (speech|writing)/)).toHaveCount(0)
})
