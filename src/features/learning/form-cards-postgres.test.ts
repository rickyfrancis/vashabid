// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PresentFormsPort } from './form-cards'
import type { ActingLearner } from './repository'
import type { RetiredWordsRepositoryPort } from './retired-words'
import type { PayloadReviewCards } from './review-repository'
import type { NewReviewCard } from './review-types'
import type { SchedulerState } from './scheduler'

/**
 * Form cards (#93) on a real Postgres: the cards (one per verb, outside its
 * learning stage), and which verbs have a present change. Runs where a
 * database server is configured (CI has one; locally `.env.local`); the
 * database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-01T09:00:00.000Z')

const fresh: SchedulerState = {
  difficulty: 0,
  due: NOW,
  elapsedDays: 0,
  lapses: 0,
  lastReview: null,
  learningStep: 0,
  reps: 0,
  scheduledDays: 0,
  stability: 0,
  state: 'new',
}

describe.skipIf(!url)('form cards (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let learner: ActingLearner
  let cards: PayloadReviewCards
  let presentForms: PresentFormsPort
  let retired: RetiredWordsRepositoryPort
  const id: Record<string, number> = {}

  async function word(lemma: string, verb: null | { change?: string; du?: string; erSieEs?: string }, data: Record<string, unknown> = {}) {
    const cell = (person: string, form: string | undefined, tense = 'present') => (form ? [{ form, person, tense }] : [])
    const doc = (await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: lemma }] },
        headword: lemma,
        lemma,
        slug: lemma.toLowerCase(),
        wordType: verb ? 'verb' : 'noun',
        ...(verb
          ? {
              verb: {
                conjugation: [
                  ...cell('first-singular', 'x'),
                  ...cell('third-singular', verb.erSieEs),
                  ...cell('second-singular', verb.du),
                  ...cell('second-singular', 'anders', 'preterite'),
                ],
                presentChange: verb.change,
              },
            }
          : {}),
        ...data,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    id[lemma] = doc.id
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('cards93'))
    // Imported once the database is this test's own: the repositories' modules read the Payload config.
    const { PayloadReviewCards } = await import('./review-repository')
    const { PayloadPresentForms } = await import('./form-cards-repository')
    const { PayloadRetiredWords } = await import('./retired-words-repository')
    const user = (await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: 'Form Learner', email: 'cards93@example.com', password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    learner = { accountStatus: 'active', collection: 'users', id: user.id, role: 'learner' } as ActingLearner
    cards = new PayloadReviewCards(learner, async () => payload)
    presentForms = new PayloadPresentForms(async () => payload)
    retired = new PayloadRetiredWords(learner, async () => payload)

    await word('fahren', { change: 'du fährst, er fährt', du: 'fährst', erSieEs: 'fährt' })
    await word('wachsen', { change: 'du wächst, er wächst', du: 'wächst / wachst', erSieEs: 'wächst / wachst' })
    await word('hierherkommen', { change: 'du kömmst hierher', du: 'kommst/kömmst hierher', erSieEs: 'kommt/kömmt hierher' })
    await word('machen', { du: 'machst', erSieEs: 'macht' })
    await word('leer', { change: ' ', du: 'leerst', erSieEs: 'leert' })
    await word('regnen', { change: 'es regnet', erSieEs: 'regnet' })
    await word('sehen', { change: 'du siehst, er sieht', du: 'siehst', erSieEs: 'sieht' }, { lifecycleStatus: 'archived' })
    await word('geben', { change: 'du gibst, er gibt', du: 'gibst', erSieEs: 'gibt' }, { _status: 'draft' })
    await word('Fahrt', null)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  const card = (wordId: number, cardType: NewReviewCard['cardType'] = 'meaning'): NewReviewCard => ({
    cardType,
    createdAt: NOW,
    scheduling: fresh,
    wordId,
  })

  test('reads the du and er/sie/es forms of the verbs with a present change, every alternative', async () => {
    const found = await presentForms.findPresentForms(Object.values(id))

    expect([...found].sort((a, b) => Number(a.wordId) - Number(b.wordId))).toEqual([
      { accepted: [['fährst'], ['fährt']], wordId: id.fahren },
      { accepted: [['wächst', 'wachst'], ['wächst', 'wachst']], wordId: id.wachsen },
      // An alternative written inside a form: kommst hierher, kömmst hierher.
      { accepted: [['kommst hierher', 'kömmst hierher'], ['kommt hierher', 'kömmt hierher']], wordId: id.hierherkommen },
    ])
    // Not machen (no change), leer (a blank one), regnen (no du form), sehen (archived), geben (a draft) or a noun.
    expect(await presentForms.findPresentForms([id.machen, id.sehen])).toEqual([])
    expect(await presentForms.findPresentForms([])).toEqual([])
  })

  test("one form card per verb, outside the word's learning stage and card set", async () => {
    expect(
      await cards.addMany(learner.id, [card(id.fahren), card(id.fahren, 'present-forms'), card(id.wachsen, 'present-forms')]),
    ).toBe(3)
    // Two sessions started at once never make it twice.
    expect(await cards.addMany(learner.id, [card(id.fahren, 'present-forms'), card(id.wachsen)])).toBe(1)

    expect((await cards.findFormCards(learner.id)).map((entry) => [entry.wordId, entry.cardType])).toEqual([
      [id.fahren, 'present-forms'],
      [id.wachsen, 'present-forms'],
    ])
    expect(await cards.findCollocationCards(learner.id)).toEqual([])
    expect(await cards.findCardTypes(learner.id, [id.fahren])).toEqual([{ cardType: 'meaning', wordId: id.fahren }])
    expect((await cards.findDue(learner.id, NOW)).filter((entry) => entry.cardType === 'present-forms')).toHaveLength(2)

    const [meaning] = (await cards.findDue(learner.id, NOW)).filter((entry) => entry.cardType === 'meaning' && entry.wordId === id.fahren)
    await cards.recordAnswer(learner.id, {
      after: { ...fresh, due: new Date(NOW.getTime() + 86_400_000), lastReview: NOW, reps: 1, stability: 30, state: 'review' },
      before: fresh,
      cardId: meaning.id,
      rating: 'easy',
      reviewedAt: NOW,
      wordId: id.fahren,
    })
    expect((await cards.findByLearner(learner.id)).find((state) => state.wordId === id.fahren)?.stabilityDays).toBe(30)
  })

  test('an answer is in the review log and counts as a review of its day', async () => {
    const { PayloadReviewDays } = await import('@/features/progress/repository')
    const days = new PayloadReviewDays(learner, async () => payload)
    const before = (await days.findReviewDays(learner.id)).reduce((sum, day) => sum + day.reviews, 0)
    const [form] = await cards.findFormCards(learner.id)

    expect(
      await cards.recordAnswer(learner.id, {
        after: { ...fresh, due: new Date(NOW.getTime() + 60_000), lastReview: NOW, reps: 1, state: 'learning' },
        before: fresh,
        cardId: form.id,
        rating: 'again',
        reviewedAt: NOW,
        wordId: form.wordId,
      }),
    ).toBe('recorded')

    expect((await days.findReviewDays(learner.id)).reduce((sum, day) => sum + day.reviews, 0)).toBe(before + 1)
  })

  test("a retired verb's successor is another part of speech, so its form card stays with the verb, out of review", async () => {
    const [form] = await cards.findFormCards(learner.id)
    await payload.create({
      collection: 'vocabulary',
      data: { addedAt: NOW.toISOString(), addedHow: 'added-from-page', known: false, learner: learner.id, retired: true, word: id.fahren } as never,
      overrideAccess: true,
    })

    expect(await retired.moveToSuccessor(learner.id, { cardTypes: ['meaning'], from: id.fahren, to: id.Fahrt })).toBe(true)

    expect(await cards.findCard(learner.id, form.id)).toMatchObject({ cardType: 'present-forms', wordId: id.fahren })
    expect(await cards.findCardTypes(learner.id, [id.Fahrt])).toEqual([{ cardType: 'meaning', wordId: id.Fahrt }])
  })

  test('the index is in the database', async () => {
    const { rows } = await (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<{ rows: unknown[] }> } }).drizzle.execute(
      sql`SELECT indexname FROM pg_indexes WHERE indexname = 'review_cards_form_card_unique'`,
    )
    expect(rows).toHaveLength(1)
  })

  test('deleting the learner deletes their form cards and log (runs last: it removes the learner)', async () => {
    expect(await cards.findFormCards(learner.id)).not.toHaveLength(0)

    await payload.delete({ collection: 'users', id: learner.id, overrideAccess: true })

    for (const collection of ['review-cards', 'review-logs'] as const) {
      const { totalDocs } = await payload.count({ collection, overrideAccess: true, where: { learner: { equals: learner.id } } })
      expect(totalDocs).toBe(0)
    }
  })
})
