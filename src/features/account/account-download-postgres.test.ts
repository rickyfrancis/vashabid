// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { AccountService } from './service'
import {
  createAccount,
  createContent,
  fillAccount,
  PASSWORD,
  rowsNaming,
  sendFeedback,
  type TestAccount,
  type TestContent,
} from './test-support/accounts'

/**
 * Downloading one's own data (#106) on a real Postgres. Runs where a database
 * server is configured (CI has one; locally `.env.local`).
 */
const url = process.env.DATABASE_URL

describe.skipIf(!url)('downloading your own data (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let service: AccountService
  let content: TestContent
  let learner: TestAccount
  let other: TestAccount

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('download106'))
    // Imported once the database is this test's own: the module reads the Payload config.
    service = new (await import('./service')).AccountService()
    content = await createContent(payload)
    other = await createAccount(payload, 'Other Learner')
    learner = await createAccount(payload, 'Own Learner', { exams: ['lid'], features: ['ai'] })
    for (const account of [other, learner]) {
      await fillAccount(payload, account, content)
      await payload.login({ collection: 'users', data: { email: account.email, password: PASSWORD } })
    }
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  async function download({ id }: TestAccount, role: 'admin' | 'learner' = 'learner') {
    let text = ''
    for await (const part of service.ownData({ accountStatus: 'active', id, role })) text += part
    return { data: JSON.parse(text), text }
  }

  test('holds the profile and everything the learner did, words by their German form', async () => {
    const { data } = await download(learner)
    const word = { headword: 'der Strand', id: content.word }
    const partner = { headword: 'die Angst', id: content.partner }
    const example = { germanSentence: 'Der Strand ist lang.', id: content.example }
    const at = '2026-12-01T09:00:00.000Z'

    expect(Object.keys(data).sort()).toEqual([
      'account',
      'aiConsents',
      'aiUsage',
      'examAttempts',
      'examConversationTurns',
      'examDictations',
      'examHandwritings',
      'examLetterPhotos',
      'examOutsideTests',
      'examProfile',
      'examRecordings',
      'examSpeakingAnswers',
      'examStudyAttempts',
      'examStudyMarks',
      'examSubmissions',
      'exerciseResults',
      'feedback',
      'grammarDoneMarks',
      'learnerProfile',
      'memoryHooks',
      'progressSnapshots',
      'readMarks',
      'reviewCards',
      'reviewLog',
      'shadowedSentences',
      'vocabulary',
      'voiceSamples',
    ])
    expect(data.account).toEqual({
      addressConfirmed: false,
      // The look of the interface (#168) is the learner's own, so it is in the download, empty until they choose.
      colorMode: null,
      createdAt: expect.any(String),
      displayName: 'Own Learner',
      email: 'own-learner@example.com',
      exams: ['lid'],
      features: ['ai'],
      startPage: 'home',
      supportMode: 'both',
      textSize: null,
      theme: null,
      uiLocale: 'bn',
      updatedAt: expect.any(String),
    })
    expect(data.learnerProfile).toEqual([expect.objectContaining({ dailyStudyTarget: '20', germanLevel: 'A2', learningGoal: 'work' })])
    expect(data.vocabulary).toEqual([
      expect.objectContaining({ addedAt: at, addedHow: 'added-from-page', known: false, word }),
      expect.objectContaining({ word: partner }),
    ])
    expect(data.memoryHooks).toEqual([expect.objectContaining({ keyword: 'strand of own-learner@example.com', scene: 'Hair on the beach.', word })])
    const mistake = { better: 'weil ich krank bin', passage: 'Fehler von own-learner@example.com', source: 'letter:1:0', topic: null, whyEnglish: 'The verb goes last.', whyGerman: 'Das Verb steht am Ende.' }
    expect(data.reviewCards).toEqual([
      expect.objectContaining({ cardType: 'collocation', due: at, lastExample: example, partner, stability: 3, word }),
      // A mistake card (#147), with what the learner wrote, and its review.
      expect.objectContaining({ cardType: 'mistake', mistake }),
    ])
    expect(data.reviewLog).toEqual([
      expect.objectContaining({
        after: expect.objectContaining({ stability: 3 }),
        before: expect.objectContaining({ stability: 3 }),
        card: data.reviewCards[0].id,
        example,
        rating: 'good',
        reviewedAt: at,
        word,
      }),
      expect.objectContaining({ card: data.reviewCards[1].id, mistake: 'letter:1:0', rating: 'good', reviewNumber: 2 }),
    ])
    expect(data.exerciseResults).toEqual([
      expect.objectContaining({
        attempts: [expect.objectContaining({ answeredAt: at, correct: true })],
        exercise: { id: content.exercise, prompt: 'Ich helfe ___ Mann.' },
      }),
    ])
    expect(data.grammarDoneMarks).toEqual([expect.objectContaining({ done: true, topic: { id: content.topic, name: 'Dativ' } })])
    expect(data.readMarks).toEqual([
      expect.objectContaining({ sentence: { germanSentence: 'Wir gehen an den Strand.', id: content.sentence } }),
    ])
    expect(data.examStudyMarks).toEqual([expect.objectContaining({ letterKey: 'heizung' })])
    // A letter of the learner's own that was sent to be checked (#264).
    expect(data.examStudyAttempts).toEqual([expect.objectContaining({ letterKey: 'heizung', state: 'failed', text: 'Brief von own-learner@example.com' })])
    for (const internal of ['claimedAt', 'lease', 'leaseUntil', 'take']) expect(data.examStudyAttempts[0]).not.toHaveProperty(internal)
    expect(data.shadowedSentences).toEqual([
      expect.objectContaining({ day: '2026-12-01T00:00:00.000Z', rating: 'ok', sentence: 'Der Strand ist lang.' }),
    ])
    expect(data.examProfile).toEqual([
      expect.objectContaining({
        dayPhrases: [1, 2],
        examDate: '2026-12-31T00:00:00.000Z',
        examPath: true,
        minutesPerDay: 60,
        mockSkipped: '2026-12-01T00:00:00.000Z',
        practised: { '2026-12-01': 45 },
        sheetBirthDate: '2000-01-31T00:00:00.000Z',
        sheetFirstName: 'Maria',
        sheetName: 'Mustermann',
        weeklyEmail: true,
        weeklyEmailWeek: '2026-W49',
      }),
    ])
    expect(data.examAttempts).toEqual([
      expect.objectContaining({ day: '2026-12-01T00:00:00.000Z', kind: 'paper', sprechen: 74.5 }),
      expect.objectContaining({ answeredAt: { 0: 1, 1: 2 }, answers: { 0: 'a', 1: 'x' }, kind: 'items', mode: 'exam', part: 'lesen-2', results: { 0: true, 1: false }, task: content.examTask }),
      // A mock exam (#151).
      expect.objectContaining({ answers: { 21: 'b' }, form: content.examForm, hoerenLesen: 1, kind: 'mock', played: [content.examTask], schreiben: 12, sprechen: 80 }),
      // An answer sheet (#256) and the test it is of, with why an answer was wrong and that it is left out (#259).
      expect.objectContaining({ answers: { 1: 'a' }, kind: 'sheet', outsideTest: data.examOutsideTests[0].id, sheet: expect.objectContaining({ header: { surname: 'Mustermann' }, leftOut: true, reasons: { 2: 'trap' } }) }),
    ])
    expect(data.examOutsideTests).toEqual([expect.objectContaining({ address: 'Buch von own-learner@example.com', answerKey: { 1: { right: 'a' } }, name: 'Test 1', source: 'book' })])
    expect(data.examDictations).toEqual([expect.objectContaining({ given: 'Diktat von own-learner@example.com', isRight: false, sentence: 1, task: content.examTask })])
    // The title of an exam task may tell what happens in it, and an attempt can still be open.
    expect(JSON.stringify(data)).not.toContain('Alle finden einen Kurs')
    expect(data.voiceSamples).toEqual([expect.objectContaining({ agreedAt: at, seconds: 61, sentAt: at, step: 'read-aloud' })])
    expect(data.examSubmissions).toEqual([
      expect.objectContaining({ handedInAt: at, mock: data.examAttempts[2].id, state: 'done', text: 'Brief von own-learner@example.com', verdict: expect.objectContaining({ aboutTask: true }), version: 1 }),
    ])
    for (const internal of ['claimedAt', 'lease', 'leaseUntil', 'revision']) expect(data.examSubmissions[0]).not.toHaveProperty(internal)
    // A person's points, and what the AI read of the photos of a handwritten letter (#157).
    expect(data.examSubmissions[0].personPoints).toMatchObject({ notes: { correctness: 'Notiz zu own-learner@example.com' }, role: 'teacher' })
    expect(data.examHandwritings).toEqual([expect.objectContaining({ filledIn: true, state: 'done', verdict: { readable: true, text: 'Gelesen von own-learner@example.com' } })])
    for (const internal of ['claimedAt', 'lease', 'leaseUntil']) expect(data.examHandwritings[0]).not.toHaveProperty(internal)
    // The file is gone already: no photo, and its name stays the server's.
    expect(data.examLetterPhotos).toEqual([expect.objectContaining({ bytes: 2048, index: 1, photo: null })])
    for (const internal of ['file', 'take']) expect(data.examLetterPhotos[0]).not.toHaveProperty(internal)
    expect(data.examSpeakingAnswers).toEqual([expect.objectContaining({ handedInAt: at, mock: data.examAttempts[2].id, state: 'done', verdict: { tooShort: true } })])
    // The file is gone already: no sound, and its name stays the server's.
    expect(data.examRecordings).toEqual([expect.objectContaining({ heardText: 'Hallo', sound: null, text: 'Hallo von own-learner@example.com' })])
    for (const internal of ['file', 'lease', 'leaseUntil', 'revision', 'take']) expect(data.examRecordings[0]).not.toHaveProperty(internal)
    for (const internal of ['claimedAt', 'lease', 'leaseUntil']) expect(data.examSpeakingAnswers[0]).not.toHaveProperty(internal)
    // A turn of a conversation with the AI partner (#155).
    expect(data.examConversationTurns).toEqual([expect.objectContaining({ index: 0, speaker: 'learner', spoken: true, state: 'done', text: 'Wollen wir zusammen kochen?' })])
    for (const internal of ['claimedAt', 'lease', 'leaseUntil', 'take']) expect(data.examConversationTurns[0]).not.toHaveProperty(internal)
    expect(data.aiConsents).toEqual([expect.objectContaining({ givenAt: at, provider: 'fake', withdrawnAt: null })])
    expect(data.aiUsage).toEqual([
      expect.objectContaining({ costUsd: 0.00066, day: '2026-12-01', inputTokens: 40, model: 'fake', outcome: 'answered', purpose: 'grading' }),
    ])
    expect(data.progressSnapshots).toEqual([expect.objectContaining({ day: '2026-12-01T00:00:00.000Z', wordsLearning: 2 })])
  })

  test.each(['learner', 'admin'] as const)("holds nothing of anybody else's and no secrets, as %s", async (role) => {
    const { data, text } = await download(learner, role)

    expect(text).not.toContain(other.email)
    const ids = Object.values(data).flatMap((section) => (Array.isArray(section) ? section.map(({ id }) => id) : []))
    expect(ids.length).toBeGreaterThan(0)
    expect(data.vocabulary).toHaveLength(2)
    expect(data.reviewLog).toHaveLength(2)

    const keys = new Set<string>()
    JSON.parse(text, (key, value) => (keys.add(key), value))
    expect([...keys].filter((key) => /password|hash|salt|token|session|role|status|lock|attempts$|learner$|user/i.test(key))).toEqual([
      // An exercise result's attempts and what was done for the exam, not the login's.
      'attempts',
      'examStudyAttempts',
      'examAttempts',
      // Which sentence a dictation was of, not a login's.
      'sentenceHash',
      // Who gave a letter points (#157): a teacher, an examiner or somebody else, not a login's.
      'role',
      // What an AI request took, not a login's.
      'inputTokens',
      'outputTokens',
      'cacheReadTokens',
      'cacheWriteTokens',
    ])
  })

  test('holds the feedback sent while signed in, as it was sent and not how it was handled', async () => {
    const reporter = await createAccount(payload, 'Reporting Learner')
    const email = 'where-to-answer@example.com'
    const own = await sendFeedback(payload, content, { email, message: 'The second example is missing a comma.' }, reporter)
    await sendFeedback(payload, content, { message: 'Somebody else sent this one.' }, other)
    // Nobody proved that this one is theirs.
    await sendFeedback(payload, content, { email: reporter.email, message: 'Sent by a visitor with their address.' }, null)
    await payload.update({
      collection: 'feedback',
      data: { adminNotes: 'Not a mistake.', handledAt: '2026-12-02T09:00:00.000Z', handledBy: other.id, status: 'rejected' },
      id: own,
      overrideAccess: true,
    })

    const { data, text } = await download(reporter)

    expect(data.feedback).toEqual([
      {
        contentType: 'word',
        createdAt: expect.any(String),
        email,
        feedbackType: 'other',
        id: own,
        message: 'The second example is missing a comma.',
        related: { relationTo: 'words', value: { headword: 'der Strand', id: content.word } },
        relatedSlug: 'strand',
        submitterLocale: 'bn',
      },
    ])
    expect(text).not.toMatch(/Not a mistake|rejected|handled/)
  })

  test('names a word that has been archived since', async () => {
    const reader = await createAccount(payload, 'Archive Learner')
    const { id: word } = await payload.create({
      collection: 'words',
      data: { _status: 'draft', headword: 'das Telegramm', lemma: 'Telegramm', lifecycleStatus: 'archived', wordType: 'noun' } as never,
      draft: true,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'vocabulary',
      data: { addedAt: '2026-12-01T09:00:00.000Z', addedHow: 'batch-path', learner: reader.id, word } as never,
      overrideAccess: true,
    })

    expect((await download(reader)).data.vocabulary).toEqual([expect.objectContaining({ word: { headword: 'das Telegramm', id: word } })])
  })

  test('of an account without any data is a file too', async () => {
    const { data } = await download(await createAccount(payload, 'New Learner'))

    expect(data).toMatchObject({ account: { email: 'new-learner@example.com' }, learnerProfile: [], reviewLog: [] })
  })

  describe('with a review log of 20,000 entries', () => {
    const ENTRIES = 20_000
    let busy: TestAccount

    beforeAll(async () => {
      busy = await createAccount(payload, 'Busy Learner')
      await fillAccount(payload, busy, content)
      const { drizzle } = payload.db as unknown as { drizzle: { execute(query: unknown): Promise<unknown> } }
      const state = (prefix: string) =>
        sql.raw(['due', 'stability', 'difficulty', 'elapsed_days', 'scheduled_days', 'reps', 'lapses', 'learning_step', 'state'].map((name) => `"${prefix}_${name}"`).join(', '))
      // The word card's entry, copied: the mistake card's goes.
      await drizzle.execute(sql`DELETE FROM "review_logs" WHERE "learner_id" = ${busy.id} AND "mistake" IS NOT NULL`)
      await drizzle.execute(sql`
        INSERT INTO "review_logs" ("learner_id", "card_id", "word_id", "rating", "reviewed_at", "review_number", ${state('before')}, ${state('after')})
        SELECT "learner_id", "card_id", "word_id", "rating", "reviewed_at", n, ${state('before')}, ${state('after')}
        FROM "review_logs", generate_series(2, ${sql.raw(String(ENTRIES))}) AS n WHERE "learner_id" = ${busy.id}
      `)
    })

    test('holds every entry once, in order, read in parts', async () => {
      const find = vi.spyOn(payload.db, 'find')

      const { data } = await download(busy)

      expect(data.reviewLog.map(({ reviewNumber }: { reviewNumber: number }) => reviewNumber)).toEqual(
        Array.from({ length: ENTRIES }, (_, index) => index + 1),
      )
      const sizes = await Promise.all(find.mock.results.map(async ({ value }) => (await value).docs.length))
      expect(Math.max(...sizes)).toBeLessThanOrEqual(1000)
    }, 60_000)

    test('is deleted while the learner waits', async () => {
      const started = Date.now()

      expect(await service.deleteOwnAccount(busy, PASSWORD)).toEqual({ kind: 'deleted' })

      expect(Date.now() - started).toBeLessThan(10_000)
      expect(Object.values(await rowsNaming(payload, busy.id)).every((count) => count === 0)).toBe(true)
    }, 60_000)
  })
})
