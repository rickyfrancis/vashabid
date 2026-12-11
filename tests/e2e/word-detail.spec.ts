import { expect, test } from '@playwright/test'

// The words are the seed fixture: batch 1 of Wörter. They carry identity
// fields, meanings, forms and examples (word-examples.spec.ts); no Bangla or related words yet.

test('English word detail renders an imported word with its rank, batch and CEFR level', async ({
  page,
}) => {
  const response = await page.goto('/en/words/der-mann')

  expect(response?.ok()).toBe(true)
  await expect(page).toHaveTitle('der Mann — German word | Vashabid')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('derMann')
  const englishTerms = page.getByRole('list', { exact: true, name: 'Meanings' })
  await expect(englishTerms.getByText('man', { exact: true })).toBeVisible()
  await expect(englishTerms.getByText('husband', { exact: true })).toBeVisible()

  const facts = page.getByRole('heading', { name: 'At a glance' }).locator('..')
  await expect(facts.getByText('Rank')).toBeVisible()
  await expect(facts.locator('dd').filter({ hasText: /^81$/ })).toBeVisible()
  await expect(facts.getByText('Batch')).toBeVisible()
  await expect(page.getByTestId('word-detail-der-mann').getByText('A1').first()).toBeVisible()
  await expect(page.getByTitle('Estimated CEFR level')).toHaveCount(0)
  // Its pronunciation recording (#28) plays in a plain audio element.
  await expect(page.getByLabel('Pronunciation of der Mann')).toHaveAttribute(
    'src',
    'https://upload.wikimedia.org/wikipedia/commons/transcoded/4/46/De-Mann.ogg/De-Mann.ogg.mp3',
  )
})

test('a word without English terms opens with its identity and an empty meaning state', async ({
  page,
}) => {
  const response = await page.goto('/en/words/das-okay')

  expect(response?.ok()).toBe(true)
  await expect(page).toHaveTitle('das Okay — German word | Vashabid')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('dasOkay')
  await expect(page.getByText('No English meaning for this word yet.')).toBeVisible()
  await expect(page.getByRole('list', { exact: true, name: 'Meanings' })).toHaveCount(0)
  const facts = page.getByRole('heading', { name: 'At a glance' }).locator('..')
  await expect(facts.locator('dd').filter({ hasText: /^529$/ })).toBeVisible()
  await expect(facts.locator('dd').filter({ hasText: /^6$/ })).toBeVisible()

  await page.goto('/bn/words/das-okay')
  await expect(page.getByText('এই শব্দের এখনও কোনো ইংরেজি অর্থ নেই।')).toBeVisible()
})

test('an estimated CEFR level is marked discreetly', async ({ page }) => {
  await page.goto('/en/words/ihr')

  await expect(page.getByTitle('Estimated CEFR level')).toBeVisible()
  await expect(page.getByTitle('Estimated CEFR level')).toHaveText('est.')
})

test('Bangla detail uses localized UI and falls back to English meanings', async ({
  page,
}) => {
  const response = await page.goto('/bn/words/der-mann')

  expect(response?.ok()).toBe(true)
  await expect(page).toHaveTitle('der Mann — জার্মান শব্দ | ভাষাবিদ')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
  await expect(page.getByText('শব্দভাণ্ডারের ডেস্ক থেকে')).toBeVisible()
  await expect(page.getByRole('list', { exact: true, name: 'অর্থসমূহ' }).getByText('man', { exact: true })).toBeVisible()
  await expect(
    page.getByText(
      'এই অংশের বাংলা সহায়তা এখনও পাওয়া যায়নি, তাই ইংরেজি দেখানো হচ্ছে।',
    ).first(),
  ).toBeVisible()
  await expect(page.getByText('র‍্যাঙ্ক', { exact: true })).toBeVisible()
})

test('combined support mode shows English and notes the missing Bangla', async ({
  page,
}) => {
  await page.goto('/en/words/machen')
  await page
    .getByRole('group', { name: 'Learning support' })
    .getByText('English + বাংলা', { exact: true })
    .click()

  const detail = page.getByTestId('word-detail-machen')
  await expect(detail.getByText('make', { exact: true }).first()).toBeVisible()
  await expect(
    detail
      .getByText(
        'Bangla guidance is not available for this section, so English is shown instead.',
      )
      .first(),
  ).toBeVisible()
})

test('unknown words render the localized not-found state', async ({ page }) => {
  await page.goto('/en/words/not-a-real-word')

  await expect(page).toHaveURL('/en/words/not-a-real-word')
  await expect(page.getByText('Page not found')).toBeVisible()
})

test('detail layout remains usable on mobile and in dark mode', async ({
  page,
}) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/bn/words/der-mann')

  await expect(page.getByTestId('word-detail-der-mann')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)

  const layout = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const backLink = document.querySelector('main a')
    return {
      colorScheme: root.colorScheme,
      hasOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      linkHeight: backLink?.getBoundingClientRect().height ?? 0,
    }
  })

  expect(layout.colorScheme).toBe('dark')
  expect(layout.hasOverflow).toBe(false)
  expect(layout.linkHeight).toBeGreaterThanOrEqual(44)
})
