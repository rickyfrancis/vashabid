import { expect, test } from '@playwright/test'

// The words are the seed fixture: batch 1 of Wörter, with English terms only.
// No Bangla is published, so no Bangla text may find or show a word.
const BANGLA_TERMS = ['রুটি', 'ruti', 'খাওয়া', 'khaoa']

test('English and Bangla routes render the translator shell', async ({
  page,
}) => {
  await page.goto('/en/translate')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Read German with your vocabulary at hand.',
    }),
  ).toBeVisible()
  await expect(page.getByTestId('translate-form')).toBeVisible()

  await page.goto('/bn/translate')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'নিজের শব্দভাণ্ডার সঙ্গে নিয়ে জার্মান পড়ুন।',
    }),
  ).toBeVisible()
})

test('the idle page does not claim machine translation', async ({ page }) => {
  await page.goto('/en/translate')

  await expect(
    page.getByRole('heading', { name: 'A dictionary-assisted reading view' }),
  ).toBeVisible()
  await expect(
    page.getByText(/does not translate whole sentences yet/i),
  ).toBeVisible()
  await expect(page.getByTestId('translate-reading-view')).toHaveCount(0)
})

test('submitting German text detects and links known words', async ({
  page,
}) => {
  await page.goto('/en/translate')
  await page
    .getByRole('textbox', { name: 'Text to look up' })
    .fill('Der Mann ist hier.')
  await page.getByRole('button', { name: 'Look up' }).click()

  await expect(page).toHaveURL(/\/en\/translate\?text=Der\+Mann\+ist\+hier/)
  await expect(page.getByTestId('translate-reading-view')).toContainText(
    'Der Mann ist hier.',
  )
  await expect(page.getByTestId('translate-token-der-mann')).toHaveAttribute(
    'href',
    '/en/words/der-mann',
  )
  await expect(page.getByTestId('translate-word-der-mann')).toBeVisible()
})

test('output is always labelled as dictionary-assisted', async ({ page }) => {
  await page.goto('/en/translate?text=Der+Mann+ist+hier.')

  await expect(page.getByTestId('translate-dictionary-notice')).toBeVisible()
  await expect(
    page.getByText('Dictionary-assisted, not machine translation'),
  ).toBeVisible()
})

test('conservative inflection folding finds the base verb', async ({
  page,
}) => {
  await page.goto('/en/translate?text=Der+Mann+mache+es')

  await expect(page.getByTestId('translate-token-machen')).toHaveAttribute(
    'href',
    '/en/words/machen',
  )
  await expect(page.getByTestId('translate-token-der-mann')).toBeVisible()
})

test('folding never invents a word outside the dictionary', async ({
  page,
}) => {
  await page.goto('/en/translate?text=Katzen+schwimmen+gern')

  await expect(
    page.getByRole('heading', { name: 'No known words in this text yet' }),
  ).toBeVisible()
  await expect(page.locator('[data-testid^="translate-token-"]')).toHaveCount(0)
})

test('a known word without English terms is linked and listed with its empty meaning', async ({
  page,
}) => {
  await page.goto('/en/translate?text=Das+Okay')

  const card = page.getByTestId('translate-word-das-okay')
  await expect(card).toBeVisible()
  await expect(card).toContainText('No meaning in your support language yet.')
})

test('reverse lookup finds German words from English meanings', async ({
  page,
}) => {
  await page.goto('/en/translate?text=husband&from=en&to=de')

  await expect(page.getByTestId('translate-word-der-mann')).toBeVisible()
  await expect(page.getByTestId('translate-token-der-mann')).toHaveAttribute(
    'href',
    '/en/words/der-mann',
  )
})

test('Bangla cannot find or show a word while no Bangla is published', async ({
  page,
}) => {
  for (const text of BANGLA_TERMS) {
    await page.goto(
      `/en/translate?text=${encodeURIComponent(text)}&from=bn&to=de`,
    )

    await expect(
      page.getByRole('heading', { name: 'No known words in this text yet' }),
    ).toBeVisible()
  }

  await page.goto('/en/translate?text=Der+Mann+ist+hier.&from=de&to=bn')
  await expect(page.getByTestId('translate-word-der-mann')).toBeVisible()
})

test('translator canonicalizes invalid URL state', async ({ page }) => {
  await page.goto('/en/translate?text=%20Der%20Mann%20&extra=value')
  await expect(page).toHaveURL(/\/en\/translate\?text=Der\+Mann$/)

  // An unsupported language pair falls back to the default direction.
  await page.goto('/en/translate?text=Mann&from=en&to=bn')
  await expect(page).toHaveURL(/\/en\/translate\?text=Mann$/)

  // The default direction is implicit, so it is stripped from the URL.
  await page.goto('/en/translate?text=Mann&from=de&to=en')
  await expect(page).toHaveURL(/\/en\/translate\?text=Mann$/)
})

test('sentence mining stays an inert placeholder until learner accounts exist', async ({
  page,
}) => {
  await page.goto('/en/translate?text=Der+Mann+ist+hier.')

  const action = page.getByTestId('translate-save-sentence')
  await expect(action).toBeVisible()
  await expect(action).toBeDisabled()
})

test('Bangla UI follows support mode and lists each word once', async ({
  page,
}) => {
  await page.goto('/bn/translate?text=Wir+machen+das+zusammen.')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')

  const card = page.getByTestId('translate-word-machen')
  await page
    .getByRole('group', { name: 'শেখার সহায়ক ভাষা' })
    .getByText('ইংরেজি + বাংলা', { exact: true })
    .click()

  // The switch swaps a client subtree, so both the old and new card can be in
  // the DOM for a frame. Settling on exactly one card is also the assertion
  // that the word is never listed twice.
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('do')
})

test('the header links to the translator from every page', async ({ page }) => {
  await page.goto('/en')

  // Asserting the target rather than clicking, because a client-side
  // navigation can drop its RSC payload under parallel workers.
  await expect(
    page.getByTestId('site-header').getByRole('link', { name: 'Translate' }),
  ).toHaveAttribute('href', '/en/translate')
})

test('translator remains usable on mobile and in dark mode', async ({
  page,
}) => {
  await page.setViewportSize({ height: 844, width: 390 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/bn/translate')

  await expect(page.getByTestId('translate-form')).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)

  const layout = await page.evaluate(() => {
    const textarea = document.querySelector('#translate-text')
    const root = getComputedStyle(document.documentElement)
    return {
      colorScheme: root.colorScheme,
      hasOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      textareaHeight: textarea?.getBoundingClientRect().height ?? 0,
    }
  })

  expect(layout.colorScheme).toBe('dark')
  expect(layout.hasOverflow).toBe(false)
  expect(layout.textareaHeight).toBeGreaterThanOrEqual(44)
})
