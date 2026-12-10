import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// Retired words (#41). A Wörter import that archives a word marks the
// learners' entries for it retired; that marking is covered by the import's
// integration test. Here an admin plays the import and the learner's past
// reviews, so the spec publishes nothing other specs count (the catalogue,
// batches, search): the retired words are made already archived, and the
// successor is a word of the seed fixture, *gut* (the one active word with
// that lemma). Other specs only ever see their own learners' vocabularies.

const PASSWORD = 'a-long-enough-password'
const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const REVIEWED_AT = '2026-11-01T09:00:00.000Z'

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

async function created(response: Awaited<ReturnType<APIRequestContext['post']>>): Promise<Doc> {
  expect(response.ok(), await response.text()).toBe(true)
  return (await response.json()).doc as Doc
}

/** A word Wörter dropped: archived by the import, never in the public catalogue. */
async function archivedWord(request: APIRequestContext, lemma: string, wordType: string, slug: string) {
  return created(
    await request.post('/api/words?depth=0', {
      data: {
        _status: 'published',
        cefrLevel: 'B2',
        english: { meanings: [{ meaning: `${lemma} (${wordType})` }] },
        headword: lemma,
        lemma,
        lifecycleStatus: 'archived',
        slug,
        wordType,
      },
    }),
  )
}

const schedulerState = (reps: number, due: string) => ({
  difficulty: reps === 0 ? 0 : 5,
  due,
  elapsedDays: 0,
  lapses: 0,
  lastReview: reps === 0 ? null : REVIEWED_AT,
  learningStep: 0,
  reps,
  scheduledDays: reps === 0 ? 0 : 2,
  stability: reps === 0 ? 0 : 2,
  state: reps === 0 ? 'new' : 'review',
})

/**
 * What the learner had before the word retired (a meaning card answered
 * once, with its review log entry), and what the import then did: their entry
 * is retired.
 */
async function reviewedThenRetired(request: APIRequestContext, learner: number, word: Doc) {
  await created(
    await request.post('/api/vocabulary?depth=0', {
      data: { addedAt: REVIEWED_AT, addedHow: 'added-from-page', known: false, learner, retired: true, word: word.id },
    }),
  )
  const card = await created(
    await request.post('/api/review-cards?depth=0', {
      data: { cardType: 'meaning', learner, word: word.id, ...schedulerState(1, '2026-11-03T09:00:00.000Z') },
    }),
  )
  await created(
    await request.post('/api/review-logs?depth=0', {
      data: {
        after: schedulerState(1, '2026-11-03T09:00:00.000Z'),
        before: schedulerState(0, REVIEWED_AT),
        card: card.id,
        learner,
        rating: 'good',
        reviewedAt: REVIEWED_AT,
        reviewNumber: 1,
        word: word.id,
      },
    }),
  )
  return card
}

const own = async (page: Page, collection: string): Promise<Doc[]> =>
  (await (await page.request.get(`/api/${collection}?depth=0&limit=100&sort=id`)).json()).docs

test("a learner's retired words: removing one and moving another keep the review log", async ({ page, request }) => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  expect((await request.post('/api/users/login', { data: ADMIN })).ok()).toBe(true)
  const gut = (await (await request.get('/api/words?where[slug][equals]=gut&depth=0&limit=1')).json()).docs[0] as Doc
  expect(gut).toMatchObject({ lemma: 'gut', wordType: 'adjective' })
  // "gut" as an adverb became the adjective; "achx…" has no successor.
  const adverb = await archivedWord(request, 'gut', 'adverb', `gut-adverb-${suffix}`)
  const interjection = await archivedWord(request, `achx${suffix}`, 'interjection', `achx${suffix}`)

  await signUpAndOnboard(page)
  const learnerId = (await (await page.request.get('/api/users/me')).json()).user.id as number
  const adverbCard = await reviewedThenRetired(request, learnerId, adverb)
  await reviewedThenRetired(request, learnerId, interjection)
  const logBefore = await own(page, 'review-logs')
  expect(logBefore.map((entry) => entry.word)).toEqual([adverb.id, interjection.id])

  // The notice lists both: German marked as German, Move only where a successor can be told.
  await page.goto('/en/review')
  const notice = page.getByRole('region', { name: 'Retired words' })
  await expect(notice.getByRole('listitem')).toHaveCount(2)
  const achItem = notice.getByRole('listitem').filter({ hasText: `achx${suffix}` })
  const gutItem = notice.getByRole('listitem').filter({ hasText: /^gut/ })
  await expect(achItem.locator('strong')).toHaveAttribute('lang', 'de')
  await expect(achItem.getByRole('button', { name: /^Move to/ })).toHaveCount(0)
  await expect(gutItem.getByRole('button', { name: 'Move to gut' })).toBeVisible()
  // Retired words' cards don't come up.
  await expect(page.getByTestId('review-preview')).toContainText('No cards due')

  // Remove: the word leaves the vocabulary; its card and the review log stay.
  await achItem.getByRole('button', { name: 'Remove' }).click()
  await expect(notice.getByRole('status')).toHaveText(`achx${suffix} was removed from your vocabulary.`)
  await page.reload()
  await expect(notice.getByRole('listitem')).toHaveCount(1)
  expect((await own(page, 'vocabulary')).some((entry) => entry.word === interjection.id)).toBe(false)
  expect((await own(page, 'review-cards')).some((card) => card.word === interjection.id)).toBe(true)

  // Move: the card goes to gut, which enters the vocabulary as the adverb was.
  await gutItem.getByRole('button', { name: 'Move to gut' }).click()
  await expect(notice.getByRole('status')).toHaveText('Your cards for gut now review gut.')
  await page.reload()
  await expect(page.getByRole('region', { name: 'Retired words' })).toHaveCount(0)
  const vocabulary = await own(page, 'vocabulary')
  expect(vocabulary.find((entry) => entry.word === gut.id)).toMatchObject({
    addedHow: 'added-from-page',
    known: false,
    retired: false,
  })
  expect(vocabulary.some((entry) => entry.word === adverb.id)).toBe(false)
  expect((await own(page, 'review-cards')).find((card) => card.id === adverbCard.id)).toMatchObject({
    cardType: 'meaning',
    reps: 1,
    word: gut.id,
  })
  // The moved card is due: it comes up, now for gut.
  await expect(page.getByTestId('review-preview')).toContainText('1 card due')

  // The review log is whole and still says which word each answer was for.
  expect(await own(page, 'review-logs')).toEqual(logBefore)
})
