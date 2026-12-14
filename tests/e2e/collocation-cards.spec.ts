import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// Collocation cards (#88, option 2). In the seed fixture Wörter pairs
// "sein in" (217 sentences together) and "werden zu" (18), both
// verb + preposition with the dative. The learner adds the four words from
// their pages, so both pairs are in their vocabulary before a session; the
// cap of one new collocation card a day lets only the stronger through. An
// admin then plays the import retiring "in" (as #41's spec does), and the
// card is gone with it.

const PASSWORD = 'a-long-enough-password'
const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

type Doc = { id: number; [field: string]: unknown }

async function signUpAndOnboard(page: Page) {
  const email = `collocations-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Collocation Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

async function addFromPage(page: Page, slug: string) {
  await page.goto(`/en/words/${slug}`)
  await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')
}

const own = async (page: Page, query: string): Promise<Doc[]> =>
  (await (await page.request.get(`/api/${query}&depth=0&limit=100&sort=id`)).json()).docs

async function patch(request: APIRequestContext, path: string, data: Record<string, unknown>) {
  const response = await request.patch(`/api/${path}?depth=0`, { data })
  expect(response.ok(), await response.text()).toBe(true)
}

/** Answers every card of the session with Good; returns the collocation cards' prompts and answers as shown. */
async function reviewAll(page: Page): Promise<string[]> {
  const seen: string[] = []
  const card = page.getByTestId('review-card')
  await page.getByRole('button', { name: 'Start review' }).click()
  while (!(await page.getByRole('heading', { name: 'Session complete' }).isVisible())) {
    await expect(card.or(page.getByRole('heading', { name: 'Session complete' }))).toBeVisible()
    if (!(await card.isVisible())) break
    const progress = await card.getByText(/^Card \d+ of \d+$/).textContent()
    const collocation = await card.getByText('Which word fills the gap?').isVisible()
    const prompt = collocation ? await card.locator('[lang="de"]').first().textContent() : null
    await page.getByRole('button', { name: 'Show answer' }).click()
    if (collocation) {
      const answer = page.getByTestId('review-answer')
      seen.push(`${prompt} → ${await answer.locator('[lang="de"]').first().textContent()} ${await answer.locator('[lang="de"]').nth(1).textContent()}`)
    }
    await page.getByRole('button', { name: 'Good' }).click()
    await expect(card.getByText(progress ?? '')).toHaveCount(0)
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  return seen
}

test('collocation cards: a pair in the vocabulary within the daily cap, gone when one of its words retires', async ({
  page,
  request,
}) => {
  await signUpAndOnboard(page)
  await page.goto('/en/settings')
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('3')
  const cap = page.getByRole('spinbutton', { name: 'New collocation cards a day' })
  await expect(cap).toBeDisabled()
  await page.getByRole('checkbox', { name: /Collocation cards/ }).check()
  await cap.fill('1')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  for (const slug of ['sein', 'in', 'werden', 'zu']) await addFromPage(page, slug)

  // One collocation card (the cap), and two of the four words in the slots left.
  await page.goto('/en/review')
  await expect(page.getByTestId('review-preview')).toHaveText(
    'No cards due · 2 new words today · 1 new collocation card today',
  )
  expect(await reviewAll(page)).toEqual(['sein ___ → in + Dativ'])
  const collocationCards = await own(page, 'review-cards?where[cardType][equals]=collocation')
  expect(collocationCards).toHaveLength(1)

  // Days later the card is due again; then Wörter retires "in".
  expect((await request.post('/api/users/login', { data: ADMIN })).ok()).toBe(true)
  await patch(request, `review-cards/${collocationCards[0].id}`, { due: '2026-01-01T00:00:00.000Z' })
  await page.goto('/en/review')
  await expect(page.getByTestId('review-preview')).toHaveText(
    '1 card due · no new words today · no new collocation cards today',
  )

  const [inWord] = (await (await request.get('/api/words?where[slug][equals]=in&depth=0&limit=1')).json()).docs as Doc[]
  expect([collocationCards[0].word, collocationCards[0].partner]).toContain(inWord.id)
  const [inEntry] = await own(page, `vocabulary?where[word][equals]=${inWord.id}`)
  await patch(request, `vocabulary/${inEntry.id}`, { retired: true })

  await page.goto('/en/review')
  await expect(page.getByRole('region', { name: 'Retired words' })).toBeVisible()
  // "in" gives its slot of today's new words back: werden takes it.
  await expect(page.getByTestId('review-preview')).toHaveText(
    'No cards due · 1 new word today · no new collocation cards today',
  )
  expect(await reviewAll(page)).toEqual([])
})
