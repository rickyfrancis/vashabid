import { expect, test, type Page } from '@playwright/test'

import { keepFirstAnswer } from './support/sent'

// Pattern cards (#94). The seed fixture has three masculine nouns with their
// cases, Mann, Moment and Angsthase. The learner knows all three, so with two
// slots a day the first two patterns that they fit get a card: the definite
// accusative, masculine and plural.

const PASSWORD = 'a-long-enough-password'

/** Each noun as the question shows it, and its definite accusative, one form each in Wörter. */
const singular: Record<string, string> = { 'der Angsthase': 'den Angsthasen', 'der Mann': 'den Mann', 'der Moment': 'den Moment' }
const plural: Record<string, string> = { 'die Angsthasen': 'die Angsthasen', 'die Männer': 'die Männer', 'die Momente': 'die Momente' }

type Doc = { id: number; [field: string]: unknown }

const own = async (page: Page, query: string): Promise<Doc[]> =>
  (await (await page.request.get(`/api/${query}&depth=0&limit=100&sort=id`)).json()).docs

async function signUpWithThreeNouns(page: Page) {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Pattern Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(`patterns-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`)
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
}

/** The noun the question shows with its nominative article: one of these. */
async function nounAsked(page: Page, nouns: Record<string, string>): Promise<string> {
  const question = await page.getByTestId('pattern-question').textContent()
  const noun = /\((.+)\)/.exec(question ?? '')?.[1] ?? ''
  expect(Object.keys(nouns)).toContain(noun)
  return noun
}

test('pattern cards in English: one answered wrong, one right; both in the log, none about a word', async ({ page }) => {
  test.slow()
  await signUpWithThreeNouns(page)
  await page.goto('/en/settings')
  await page.getByRole('checkbox', { name: /^Batch path/ }).uncheck()
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('4')
  await page.getByRole('checkbox', { name: /Form cards/ }).check()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto('/en/review')
  await expect(page.getByTestId('review-preview')).toHaveText('No cards due · no new words today · 2 new form cards today')
  const sent = await keepFirstAnswer(page, '/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()

  // The definite article first. What the server sent has the question, not the answer.
  const card = page.getByTestId('review-card')
  await expect(card.getByText('Card 1 of 2')).toBeVisible()
  expect(sent()).toMatch(/"noun":"der (Mann|Moment|Angsthase)"/)
  expect(sent()).not.toMatch(/\bden (Mann|Moment|Angsthasen)/)
  await expect(card).toContainText('Akkusativ, definite article (der/die/das)')
  const first = await nounAsked(page, singular)
  const field = page.getByRole('textbox', { name: 'Article and noun' })
  await expect(field).toBeFocused()
  await page.keyboard.type(first)
  await page.keyboard.press('Enter')
  const answer = page.getByTestId('review-answer')
  await expect(answer).toContainText('Not right yet')
  await expect(answer.getByText(singular[first], { exact: true })).toBeVisible()
  await expect(answer).toContainText(`You wrote: ${first}`)
  await expect(page.getByRole('button', { name: 'Good' })).toHaveCount(0)
  await page.keyboard.press('Space')

  await expect(card.getByText('Card 2 of 2')).toBeVisible()
  await expect(card).toContainText('Akkusativ plural, definite article (der/die/das)')
  const second = await nounAsked(page, plural)
  await field.fill(plural[second])
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(answer).toContainText('That is right')
  await page.getByRole('button', { name: 'Good' }).click()
  await expect(page.getByTestId('review-summary-ratings')).toHaveText('Again 1 · Hard 0 · Good 1 · Easy 0')

  const cards = await own(page, 'review-cards?where[learner][exists]=true')
  expect(cards.map(({ cardType, pattern, word }) => [cardType, pattern, word ?? null])).toEqual([
    ['pattern', 'article:accusative:definite:masculine', null],
    ['pattern', 'article:accusative:definite:plural', null],
  ])
  const log = await own(page, 'review-logs?where[learner][exists]=true')
  expect(log.map(({ noun, pattern, rating, word }) => [pattern, rating, noun, word ?? null])).toEqual([
    ['article:accusative:definite:masculine', 'again', cards[0].noun, null],
    ['article:accusative:definite:plural', 'good', cards[1].noun, null],
  ])

  // They count as reviews of the day, and change no word: the three nouns stay known.
  await page.goto('/en/progress')
  const reviews = page.getByRole('region', { name: 'Reviews' })
  await expect(reviews.getByTestId('progress-streak')).toHaveText('1-day streak')
  await expect(reviews.getByTestId('progress-reviews-total')).toHaveText('2 reviews in the last 30 days')

  // Off: none come up, their schedules kept.
  await page.goto('/en/settings')
  await page.getByRole('checkbox', { name: /Form cards/ }).uncheck()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
  await page.goto('/en/review')
  await expect(page.getByTestId('review-page')).toContainText('Nothing to review right now')
  expect(await own(page, 'review-cards?where[learner][exists]=true')).toEqual(cards)
})

test('pattern cards in Bangla: the option, the question and a right answer', async ({ page }) => {
  test.slow()
  await signUpWithThreeNouns(page)
  await page.goto('/bn/settings')
  await page.getByRole('checkbox', { name: /^ব্যাচ পথ/ }).uncheck()
  await page.getByRole('spinbutton', { exact: true, name: 'দৈনিক নতুন শব্দ' }).fill('2')
  await page.getByRole('checkbox', { name: /রূপের কার্ড/ }).check()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto('/bn/review')
  await page.getByRole('button', { name: 'রিভিউ শুরু করুন' }).click()
  await expect(page.getByTestId('review-card')).toContainText('Akkusativ, নির্দিষ্ট আর্টিকেল (der/die/das)')
  const noun = await nounAsked(page, singular)
  await page.getByRole('textbox', { name: 'আর্টিকেল ও বিশেষ্য' }).fill(singular[noun])
  await page.getByRole('button', { name: 'মিলিয়ে দেখুন' }).click()
  await expect(page.getByTestId('review-answer')).toContainText('ঠিক হয়েছে')
  await page.getByRole('button', { name: 'ভালো' }).click()
  await expect(page.getByTestId('review-summary')).toBeVisible()
})
