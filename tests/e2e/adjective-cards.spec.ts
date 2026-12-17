import { expect, test, type Page } from '@playwright/test'

// Pattern cards about adjective endings (#95). In the seed fixture the
// learner's three masculine nouns have no collocation with an adjective of
// theirs, so they are asked with gut or schön, which suit most nouns. They fit
// the twelve masculine and plural article patterns, which come first; the
// adjective's nominative waits for nothing and follows in the same session.

const PASSWORD = 'a-long-enough-password'
const ARTICLE_CARDS = 12
/** The nominative after der, ein and without an article, masculine and plural. */
const ADJECTIVE_CARDS = 6

async function startWithAdjectiveCards(page: Page, locale: 'bn' | 'en') {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Adjective Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(`adjectives-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
  for (const slug of ['der-mann', 'der-moment', 'der-angsthase']) {
    await page.goto(`/en/words/${slug}`)
    await page.getByRole('button', { name: 'I know this word' }).click()
    await expect(page.getByTestId('vocabulary-status')).toHaveText('You know this word')
  }
  await page.goto('/en/settings')
  await page.getByRole('checkbox', { name: /^Batch path/ }).uncheck()
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('40')
  await page.getByRole('checkbox', { name: /Form cards/ }).check()
  await page.getByRole('spinbutton', { name: 'New form cards a day' }).fill('50')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto(`/${locale}/review`)
  // What the server sends, read on its way: the browser may drop a response's body before a test reads it.
  let sent = ''
  await page.route(`**/${locale}/review`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const response = await route.fetch()
    const body = await response.text()
    sent ||= body
    await route.fulfill({ body, response })
  })
  await page.getByRole('button', { name: locale === 'en' ? 'Start review' : 'রিভিউ শুরু করুন' }).click()
  // The article patterns: each left empty, which is recorded as again.
  const card = page.getByTestId('review-card')
  for (let at = 1; at <= ARTICLE_CARDS; at += 1) {
    await expect(card.getByText(locale === 'en' ? `Card ${at} of ${ARTICLE_CARDS + ADJECTIVE_CARDS}` : /./).first()).toBeVisible()
    await expect(page.getByRole('textbox')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('review-answer')).toBeVisible()
    await page.keyboard.press('Space')
  }
  await page.unroute(`**/${locale}/review`)
  return sent
}

/** The question as shown, its gap's name for screen readers left out. */
async function phrase(page: Page, gapName: string) {
  const text = (await page.getByTestId('pattern-question').textContent()) ?? ''
  return text.replace(gapName, '').replace(/\s+/g, ' ').trim()
}

test('adjective cards in English: one right, one wrong; the log names the noun and the adjective', async ({ page }) => {
  const sent = await startWithAdjectiveCards(page, 'en')
  // The questions, not the answers; the page's own texts name mit einer guten Frau as the example of the option.
  expect(sent).toContain('"adjective":')
  expect(/.{60}\b(gute|guter|guten|schöne|schöner|schönen)\b.{60}/.exec(sent.replaceAll('einer guten Frau', ''))?.[0] ?? null).toBeNull()

  const card = page.getByTestId('review-card')
  await expect(card).toContainText('Which form of the adjective?')
  await expect(card).toContainText('Nominativ, after the definite article')
  const question = /^das ist der ___ (Mann|Moment|Angsthase) \((gut|schön)\)$/.exec(await phrase(page, 'gap'))!
  expect(question).not.toBeNull()
  const [, noun, adjective] = question
  await page.getByRole('textbox', { name: 'Adjective' }).fill(`${adjective}e`)
  await page.keyboard.press('Enter')
  const answer = page.getByTestId('review-answer')
  await expect(answer).toContainText('That is right')
  await expect(answer.getByRole('link', { name: adjective })).toHaveAttribute('href', `/en/words/${adjective === 'gut' ? 'gut' : 'schoen'}`)
  await expect(answer.getByRole('link', { name: `der ${noun}` })).toBeVisible()
  await page.getByRole('button', { name: 'Good' }).click()

  await expect(card.getByText(`Card ${ARTICLE_CARDS + 2} of ${ARTICLE_CARDS + ADJECTIVE_CARDS}`)).toBeVisible()
  await expect(card).toContainText('Nominativ plural, after the definite article')
  const plural = (await phrase(page, 'gap')).match(/\((gut|schön)\)/)![1]
  await page.getByRole('textbox', { name: 'Adjective' }).fill(`${plural}e`)
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(answer).toContainText('Not right yet')
  await expect(answer.getByText(`${plural}en`, { exact: true })).toBeVisible()

  const log = (await (await page.request.get('/api/review-logs?where[learner][exists]=true&depth=1&limit=100&sort=id')).json()).docs as {
    adjective?: { lemma: string } | null
    noun: { lemma: string }
    pattern: string
    rating: string
    word?: unknown
  }[]
  expect(log).toHaveLength(ARTICLE_CARDS + 2)
  expect(log.slice(0, ARTICLE_CARDS).every((entry) => entry.adjective == null && entry.pattern.startsWith('article:'))).toBe(true)
  expect(log[ARTICLE_CARDS]).toMatchObject({ pattern: 'adjective:weak:nominative:masculine', rating: 'good' })
  expect(log[ARTICLE_CARDS + 1]).toMatchObject({ pattern: 'adjective:weak:nominative:plural', rating: 'again' })
  for (const entry of log.slice(ARTICLE_CARDS)) {
    expect(entry.adjective).not.toBeNull()
    expect(entry.noun).not.toBeNull()
    expect(entry.word ?? null).toBeNull()
  }
})

test('an adjective card in Bangla: the question and a right answer', async ({ page }) => {
  await startWithAdjectiveCards(page, 'bn')

  const card = page.getByTestId('review-card')
  await expect(card).toContainText('বিশেষণের কোন রূপ হবে?')
  await expect(card).toContainText('Nominativ, নির্দিষ্ট আর্টিকেলের পরে')
  const adjective = (await phrase(page, 'ফাঁকা')).match(/\((gut|schön)\)/)![1]
  await page.getByRole('textbox', { name: 'বিশেষণ' }).fill(`${adjective}e`)
  await page.getByRole('button', { name: 'মিলিয়ে দেখুন' }).click()
  await expect(page.getByTestId('review-answer')).toContainText('ঠিক হয়েছে')
  await page.getByRole('button', { name: 'ভালো' }).click()
})
