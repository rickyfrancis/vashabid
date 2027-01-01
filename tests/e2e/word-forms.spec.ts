import { expect, test } from '@playwright/test'

// Noun, adjective and preposition forms and the gender rules (#20), on the
// seed fixture: batch 1 plus die Frau, das Mädchen and der Moment.

test('die Frau shows all four cases in both numbers and that no ending rule predicts its gender', async ({
  page,
}) => {
  const response = await page.goto('/en/words/die-frau')

  expect(response?.ok()).toBe(true)
  const cases = page.getByRole('table', { name: 'Cases' })
  await expect(cases.getByRole('row')).toHaveText([
    'CaseSingularPlural',
    'Nominativdie Fraudie Frauen',
    'Akkusativdie Fraudie Frauen',
    'Dativder Frauden Frauen',
    'Genitivder Frauder Frauen',
  ])
  await expect(page.getByTestId('noun-gender-rule')).toHaveText(
    /No ending rule predicts the gender of this noun/,
  )
  await page.getByRole('link', { name: 'All gender rules' }).click()
  await expect(page).toHaveURL(/\/en\/gender-rules$/)
})

test('das Mädchen links to the -chen gender rule it follows; der Moment is an exception to -ment', async ({
  page,
}) => {
  await page.goto('/en/words/das-maedchen')
  await expect(page.getByTestId('noun-gender-rule')).toHaveText(
    /Nouns ending in -chen are das \(97% of them\)\./,
  )
  await page.getByTestId('noun-gender-rule').getByRole('link', { name: '-chen' }).click()
  await expect(page).toHaveURL(/\/en\/gender-rules#rule-chen$/)
  await expect(page.locator('#rule-chen')).toBeVisible()

  await page.goto('/en/words/der-moment')
  await expect(page.getByTestId('noun-gender-rule')).toHaveText(
    /Exception: nouns ending in -ment are usually das, but Moment is der\./,
  )
})

test('der Angsthase links to the weaker ending it is an exception to (#280)', async ({ page }) => {
  await page.goto('/en/words/der-angsthase')
  await expect(page.getByTestId('noun-gender-rule')).toHaveText(
    /Careful: 75% of our nouns ending in -e are die, but Angsthase is der\./,
  )
  await page.getByTestId('noun-gender-rule').getByRole('link', { name: '-e' }).click()
  await expect(page).toHaveURL(/\/en\/gender-rules#rule-e$/)

  const section = page.getByRole('region', { name: 'Often, but not always' })
  await expect(section.getByRole('article')).toHaveCount(10)
  await expect(section.getByRole('heading', { name: '-e → die' })).toBeVisible()

  await page.setViewportSize({ height: 800, width: 360 })
  for (const path of ['/en/gender-rules', '/bn/gender-rules', '/bn/words/der-angsthase']) {
    await page.goto(path)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  }
})

test('gut shows its comparative, superlative and the three declension tables', async ({ page }) => {
  await page.goto('/en/words/gut')

  const comparison = page.getByTestId('adjective-forms')
  await expect(comparison.getByText('Comparative').locator('..')).toContainText('besser')
  await expect(comparison.getByText('Superlative').locator('..')).toContainText('am besten')
  for (const name of [
    'Strong declension (no article)',
    'Weak declension (after der, die, das)',
    'Mixed declension (after ein, kein, mein)',
  ]) {
    await expect(page.getByRole('table', { name })).toBeVisible()
  }
  await expect(
    page.getByRole('table', { name: 'Strong declension (no article)' }).getByRole('row').nth(1),
  ).toHaveText('Nominativgutergutegutesgute')
})

test('mit shows the case it takes; im shows what it contracts', async ({ page }) => {
  await page.goto('/en/words/mit')
  await expect(page.getByTestId('preposition-forms')).toContainText('Takes the Dativ')

  await page.goto('/en/words/im')
  await expect(page.getByTestId('contraction')).toContainText('im = in dem')
  await expect(page.getByTestId('preposition-forms')).toContainText('Takes the Dativ')
})

test("the gender rules overview lists Wörter's rules, in English and Bangla", async ({ page }) => {
  const response = await page.goto('/en/gender-rules')

  expect(response?.ok()).toBe(true)
  await expect(page).toHaveTitle('Gender rules — German noun endings | Vashabid')
  await expect(page.getByRole('heading', { level: 1, name: 'Gender rules' })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(40)
  await expect(page.getByRole('article').first()).toHaveAttribute('id', 'rule-ung')
  await expect(page.locator('#rule-ung').getByRole('heading', { name: '-ung → die' })).toBeVisible()

  await page.goto('/bn/gender-rules')
  await expect(page.getByRole('heading', { level: 1, name: 'লিঙ্গের নিয়ম' })).toBeVisible()
})

test('the public gender rules API hides the import bookkeeping and refuses anonymous writes', async ({
  request,
}) => {
  const response = await request.get('/api/gender-rules?limit=100')
  expect(response.ok()).toBe(true)
  const { docs } = (await response.json()) as { docs: Record<string, unknown>[] }
  expect(docs).toHaveLength(30)
  expect(docs[0]).toMatchObject({ ending: expect.any(String), reliability: expect.any(Number) })
  for (const hidden of ['importFingerprint', 'edited', 'openImportConflict', 'archivedByImport']) {
    expect(docs[0]).not.toHaveProperty(hidden)
  }

  const write = await request.post('/api/gender-rules', {
    data: { article: 'die', ending: '-heit' },
  })
  expect(write.status()).toBe(403)
})
