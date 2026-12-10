import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// Retired words (#41). A Wörter import that archives a word marks the
// learners' entries for it retired; that marking is covered by the import's
// integration test. Here an admin plays the import: it archives two words a
// learner has reviewed and marks the learner's entries retired. Fresh words
// are made for each run, so no other spec loses a word.

const PASSWORD = 'a-long-enough-password'
const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

type Doc = { id: number; [field: string]: unknown }

async function signUpAndOnboard(page: Page) {
  const email = `retired-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Retired Words Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

async function signInAsAdmin(request: APIRequestContext) {
  expect((await request.post('/api/users/login', { data: ADMIN })).ok()).toBe(true)
}

async function createWord(request: APIRequestContext, lemma: string, wordType: string): Promise<Doc> {
  const response = await request.post('/api/words?depth=0', {
    data: {
      _status: 'published',
      cefrLevel: 'B2',
      english: { meanings: [{ meaning: `${lemma} (${wordType})` }] },
      headword: lemma,
      lemma,
      // Two words can share a lemma (and here a headword); the slug tells them apart.
      slug: `${lemma}-${wordType}`,
      wordType,
    },
  })
  expect(response.ok()).toBe(true)
  return (await response.json()).doc as Doc
}

/** What the import does when Wörter drops a word: archive it, and retire the learner's entry. */
async function retire(request: APIRequestContext, learnerId: number, word: Doc) {
  expect((await request.patch(`/api/words/${word.id}?depth=0`, { data: { lifecycleStatus: 'archived' } })).ok()).toBe(
    true,
  )
  const entries = await (
    await request.get(`/api/vocabulary?depth=0&where[learner][equals]=${learnerId}&where[word][equals]=${word.id}`)
  ).json()
  expect(entries.totalDocs).toBe(1)
  expect(
    (await request.patch(`/api/vocabulary/${entries.docs[0].id}?depth=0`, { data: { retired: true } })).ok(),
  ).toBe(true)
}

async function addFromPage(page: Page, slug: string) {
  await page.goto(`/en/words/${slug}`)
  await page.getByRole('button', { name: 'Add to my vocabulary' }).click()
  await expect(page.getByTestId('vocabulary-status')).toHaveText('In your vocabulary')
}

async function reviewEverything(page: Page) {
  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  const done = page.getByRole('heading', { name: 'Session complete' })
  while (!(await done.isVisible())) {
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Good' }).click()
    await expect(done.or(page.getByRole('button', { name: 'Show answer' }))).toBeVisible()
  }
}

const own = async (page: Page, collection: string): Promise<Doc[]> =>
  (await (await page.request.get(`/api/${collection}?depth=0&limit=100&sort=id`)).json()).docs

test("a learner's retired words: removing one and moving another keep the review log", async ({ page, request }) => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  await signInAsAdmin(request)
  // "stillx…" was an adjective and became a verb; "achx…" has no successor.
  const adjective = await createWord(request, `stillx${suffix}`, 'adjective')
  const verb = await createWord(request, `stillx${suffix}`, 'verb')
  const interjection = await createWord(request, `achx${suffix}`, 'interjection')
  try {
    await learnRetireRemoveAndMove(page, request, suffix, { adjective, interjection, verb })
  } finally {
    // The words of this run leave the public catalogue, whose count other specs check.
    for (const word of [adjective, verb, interjection]) {
      await request.patch(`/api/words/${word.id}?depth=0`, { data: { lifecycleStatus: 'archived' } })
    }
  }
})

async function learnRetireRemoveAndMove(
  page: Page,
  request: APIRequestContext,
  suffix: string,
  { adjective, interjection, verb }: { adjective: Doc; interjection: Doc; verb: Doc },
) {
  await signUpAndOnboard(page)
  await addFromPage(page, String(adjective.slug))
  await addFromPage(page, String(interjection.slug))
  await page.goto('/en/settings')
  await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('2')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
  await reviewEverything(page)

  const learnerId = (await (await page.request.get('/api/users/me')).json()).user.id as number
  const logBefore = await own(page, 'review-logs')
  expect(logBefore.map((entry) => entry.word)).toEqual([adjective.id, interjection.id])

  await retire(request, learnerId, adjective)
  await retire(request, learnerId, interjection)

  // The notice lists both: German marked as German, Move only where a successor can be told.
  await page.goto('/en/review')
  const notice = page.getByRole('region', { name: 'Retired words' })
  await expect(notice).toBeVisible()
  await expect(notice.getByRole('listitem')).toHaveCount(2)
  const achItem = notice.getByRole('listitem').filter({ hasText: `achx${suffix}` })
  const stillItem = notice.getByRole('listitem').filter({ hasText: `stillx${suffix}` })
  await expect(achItem.locator('strong')).toHaveAttribute('lang', 'de')
  await expect(achItem.getByRole('button', { name: /^Move to/ })).toHaveCount(0)
  await expect(stillItem.getByRole('button', { name: `Move to stillx${suffix}` })).toBeVisible()
  // Retired words' cards no longer come up.
  await expect(page.getByText(/Nothing to review right now|No cards due/)).toBeVisible()

  // Remove: the word leaves the vocabulary; its card and the review log stay.
  await achItem.getByRole('button', { name: 'Remove' }).click()
  await expect(notice.getByRole('status')).toHaveText(`achx${suffix} was removed from your vocabulary.`)
  await page.reload()
  await expect(notice.getByRole('listitem')).toHaveCount(1)
  expect((await own(page, 'vocabulary')).some((entry) => entry.word === interjection.id)).toBe(false)
  expect((await own(page, 'review-cards')).some((card) => card.word === interjection.id)).toBe(true)

  // Move: the cards go to the verb, which enters the vocabulary as the adjective was.
  await stillItem.getByRole('button', { name: `Move to stillx${suffix}` }).click()
  await expect(notice.getByRole('status')).toHaveText(
    `Your cards for stillx${suffix} now review stillx${suffix}.`,
  )
  await page.reload()
  await expect(page.getByRole('region', { name: 'Retired words' })).toHaveCount(0)
  const vocabulary = await own(page, 'vocabulary')
  expect(vocabulary.find((entry) => entry.word === verb.id)).toMatchObject({
    addedHow: 'added-from-page',
    known: false,
    retired: false,
  })
  expect(vocabulary.some((entry) => entry.word === adjective.id)).toBe(false)
  const movedCard = (await own(page, 'review-cards')).find((card) => card.id === logBefore[0].card)
  expect(movedCard).toMatchObject({ cardType: 'meaning', reps: 1, word: verb.id })

  // The review log is whole and still says which word each answer was for.
  const logAfter = await own(page, 'review-logs')
  expect(logAfter).toEqual(logBefore)
}
