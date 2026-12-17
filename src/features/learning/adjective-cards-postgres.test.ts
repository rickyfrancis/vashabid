// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { PatternAdjectivesPort } from './adjective-patterns'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts } from './in-memory'
import { patternKeys, type PatternNounsPort } from './patterns'
import type { ActingLearner, PayloadContentIndex, PayloadVocabularyRepository } from './repository'
import { ReviewEngine } from './review-engine'
import type { PayloadReviewCards } from './review-repository'
import type { NewReviewCard } from './review-types'
import type { ReviewRating } from './scheduler'
import { declined } from './test-support/pattern-adjectives'
import type { LearnerContext } from './types'

/**
 * Pattern cards about adjective endings (#95) on a real Postgres: what the
 * database refuses, the adjectives and collocations as imported, sessions and
 * submits at the same time, the review log and the download. Runs where a
 * database server is configured (CI has one; locally `.env.local`); the
 * database is its own and is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-17T09:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const ARTICLE = 'article:dative:definite:masculine'
const ADJECTIVE = 'adjective:weak:dative:masculine'

type Rows = { rows: Record<string, unknown>[] }

describe.skipIf(!url)('adjective pattern cards (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let adjectives: PatternAdjectivesPort
  let nouns: PatternNounsPort
  let repositories: {
    PayloadContentIndex: typeof PayloadContentIndex
    PayloadReviewCards: typeof PayloadReviewCards
    PayloadVocabularyRepository: typeof PayloadVocabularyRepository
  }
  const id: Record<string, number> = {}
  const scheduler = new FakeScheduler()

  const db = () => (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<Rows> } }).drizzle

  async function word(lemma: string, wordType: string, data: Record<string, unknown> = {}) {
    const doc = await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: lemma }] },
        headword: lemma,
        importKey: `${lemma}|${wordType}`,
        lemma,
        slug: lemma.toLowerCase(),
        wordType,
        ...data,
      } as never,
      overrideAccess: true,
    })
    id[lemma] = Number(doc.id)
  }

  const collocation = (partner: string, wordType: string, weak = false) => ({ partner, partnerWordType: wordType, partnerWord: `${partner}|${wordType}`, pattern: 'adjective-noun', weak })
  const masculine = (lemma: string) => ({
    cases: (['nominative der', 'accusative den', 'dative dem', 'genitive des'] as const).map((cell) => {
      const [grammaticalCase, article] = cell.split(' ')
      return { form: `${article} ${lemma}${article === 'des' ? 's' : ''}`, grammaticalCase, number: 'singular' }
    }),
  })
  const declension = (lemma: string) => ({
    declension: Object.entries(declined(0, lemma).forms).map(([cell, form]) => {
      const [kind, grammaticalCase, gender] = cell.split(' ')
      return { declension: kind, form, gender, grammaticalCase }
    }),
  })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('patterns95'))
    // Imported once the database is this test's own: the repositories' modules read the Payload config.
    const [cards, patterns, repository] = await Promise.all([import('./review-repository'), import('./patterns-repository'), import('./repository')])
    repositories = { ...cards, ...repository }
    nouns = new patterns.PayloadPatternNouns(async () => payload)
    adjectives = new patterns.PayloadPatternAdjectives(async () => payload)

    const noun = { gender: 'der' }
    // Listed in the noun's collocations, or in the adjective's; weak ones and others are none.
    await word('Hund', 'noun', { ...noun, collocations: [collocation('brav', 'adjective'), collocation('leise', 'adjective', true), collocation('egal', 'adjective')], noun: masculine('Hund') })
    for (const lemma of ['Tisch', 'Stuhl', 'Ball']) await word(lemma, 'noun', { ...noun, noun: masculine(lemma) })
    await word('brav', 'adjective', { adjective: declension('brav') })
    await word('rund', 'adjective', { adjective: declension('rund'), collocations: [collocation('Ball', 'noun'), collocation('Tisch', 'noun')] })
    await word('leise', 'adjective', { adjective: declension('leis') })
    await word('egal', 'adjective')
    await word('gut', 'adjective', { adjective: declension('gut') })
    await word('neu', 'adjective', { _status: 'draft', adjective: declension('neu') })
    await word('alt', 'adjective', { adjective: declension('alt'), lifecycleStatus: 'archived' })
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  async function newLearner(name: string, words: readonly string[]) {
    const user = await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: name, email: `${name}@example.com`, password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })
    const acting = { accountStatus: 'active', collection: 'users', id: user.id, role: 'learner' } as ActingLearner
    const vocabulary = new repositories.PayloadVocabularyRepository(acting, async () => payload)
    await vocabulary.addMany(
      user.id,
      words.map((lemma) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: true, retired: false, wordId: id[lemma] })),
    )
    const cards = new repositories.PayloadReviewCards(acting, async () => payload)
    const engine = () =>
      new ReviewEngine({
        cards,
        content: new repositories.PayloadContentIndex(async () => payload),
        facts: new InMemoryCardFacts([]),
        patternAdjectives: adjectives,
        patternNouns: nouns,
        scheduler,
        vocabulary,
      })
    const learner = (formCards = true): Extract<LearnerContext, { kind: 'learner' }> => ({
      dailyNewWordLimit: 100,
      id: user.id,
      kind: 'learner',
      options: { ...defaultLearningSetup.options, batchPath: false },
      review: { ...defaultReviewCardOptions, dailyNewFormCardLimit: 50, formCards },
    })
    return { acting, cards, engine, id: Number(user.id), learner }
  }

  const card = (pattern: string, words: { adjective?: string; noun: string }): NewReviewCard => ({
    ...(words.adjective ? { adjectiveId: id[words.adjective] } : {}),
    cardType: 'pattern',
    createdAt: NOW,
    pattern,
    scheduling: scheduler.initialState(NOW),
    wordId: id[words.noun],
  })

  test('reads the adjectives a noun of these goes with, and those that suit most nouns, with their declension', async () => {
    const found = await adjectives.findAdjectives(Object.values(id))

    const byLemma = new Map(found.map((adjective) => [adjective.lemma, adjective]))
    // Not leise (weak), egal (no declension), neu (a draft) or alt (archived).
    expect([...byLemma.keys()].sort()).toEqual(['brav', 'gut', 'rund'])
    expect(byLemma.get('brav')).toEqual({ ...declined(id.brav, 'brav', 'brav', [id.Hund]) })
    expect([...byLemma.get('rund')!.nounIds].sort()).toEqual([id.Tisch, id.Ball].sort())
    expect(byLemma.get('gut')!.nounIds).toEqual([])

    // gut whether asked for or not; a collocation only with both its words.
    expect((await adjectives.findAdjectives([id.Hund, id.rund])).map(({ lemma }) => lemma)).toEqual(['gut'])
    expect(await adjectives.findAdjectives([])).toEqual([])
  })

  test('the database refuses an adjective pattern without its adjective, and an adjective on any other card or log entry', async () => {
    const { cards, id: learner } = await newLearner('checked', [])
    const insert = (values: { adjective: null | number; noun: null | number; pattern: null | string; type: string; word: null | number }) =>
      db().execute(sql`
        INSERT INTO "review_cards" ("learner_id", "word_id", "noun_id", "adjective_id", "pattern", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
        VALUES (${learner}, ${values.word}, ${values.noun}, ${values.adjective}, ${values.pattern}, ${values.type}::"enum_review_cards_card_type", now(), 'new', 0, 0, 0, 0, 0, 0, 0)`)
    const asks = { adjective: id.gut, noun: id.Hund, pattern: ADJECTIVE, type: 'pattern', word: null }
    for (const refused of [
      { ...asks, adjective: null },
      { ...asks, noun: null },
      { ...asks, pattern: ARTICLE },
      { ...asks, noun: null, pattern: null, type: 'meaning', word: id.Hund },
    ]) {
      await expect(insert(refused), JSON.stringify(refused)).rejects.toThrow()
    }
    await insert(asks)
    await expect(insert({ ...asks, adjective: id.brav })).rejects.toThrow()

    const [made] = await cards.findFormCards(learner)
    await cards.recordAnswer(learner, {
      adjectiveId: id.gut,
      after: scheduler.next(made.scheduling, 'good', NOW),
      before: made.scheduling,
      cardId: made.id,
      pattern: ADJECTIVE,
      rating: 'good',
      reviewedAt: NOW,
      wordId: id.Hund,
    })
    const change = (set: ReturnType<typeof sql>) => db().execute(sql`UPDATE "review_logs" SET ${set} WHERE "card_id" = ${made.id}`)
    await expect(change(sql`"adjective_id" = NULL`)).rejects.toThrow()
    await expect(change(sql`"pattern" = ${ARTICLE}`)).rejects.toThrow()
    // A word that cards or answers name can't be deleted.
    await expect(db().execute(sql`DELETE FROM "words" WHERE "id" = ${id.gut}`)).rejects.toThrow()
  })

  test('two sessions at once make each card once and ask the same pair, also after a right answer; a double submit counts once', async () => {
    const { cards, engine, id: learner, learner: who } = await newLearner('twice', ['Hund', 'Tisch', 'Stuhl', 'Ball', 'brav', 'rund'])
    await cards.addMany(learner, patternKeys.map((pattern) => card(pattern, { noun: 'Hund' })))
    const asked = async (now: Date) => {
      const sessions = await Promise.all([1, 2, 3].map(() => engine().start(who(), now)))
      return sessions.map(({ patterns }) =>
        [...(patterns ?? [])].flatMap(([cardId, { adjectiveId, wordId }]) => (adjectiveId === undefined ? [] : [{ adjectiveId, cardId, wordId }])),
      )
    }
    const agree = (sessions: Awaited<ReturnType<typeof asked>>) => {
      const all = sessions.flat()
      for (const one of all) expect(all.filter(({ cardId }) => cardId === one.cardId)).toEqual(all.filter(({ cardId }) => cardId === one.cardId).map(() => one))
    }

    const first = await asked(NOW)
    agree(first)
    // Only the nominatives: no article card was answered.
    const made = (await cards.findFormCards(learner)).filter(({ pattern }) => pattern!.startsWith('adjective:'))
    expect(made.map(({ pattern }) => pattern)).toEqual(['weak', 'mixed', 'strong'].map((kind) => `adjective:${kind}:nominative:masculine`))
    // Collocations only.
    const pairs = [[id.brav, id.Hund], [id.rund, id.Tisch], [id.rund, id.Ball]]
    for (const { adjectiveId, wordId } of made) expect(pairs).toContainEqual([adjectiveId, wordId])

    for (const { adjectiveId, id: cardId, pattern, wordId } of made) {
      const lemma = adjectiveId === id.brav ? 'brav' : 'rund'
      const typed = [`${lemma}${pattern!.includes('weak') ? 'e' : 'er'}`]
      const answer = { adjectiveId: adjectiveId!, cardId, rating: 'good' as const, reps: 0, typed, wordId }
      const outcomes = await Promise.all([engine().answer(who(), answer, NOW), engine().answer(who(), answer, NOW)])
      expect(outcomes.map(({ status }) => status).sort()).toEqual(['already-answered', 'answered'])
    }

    const next = await asked(new Date(NOW.getTime() + 400 * DAY))
    agree(next)
    for (const { adjectiveId, id: cardId, wordId } of made) {
      const now = next.flat().find((one) => one.cardId === cardId)!
      expect([now.adjectiveId, now.wordId]).not.toEqual([adjectiveId, wordId])
    }
  })

  test('the review log says which cards were ever answered right, though their noun has changed since', async () => {
    const { cards, id: learner } = await newLearner('log', ['Hund', 'Tisch'])
    await cards.addMany(learner, [card(ARTICLE, { noun: 'Hund' }), card('article:accusative:definite:masculine', { noun: 'Hund' })])
    const rate = async (pattern: string, rating: ReviewRating) => {
      const read = (await cards.findFormCards(learner)).find((one) => one.pattern === pattern)!
      const after = scheduler.next(read.scheduling, rating, NOW)
      await cards.recordAnswer(learner, { after, before: read.scheduling, cardId: read.id, pattern, rating, reviewedAt: NOW, wordId: read.wordId })
      return read.id
    }
    const right = await rate(ARTICLE, 'hard')
    const wrong = await rate('article:accusative:definite:masculine', 'again')
    const read = (await cards.findFormCards(learner)).find((one) => one.id === right)!
    expect(await cards.setPatternWords(learner, [{ card: read, wordId: id.Tisch }])).toEqual(new Map([[right, { adjectiveId: null, wordId: id.Tisch }]]))
    expect(await rate(ARTICLE, 'again')).toBe(right)

    expect(await cards.findAnsweredRight(learner, [right, wrong])).toEqual([right])
    expect(await cards.findAnsweredRight(learner, [])).toEqual([])
    await expect(cards.findAnsweredRight(learner + 1, [right])).rejects.toThrow()
  })

  test('the log entry and the download name the adjective; a learner can’t choose it', async () => {
    const { acting, cards, id: learner } = await newLearner('browser', ['Hund'])
    await cards.addMany(learner, [card(ADJECTIVE, { adjective: 'brav', noun: 'Hund' })])
    const [made] = await cards.findFormCards(learner)
    expect(made).toMatchObject({ adjectiveId: id.brav, pattern: ADJECTIVE, wordId: id.Hund })
    const asLearner = { overrideAccess: false, user: acting as never }
    await payload.update({ collection: 'review-cards', data: { adjective: id.gut } as never, id: made.id, ...asLearner })
    expect(await cards.findCard(learner, made.id)).toMatchObject({ adjectiveId: id.brav })

    const record = (adjectiveId: number) =>
      cards.recordAnswer(learner, {
        adjectiveId,
        after: scheduler.next(made.scheduling, 'good', NOW),
        before: made.scheduling,
        cardId: made.id,
        pattern: ADJECTIVE,
        rating: 'good',
        reviewedAt: NOW,
        wordId: id.Hund,
      })
    // The card asks with another adjective by now: nothing is written.
    expect(await record(id.gut)).toBe('already-recorded')
    expect(await record(id.brav)).toBe('recorded')
    const { docs } = await payload.find({ collection: 'review-logs', depth: 0, overrideAccess: true, where: { learner: { equals: learner } } })
    expect(docs).toMatchObject([{ adjective: id.brav, card: made.id, noun: id.Hund, pattern: ADJECTIVE, rating: 'good' }])

    const { ownData } = await import('@/features/account/own-data')
    let text = ''
    for await (const part of ownData(payload, acting as never)) text += part
    const own = JSON.parse(text) as Record<string, Record<string, unknown>[]>
    const named = { adjective: { headword: 'brav', id: id.brav }, noun: { headword: 'Hund', id: id.Hund }, pattern: ADJECTIVE }
    expect(own.reviewCards).toMatchObject([named])
    expect(own.reviewLog).toMatchObject([named])
  })

  test('review reads the database as often as before with the option off; on, the adjectives and the log once more', async () => {
    const { cards, engine, id: learner, learner: who } = await newLearner('counted', ['Hund', 'Tisch', 'Stuhl', 'brav'])
    await cards.addMany(learner, patternKeys.map((pattern) => card(pattern, { noun: 'Hund' })))
    const pool = (payload.db as unknown as { pool: { query: (...args: never[]) => unknown } }).pool
    const queries = async (formCards: boolean) => {
      const spy = vi.spyOn(pool, 'query')
      await engine().preview(who(formCards), NOW)
      const count = spy.mock.calls.length
      spy.mockRestore()
      return count
    }
    expect({ off: await queries(false), on: await queries(true) }).toEqual({ off: 7, on: 9 })

    // An article card answered, its noun changed since: the review log is asked too.
    const [first] = await cards.findFormCards(learner)
    await db().execute(sql`UPDATE "review_cards" SET "reps" = 1 WHERE "id" = ${first.id}`)
    expect({ off: await queries(false), on: await queries(true) }).toEqual({ off: 7, on: 10 })
  })
})
