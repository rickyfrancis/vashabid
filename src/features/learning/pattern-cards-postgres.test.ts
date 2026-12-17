// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { LearningEngine } from './engine'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts } from './in-memory'
import type { PatternNounsPort } from './patterns'
import type { ActingLearner, PayloadContentIndex, PayloadVocabularyRepository } from './repository'
import { ReviewEngine } from './review-engine'
import type { PayloadReviewCards } from './review-repository'
import type { NewReviewCard, ReviewCard } from './review-types'
import type { LearnerContext } from './types'

/**
 * Pattern cards (#94) on a real Postgres: what the database itself refuses,
 * the nouns as imported, sessions at the same time, and what becomes of the
 * cards everywhere review cards are read. Runs where a database server is
 * configured (CI has one; locally `.env.local`); the database is its own and
 * is dropped after.
 */
const url = process.env.DATABASE_URL

const NOW = new Date('2026-12-10T09:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const MASCULINE = 'article:accusative:definite:masculine'

type Rows = { rows: Record<string, unknown>[] }

describe.skipIf(!url)('pattern cards (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let nouns: PatternNounsPort
  let repositories: {
    PayloadContentIndex: typeof PayloadContentIndex
    PayloadReviewCards: typeof PayloadReviewCards
    PayloadVocabularyRepository: typeof PayloadVocabularyRepository
  }
  const id: Record<string, number> = {}
  const scheduler = new FakeScheduler()
  const db = () => (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<Rows> } }).drizzle

  async function word(lemma: string, noun: Record<string, unknown> | null, data: Record<string, unknown> = {}) {
    const doc = await payload.create({
      collection: 'words',
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: lemma }] },
        headword: lemma,
        lemma,
        slug: lemma.toLowerCase(),
        wordType: noun ? 'noun' : 'verb',
        ...(noun ? { gender: 'der', noun } : {}),
        ...data,
      } as never,
      overrideAccess: true,
    })
    id[lemma] = Number(doc.id)
  }

  const cell = (grammaticalCase: string, number: string, form: string) => ({ form, grammaticalCase, number })
  /** A regular masculine noun, singular only. */
  const regular = (lemma: string) => ({
    cases: [
      cell('nominative', 'singular', `der ${lemma}`),
      cell('accusative', 'singular', `den ${lemma}`),
      cell('dative', 'singular', `dem ${lemma} / dem ${lemma}e`),
      cell('genitive', 'singular', `des ${lemma}s`),
    ],
  })

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('patterns94'))
    // Imported once the database is this test's own: the repositories' modules read the Payload config.
    const [cards, patterns, repository] = await Promise.all([
      import('./review-repository'),
      import('./patterns-repository'),
      import('./repository'),
    ])
    repositories = { ...cards, ...repository }
    nouns = new patterns.PayloadPatternNouns(async () => payload)
    for (const lemma of ['Hund', 'Tisch', 'Stuhl', 'Ball']) await word(lemma, regular(lemma))
    await word('Leute', { article: 'die', cases: [cell('nominative', 'plural', 'die Leute'), cell('dative', 'plural', 'den Leuten')], pluralOnly: true }, { gender: null })
    await word('Baum', regular('Baum'), { _status: 'draft' })
    await word('Turm', regular('Turm'), { lifecycleStatus: 'archived' })
    await word('Name', {})
    await word('gehen', null)
  }, 120_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  /** A learner with these words known, so that they bring no cards of their own. */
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
    const content = new repositories.PayloadContentIndex(async () => payload)
    const engine = () =>
      new ReviewEngine({ cards, content, facts: new InMemoryCardFacts([]), patternNouns: nouns, scheduler, vocabulary })
    const learner = (formCards = true): Extract<LearnerContext, { kind: 'learner' }> => ({
      dailyNewWordLimit: 20,
      id: user.id,
      kind: 'learner',
      options: { ...defaultLearningSetup.options, batchPath: false },
      review: { ...defaultReviewCardOptions, formCards },
    })
    return { acting, cards, engine, id: Number(user.id), learner, learning: new LearningEngine({ content, reviews: cards, vocabulary }), vocabulary }
  }

  const patternCard = (noun: string, pattern = MASCULINE): NewReviewCard => ({
    cardType: 'pattern',
    createdAt: NOW,
    pattern,
    scheduling: scheduler.initialState(NOW),
    wordId: id[noun],
  })

  test('reads the case forms of the published, active nouns, a plural-only one too', async () => {
    const found = await nouns.findNouns(Object.values(id))

    expect(found.map((noun) => noun.wordId).sort()).toEqual([id.Hund, id.Tisch, id.Stuhl, id.Ball, id.Leute].sort())
    expect(found.find((noun) => noun.wordId === id.Hund)).toEqual({
      forms: {
        plural: { accusative: null, dative: null, genitive: null, nominative: null },
        singular: { accusative: 'den Hund', dative: 'dem Hund / dem Hunde', genitive: 'des Hunds', nominative: 'der Hund' },
      },
      gender: 'der',
      wordId: id.Hund,
    })
    expect(found.find((noun) => noun.wordId === id.Leute)).toMatchObject({ forms: { plural: { dative: 'den Leuten' } }, gender: null })
    expect(await nouns.findNouns([])).toEqual([])
  })

  describe('the database refuses', () => {
    const insert = (learner: number, values: { noun: null | number; pattern: null | string; type: string; word: null | number }) =>
      db().execute(sql`
        INSERT INTO "review_cards" ("learner_id", "word_id", "noun_id", "pattern", "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
        VALUES (${learner}, ${values.word}, ${values.noun}, ${values.pattern}, ${values.type}::"enum_review_cards_card_type", now(), 'new', 0, 0, 0, 0, 0, 0, 0)`)

    test('a second card for one learner and pattern, whatever its noun', async () => {
      const { id: learner } = await newLearner('unique', [])
      const card = { noun: id.Hund, pattern: MASCULINE, type: 'pattern', word: null }
      await insert(learner, card)

      await expect(insert(learner, { ...card, noun: id.Tisch })).rejects.toThrow()
      await insert(learner, { ...card, pattern: 'article:dative:definite:masculine' })
      await insert((await newLearner('unique-too', [])).id, card)
    })

    test('a card with both a word and a pattern, or neither, or a pattern without its noun or card type', async () => {
      const { id: learner } = await newLearner('checked', [])
      for (const card of [
        { noun: id.Hund, pattern: MASCULINE, type: 'pattern', word: id.Hund },
        { noun: null, pattern: null, type: 'meaning', word: null },
        { noun: null, pattern: null, type: 'pattern', word: null },
        { noun: null, pattern: null, type: 'pattern', word: id.Hund },
        { noun: null, pattern: MASCULINE, type: 'pattern', word: null },
        { noun: id.Hund, pattern: MASCULINE, type: 'meaning', word: null },
        { noun: id.Hund, pattern: null, type: 'meaning', word: id.Hund },
      ]) {
        await expect(insert(learner, card), JSON.stringify(card)).rejects.toThrow()
      }
      await insert(learner, { noun: null, pattern: null, type: 'meaning', word: id.Hund })
    })
  })

  test('cards are made once, read as the noun they ask with, and belong to no word', async () => {
    const { cards, id: learner } = await newLearner('made', ['Hund', 'Tisch', 'Stuhl'])

    expect(await cards.addMany(learner, [patternCard('Hund'), patternCard('Tisch', 'article:dative:definite:masculine')])).toBe(2)
    expect(await cards.addMany(learner, [patternCard('Tisch')])).toBe(0)

    const all = await cards.findFormCards(learner)
    expect(all.map(({ cardType, pattern, wordId }) => [cardType, pattern, wordId])).toEqual([
      ['pattern', MASCULINE, id.Hund],
      ['pattern', 'article:dative:definite:masculine', id.Tisch],
    ])
    expect(await cards.findDue(learner, NOW)).toEqual(all)
    expect(await cards.findCard(learner, all[0].id)).toEqual(all[0])
    // Not in any word's review state or card set.
    expect(await cards.findByLearner(learner)).toEqual([])
    expect(await cards.findCardTypes(learner, [id.Hund, id.Tisch])).toEqual([])
    expect(await cards.findCollocationCards(learner)).toEqual([])
  })

  test('two sessions at once make each pattern’s card once and ask the same nouns, also after a right answer', async () => {
    const { cards, engine, id: learner, learner: who } = await newLearner('twice', ['Hund', 'Tisch', 'Stuhl', 'Ball'])
    const questions = async (now: Date) => {
      const sessions = await Promise.all([engine().start(who(), now), engine().start(who(), now), engine().start(who(), now)])
      return sessions.map(({ patterns }) => [...(patterns ?? [])].map(([card, { wordId }]) => [card, wordId]).sort())
    }

    const [one, ...others] = await questions(NOW)
    expect(one.length).toBeGreaterThan(0)
    const made = await cards.findFormCards(learner)
    expect(new Set(made.map((card) => card.pattern)).size).toBe(made.length)
    for (const other of others) for (const [card, noun] of other) expect(one.find(([known]) => known === card)?.[1] ?? noun).toBe(noun)

    for (const card of made) {
      const answer = { cardId: card.id, rating: 'good' as const, reps: 0, wordId: card.wordId }
      const [noun] = await nouns.findNouns([card.wordId])
      const { askPattern } = await import('./patterns')
      const typed = [askPattern(card.pattern!, noun)!.accepted[0]]
      // Submitted twice at once: recorded once.
      const outcomes = await Promise.all([engine().answer(who(), { ...answer, typed }, NOW), engine().answer(who(), { ...answer, typed }, NOW)])
      expect(outcomes.map(({ status }) => status).sort()).toEqual(['already-answered', 'answered'])
    }

    const [next, ...sameNext] = await questions(new Date(NOW.getTime() + 400 * DAY))
    for (const other of sameNext) for (const [card, noun] of other) expect(next.find(([known]) => known === card)?.[1] ?? noun).toBe(noun)
    for (const card of made) expect(next.find(([known]) => known === card.id)?.[1]).not.toBe(card.wordId)
  })

  test('an answer is in the review log with its pattern and noun and no word, and counts for its day', async () => {
    const { acting, cards, id: learner } = await newLearner('logged', ['Hund', 'Tisch', 'Stuhl'])
    await cards.addMany(learner, [patternCard('Hund')])
    const [card] = await cards.findFormCards(learner)
    const answer = (wordId: ReviewCard['wordId']) =>
      cards.recordAnswer(learner, {
        after: scheduler.next(card.scheduling, 'good', NOW),
        before: card.scheduling,
        cardId: card.id,
        pattern: MASCULINE,
        rating: 'good',
        reviewedAt: NOW,
        wordId,
      })

    // The card asks with another noun by now: nothing is written.
    expect(await answer(id.Tisch)).toBe('already-recorded')
    expect(await answer(id.Hund)).toBe('recorded')

    const { docs } = await payload.find({ collection: 'review-logs', depth: 0, overrideAccess: true, where: { learner: { equals: learner } } })
    expect(docs).toMatchObject([{ card: card.id, noun: id.Hund, pattern: MASCULINE, rating: 'good', word: null }])
    expect(await cards.findCard(learner, card.id)).toMatchObject({ lastRating: 'good', scheduling: { reps: 1 }, wordId: id.Hund })
    const { PayloadReviewDays } = await import('@/features/progress/repository')
    expect(await new PayloadReviewDays(acting, async () => payload).findReviewDays(learner)).toEqual([{ day: '2026-12-10', reviews: 1 }])
  })

  test('a retired noun’s cards move to its successor, the pattern card that asks with it stays and gets another noun', async () => {
    const { acting, cards, engine, id: learner, learner: who } = await newLearner('retired', ['Tisch', 'Stuhl', 'Ball'])
    await payload.create({
      collection: 'vocabulary',
      data: { addedAt: NOW.toISOString(), addedHow: 'added-from-page', known: false, learner, retired: true, word: id.Hund } as never,
      overrideAccess: true,
    })
    await cards.addMany(learner, [patternCard('Hund'), { cardType: 'meaning', createdAt: NOW, scheduling: scheduler.initialState(NOW), wordId: id.Hund }])
    const { PayloadRetiredWords } = await import('./retired-words-repository')

    expect(
      await new PayloadRetiredWords(acting, async () => payload).moveToSuccessor(learner, { cardTypes: ['meaning'], from: id.Hund, to: id.gehen }),
    ).toBe(true)

    expect(await cards.findCardTypes(learner, [id.gehen])).toEqual([{ cardType: 'meaning', wordId: id.gehen }])
    const [card] = await cards.findFormCards(learner)
    expect(card).toMatchObject({ pattern: MASCULINE, wordId: id.Hund })
    const session = await engine().start(who(), NOW)
    expect([id.Tisch, id.Stuhl, id.Ball]).toContain(session.patterns?.get(card.id)?.wordId)
  })

  test('a learner can’t choose the noun or pattern of a card, nor what its log entry names', async () => {
    const { acting, cards, id: learner } = await newLearner('browser', ['Hund', 'Tisch', 'Stuhl'])
    await cards.addMany(learner, [patternCard('Hund')])
    const [card] = await cards.findFormCards(learner)
    const asLearner = { overrideAccess: false, user: acting as never }

    await payload.update({ collection: 'review-cards', data: { noun: id.Tisch, pattern: 'article:dative:definite:masculine' } as never, id: card.id, ...asLearner })
    expect(await cards.findCard(learner, card.id)).toMatchObject({ pattern: MASCULINE, wordId: id.Hund })

    const state = { difficulty: 0, due: NOW.toISOString(), elapsedDays: 0, lapses: 0, learningStep: 0, reps: 0, scheduledDays: 0, stability: 0, state: 'new' }
    const entry = await payload.create({
      collection: 'review-logs',
      data: { after: state, before: state, card: card.id, noun: id.Tisch, pattern: 'made up', rating: 'easy', reviewedAt: NOW.toISOString(), reviewNumber: 9, word: id.Stuhl } as never,
      depth: 0,
      ...asLearner,
    })
    expect(entry).toMatchObject({ noun: id.Hund, pattern: MASCULINE })
    expect(entry.word ?? null).toBeNull()
  })

  test('review reads the database as often as before with the option off, and once more for the nouns with it on', async () => {
    const { engine, learner: who } = await newLearner('counted', ['Hund', 'Tisch', 'Stuhl', 'gehen'])
    await engine().start(who(), NOW)
    const pool = (payload.db as unknown as { pool: { query: (...args: never[]) => unknown } }).pool
    const queries = async (formCards: boolean) => {
      const spy = vi.spyOn(pool, 'query')
      await engine().preview(who(formCards), NOW)
      const count = spy.mock.calls.length
      spy.mockRestore()
      return count
    }

    expect({ off: await queries(false), on: await queries(true) }).toEqual({ off: 7, on: 8 })
  })

  test('deleted with the learner, log and all, and in their download before that', async () => {
    const { acting, cards, id: learner } = await newLearner('leaving', ['Hund', 'Tisch', 'Stuhl'])
    await cards.addMany(learner, [patternCard('Hund')])
    const [card] = await cards.findFormCards(learner)
    await cards.recordAnswer(learner, {
      after: scheduler.next(card.scheduling, 'again', NOW),
      before: card.scheduling,
      cardId: card.id,
      pattern: MASCULINE,
      rating: 'again',
      reviewedAt: NOW,
      wordId: id.Hund,
    })
    const { ownData } = await import('@/features/account/own-data')
    let text = ''
    for await (const part of ownData(payload, acting as never)) text += part
    const own = JSON.parse(text) as Record<string, Record<string, unknown>[]>
    const named = { noun: { headword: 'Hund', id: id.Hund }, pattern: MASCULINE, word: null }
    expect(own.reviewCards).toMatchObject([{ cardType: 'pattern', ...named }])
    expect(own.reviewLog).toMatchObject([{ card: card.id, rating: 'again', ...named }])

    await payload.delete({ collection: 'users', id: learner, overrideAccess: true })

    for (const collection of ['review-cards', 'review-logs'] as const) {
      expect(await payload.count({ collection, overrideAccess: true, where: { learner: { equals: learner } } })).toEqual({ totalDocs: 0 })
    }
  })
})
