// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultExamCardOptions, defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts, InMemoryPatternNouns } from './in-memory'
import type { ActingLearner } from './repository'
import type { ReviewEngine } from './review-engine'
import type { LearnerContext } from './types'

/**
 * Phrase cards and mistake cards (#147) on a real Postgres: every review card has exactly one subject (a word, a
 * pattern, an exam phrase or a correction), and the unique indexes keep one card per learner and subject for every card
 * type. Runs where a database server is configured (locally `.env.local`); the database is its own and dropped after.
 */
const url = process.env.DATABASE_URL

type Rows = { rows: Record<string, unknown>[] }

describe.skipIf(!url)('phrase and mistake cards in the database (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let word: number
  let noun: number
  let phrase: number
  let otherPhrase: number
  let learner: number
  let number = 0

  const db = () => (payload.db as unknown as { drizzle: { execute(query: unknown): Promise<Rows> } }).drizzle

  async function newLearner(): Promise<number> {
    number += 1
    const user = await payload.create({
      collection: 'users',
      data: { accountStatus: 'active', displayName: `Learner ${number}`, email: `cards147-${number}@example.com`, password: 'a-long-enough-password', role: 'learner', uiLocale: 'en' } as never,
      overrideAccess: true,
    })
    return user.id
  }

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('cards147'))
    const create = async (lemma: string, wordType: string) =>
      (
        await payload.create({
          collection: 'words',
          data: { _status: 'published', cefrLevel: 'A1', english: { meanings: [{ meaning: lemma }] }, headword: lemma, lemma, slug: lemma.toLowerCase(), wordType } as never,
          overrideAccess: true,
        })
      ).id
    word = await create('haben', 'verb')
    noun = await create('Hund', 'noun')
    const newPhrase = async (german: string) =>
      (
        await payload.create({
          collection: 'exam-phrases',
          data: { _status: 'published', english: 'English', example: `${german} Beispiel.`, german, purpose: 'complain', register: 'formal' } as never,
          overrideAccess: true,
        })
      ).id
    phrase = await newPhrase('Leider muss ich …')
    otherPhrase = await newPhrase('Ich möchte mich …')
    learner = await newLearner()
  }, 180_000)

  afterAll(async () => {
    await close?.()
  })

  interface Subject {
    mistake?: { better: string; passage: string; source: string } | null
    noun?: null | number
    pattern?: null | string
    phrase?: null | number
    type: string
    word?: null | number
  }

  const insert = (owner: number, { mistake = null, noun: asked = null, pattern = null, phrase: about = null, type, word: of = null }: Subject) =>
    db().execute(sql`
      INSERT INTO "review_cards" ("learner_id", "word_id", "noun_id", "pattern", "phrase_id", "mistake_source", "mistake_passage", "mistake_better",
        "card_type", "due", "state", "stability", "difficulty", "elapsed_days", "scheduled_days", "reps", "lapses", "learning_step")
      VALUES (${owner}, ${of}, ${asked}, ${pattern}, ${about}, ${mistake?.source ?? null}, ${mistake?.passage ?? null}, ${mistake?.better ?? null},
        ${type}::"enum_review_cards_card_type", now(), 'new', 0, 0, 0, 0, 0, 0, 0)
      RETURNING "id"`)

  const correction = (source: string) => ({ better: 'weil ich krank bin', passage: 'weil ich bin krank', source })

  test('the database refuses a card with no subject or with two, for every card type', async () => {
    const owner = await newLearner()
    const subjects = {
      mistake: { mistake: correction('letter:1:0') },
      pattern: { noun, pattern: 'article:dative:definite:masculine' },
      phrase: { phrase },
      word: { word },
    }
    const types = { meaning: 'word', mistake: 'mistake', pattern: 'pattern', phrase: 'phrase' } as const
    for (const [type, own] of Object.entries(types)) {
      await expect(insert(owner, { type }), `${type} without a subject`).rejects.toThrow()
      for (const [other, subject] of Object.entries(subjects)) {
        if (other === own) continue
        await expect(insert(owner, { type, ...subjects[own], ...subject }), `${type} with a ${other} too`).rejects.toThrow()
        await expect(insert(owner, { type, ...subject }), `${type} with only a ${other}`).rejects.toThrow()
      }
    }
    // A mistake card holds its passage and the better version.
    await expect(insert(owner, { mistake: { ...correction('letter:1:1'), passage: null as never }, type: 'mistake' })).rejects.toThrow()
    await expect(insert(owner, { mistake: { ...correction('letter:1:1'), better: null as never }, type: 'mistake' })).rejects.toThrow()

    for (const [type, own] of Object.entries(types)) await insert(owner, { type, ...subjects[own] })
  })

  test('one card per learner and phrase, and one per learner and correction; other learners have their own', async () => {
    await insert(learner, { phrase, type: 'phrase' })
    await expect(insert(learner, { phrase, type: 'phrase' })).rejects.toThrow()
    await insert(learner, { phrase: otherPhrase, type: 'phrase' })

    await insert(learner, { mistake: correction('letter:7:2'), type: 'mistake' })
    await expect(insert(learner, { mistake: { ...correction('letter:7:2'), passage: 'anders' }, type: 'mistake' })).rejects.toThrow()
    await insert(learner, { mistake: correction('letter:7:3'), type: 'mistake' })

    const other = await newLearner()
    await insert(other, { phrase, type: 'phrase' })
    await insert(other, { mistake: correction('letter:7:2'), type: 'mistake' })
  })

  test('the older uniques still hold beside them: word cards, pairs, form cards and patterns', async () => {
    const owner = await newLearner()
    await insert(owner, { type: 'meaning', word })
    await expect(insert(owner, { type: 'meaning', word })).rejects.toThrow()
    await insert(owner, { type: 'present-forms', word })
    await expect(insert(owner, { type: 'present-forms', word })).rejects.toThrow()
    await insert(owner, { noun, pattern: 'article:dative:definite:masculine', type: 'pattern' })
    await expect(insert(owner, { noun: word, pattern: 'article:dative:definite:masculine', type: 'pattern' })).rejects.toThrow()
    // Phrase and mistake cards have no word, so the word and pair indexes leave them alone.
    await insert(owner, { phrase, type: 'phrase' })
    await insert(owner, { mistake: correction('letter:9:0'), type: 'mistake' })
  })

  test('one review session with word, pattern, phrase and mistake cards, each answered into the same review log', async () => {
    const owner = await newLearner()
    const NOW = new Date('2026-12-10T09:00:00.000Z')
    const scheduler = new FakeScheduler()
    const acting = { accountStatus: 'active', collection: 'users', id: owner, role: 'learner' } as ActingLearner
    const [{ PayloadReviewCards }, { PayloadContentIndex, PayloadVocabularyRepository }, { PayloadExamPhrases }, { ReviewEngine: Engine }] = await Promise.all([
      import('./review-repository'),
      import('./repository'),
      import('./phrase-cards-repository'),
      import('./review-engine'),
    ])
    const cards = new PayloadReviewCards(acting, async () => payload)
    const vocabulary = new PayloadVocabularyRepository(acting, async () => payload)
    await vocabulary.addMany(owner, [
      { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: false, wordId: word },
      { addedAt: NOW, addedHow: 'added-from-page', known: true, retired: false, wordId: noun },
    ])
    const singular = { accusative: 'den Hund', dative: 'dem Hund', genitive: 'des Hundes', nominative: 'der Hund' }
    const none = { accusative: null, dative: null, genitive: null, nominative: null }
    const engine: ReviewEngine = new Engine({
      cards,
      content: new PayloadContentIndex(async () => payload),
      examPhrases: new PayloadExamPhrases(async () => payload),
      facts: new InMemoryCardFacts([]),
      patternNouns: new InMemoryPatternNouns([{ forms: { plural: none, singular }, gender: 'der', wordId: noun }]),
      scheduler,
      vocabulary,
    })
    const learner: Extract<LearnerContext, { kind: 'learner' }> = {
      dailyNewWordLimit: 20,
      id: owner,
      kind: 'learner',
      options: { ...defaultLearningSetup.options, batchPath: false },
      review: { ...defaultReviewCardOptions, exam: defaultExamCardOptions, formCards: true },
    }
    await cards.addMany(owner, [
      { cardType: 'pattern', createdAt: NOW, pattern: 'article:dative:definite:masculine', scheduling: scheduler.initialState(NOW), wordId: noun },
      {
        cardType: 'mistake',
        createdAt: NOW,
        mistake: { better: 'weil ich krank bin', passage: 'weil ich bin krank', source: 'letter:1:0', topic: null, why: { english: 'The verb goes last.', german: 'Das Verb steht am Ende.' } },
        scheduling: scheduler.initialState(NOW),
        wordId: 0,
      },
    ])

    const session = await engine.start(learner, NOW)
    expect(session.cards.map((card) => card.cardType).sort()).toEqual(['meaning', 'mistake', 'pattern', 'phrase', 'phrase'])
    const mistake = session.cards.find((card) => card.cardType === 'mistake')!
    expect(mistake.mistake).toEqual({
      better: 'weil ich krank bin',
      passage: 'weil ich bin krank',
      source: 'letter:1:0',
      topic: null,
      why: { english: 'The verb goes last.', german: 'Das Verb steht am Ende.' },
    })
    expect(mistake.wordId).toBe(mistake.id)
    expect(session.cards.filter((card) => card.cardType === 'phrase').map((card) => card.wordId).sort()).toEqual([phrase, otherPhrase].sort())

    for (const card of session.cards) {
      const answer = { cardId: card.id, rating: 'good' as const, reps: 0, wordId: card.wordId, ...(card.cardType === 'pattern' ? { typed: ['dem Hund'] } : {}) }
      expect(await engine.answer(learner, answer, NOW), card.cardType).toMatchObject({ status: 'answered' })
    }
    const { rows } = await db().execute(sql`SELECT "word_id", "pattern", "phrase_id", "mistake" FROM "review_logs" WHERE "learner_id" = ${owner} ORDER BY "id"`)
    expect(rows.map((row) => row.word_id ?? row.pattern ?? row.phrase_id ?? row.mistake).sort()).toEqual(
      [word, 'article:dative:definite:masculine', phrase, otherPhrase, 'letter:1:0'].map(String).sort().map((value) => (/^\d+$/.test(value) ? Number(value) : value)),
    )
    // Answered once, not again.
    expect(await engine.answer(learner, { cardId: mistake.id, rating: 'good', reps: 0, wordId: mistake.wordId }, NOW)).toEqual({ status: 'already-answered' })

    // A mistake card the learner takes back goes with its review log, as both hold what they wrote; the rest stays.
    const { PayloadMistakeCards } = await import('./mistake-cards')
    // Only the owner's own.
    await new PayloadMistakeCards({ id: await newLearner() }, async () => payload).takeBack('letter:1:0')
    expect((await db().execute(sql`SELECT 1 FROM "review_cards" WHERE "learner_id" = ${owner} AND "mistake_source" = 'letter:1:0'`)).rows).toHaveLength(1)
    await new PayloadMistakeCards(acting, async () => payload).takeBack('letter:1:0')
    const left = await db().execute(sql`SELECT "card_type"::text AS "type" FROM "review_cards" WHERE "learner_id" = ${owner} ORDER BY "card_type"`)
    expect(left.rows.map((row) => row.type)).toEqual(['meaning', 'pattern', 'phrase', 'phrase'])
    const logs = await db().execute(sql`SELECT "mistake" FROM "review_logs" WHERE "learner_id" = ${owner}`)
    expect(logs.rows).toHaveLength(4)
    expect(logs.rows.every((row) => row.mistake === null)).toBe(true)
  })

  test('take back waits for an answer that is being kept, and its log goes with the card', async () => {
    const owner = await newLearner()
    const [{ id: card }] = (await insert(owner, { mistake: correction('letter:9:0'), type: 'mistake' })).rows
    const { PayloadMistakeCards } = await import('./mistake-cards')
    type Client = { query(text: string, values?: unknown[]): Promise<unknown>; release(): void }
    const answer = await (payload.db as unknown as { pool: { connect(): Promise<Client> } }).pool.connect()
    const waiting = async () =>
      (await db().execute(sql`SELECT 1 FROM pg_stat_activity WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`)).rows.length > 0
    try {
      // The answer as recordAnswer keeps it: its log, then the card, in one transaction that is still open.
      await answer.query('BEGIN')
      await answer.query(
        `INSERT INTO "review_logs" ("learner_id", "card_id", "mistake", "rating", "reviewed_at", "review_number",
          "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
          "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
        VALUES ($1, $2, 'letter:9:0', 'good', now(), 1, now(), 'new', 0, 0, 0, 0, 0, 0, 0, now(), 'review', 1, 1, 0, 1, 1, 0, 0)`,
        [owner, card],
      )
      await answer.query(`UPDATE "review_cards" SET "reps" = 1 WHERE "id" = $1`, [card])
      const takingBack = new PayloadMistakeCards({ id: owner }, async () => payload).takeBack('letter:9:0')
      for (let tries = 0; !(await waiting()); tries += 1) {
        if (tries > 200) throw new Error('take back did not wait for the answer')
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      await answer.query('COMMIT')
      await takingBack
    } finally {
      answer.release()
    }
    expect((await db().execute(sql`SELECT 1 FROM "review_cards" WHERE "learner_id" = ${owner}`)).rows).toEqual([])
    expect((await db().execute(sql`SELECT "mistake" FROM "review_logs" WHERE "learner_id" = ${owner}`)).rows).toEqual([])
  })

  test('a review log entry names exactly one subject too', async () => {
    const owner = await newLearner()
    const [{ id: card }] = (await insert(owner, { phrase, type: 'phrase' })).rows
    const log = ({ mistake = null, pattern = null, phrase: about = null, word: of = null, noun: asked = null }: Omit<Subject, 'type' | 'mistake'> & { mistake?: null | string }, review: number) =>
      db().execute(sql`
        INSERT INTO "review_logs" ("learner_id", "card_id", "word_id", "noun_id", "pattern", "phrase_id", "mistake", "rating", "reviewed_at", "review_number",
          "before_due", "before_state", "before_stability", "before_difficulty", "before_elapsed_days", "before_scheduled_days", "before_reps", "before_lapses", "before_learning_step",
          "after_due", "after_state", "after_stability", "after_difficulty", "after_elapsed_days", "after_scheduled_days", "after_reps", "after_lapses", "after_learning_step")
        VALUES (${owner}, ${card}, ${of}, ${asked}, ${pattern}, ${about}, ${mistake}, 'good', now(), ${review},
          now(), 'new', 0, 0, 0, 0, 0, 0, 0, now(), 'review', 1, 1, 0, 1, 1, 0, 0)`)
    await expect(log({}, 1)).rejects.toThrow()
    await expect(log({ phrase, word }, 1)).rejects.toThrow()
    await expect(log({ mistake: 'letter:1:0', phrase }, 1)).rejects.toThrow()
    await log({ phrase }, 1)
    await log({ mistake: 'letter:1:0' }, 2)
    await log({ word }, 3)
    await log({ noun, pattern: 'article:dative:definite:masculine' }, 4)
  })
})
