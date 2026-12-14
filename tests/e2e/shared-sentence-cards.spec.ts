import { expect, test, type Page } from '@playwright/test'

// Shared-sentence cards (#88, option 1). The learner knows "sein" and adds
// "Frau" and "schön" from their pages; with two new words a day those two
// are today's (words added by hand go first). The seed fixture's "Frauen
// sind schön." is then comprehensible with two words being learnt, so they
// share it: Frau's meaning card shows it with Frau gapped, and schön's
// meaning card, its sibling, stays out of the day's queue.

const PASSWORD = 'a-long-enough-password'

async function signUpAndOnboard(page: Page) {
  const email = `shared-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Shared Sentence Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

test('shared-sentence cards: the sentence on one card, its word gapped; the sibling not in the same day', async ({
  page,
}) => {
  await signUpAndOnboard(page)
  await page.goto('/en/settings')
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('2')
  await page.getByRole('checkbox', { name: /Shared-sentence cards/ }).check()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto('/en/words/sein')
  await page.getByRole('button', { name: 'I know this word' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('You know this word')
  for (const slug of ['die-frau', 'schoen']) {
    await page.goto(`/en/words/${slug}`)
    await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
    await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')
  }

  await page.goto('/en/review')
  await expect(page.getByTestId('review-preview')).toHaveText('No cards due · 2 new words today')
  await page.getByRole('button', { name: 'Start review' }).click()

  // Frau's meaning card and its gender card: schön's meaning card is left out.
  const card = page.getByTestId('review-card')
  await expect(card.getByText('Card 1 of 2')).toBeVisible()
  await expect(card.locator('[lang="de"]').first()).toHaveText('die Frau')
  const sentence = card.locator('p[lang="de"]').filter({ hasText: 'sind' })
  await expect(sentence).toContainText('___')
  await expect(sentence).not.toContainText('Frauen')
  // The other word being learnt stays, a link to its page.
  await expect(sentence.getByRole('link', { name: 'schön' })).toHaveAttribute('href', '/en/words/schoen')

  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(sentence).toHaveText('Frauen sind schön.')
  await page.getByRole('button', { name: 'Good' }).click()

  await expect(card.getByText('Card 2 of 2')).toBeVisible()
  await expect(card.getByText('Article and plural?')).toBeVisible()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await page.getByRole('button', { name: 'Good' }).click()
  await expect(page.getByText('You answered 2 cards.')).toBeVisible()

  // The same day, schön's meaning card is still left out: its sentence was shown today.
  await page.getByRole('button', { name: 'Check for more cards' }).click()
  await expect(page.getByText('You answered 0 cards.')).toBeVisible()

  // The review page counts what a session brings: schön's card, due but left out today, isn't counted.
  await page.goto('/en/review')
  await expect(page.getByText('Nothing to review right now.')).toBeVisible()
  await expect(page.getByTestId('review-preview')).toHaveCount(0)

  // Its card is still there and due, its schedule untouched.
  const words = (await (await page.request.get('/api/words?where[slug][in]=die-frau,schoen&depth=0&limit=2')).json())
    .docs as { id: number; lemma: string }[]
  const lemmaOf = new Map(words.map((word) => [word.id, word.lemma]))
  const cards = (await (await page.request.get('/api/review-cards?depth=0&limit=100')).json()).docs as {
    cardType: string
    reps: number
    word: number
  }[]
  expect(cards.map((stored) => `${lemmaOf.get(stored.word)}:${stored.cardType}:${stored.reps}`).sort()).toEqual([
    'Frau:gender-and-plural:1',
    'Frau:meaning:1',
    'schön:meaning:0',
  ])
})
