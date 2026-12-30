import { sql } from '@payloadcms/db-postgres/drizzle'
import type { CollectionSlug, Payload } from 'payload'

import type { AccountFeature } from '@/features/account-features/features'
import type { ExamKey } from '@/features/exams/registry'
import { SEED_CONTEXT_FLAG } from '../../../../collections/hooks/users'

export const PASSWORD = 'a-long-enough-password'

export interface TestAccount {
  email: string
  id: number
}

/** The content the accounts' data points at. */
export interface TestContent {
  /** An exam task whose title tells what happens in it. */
  examForm: number
  examTask: number
  example: number
  exercise: number
  partner: number
  sentence: number
  topic: number
  word: number
}

type Row = Record<string, unknown>
interface Executor {
  execute(query: ReturnType<typeof sql>): Promise<{ rows: Row[] }>
}

const database = (payload: Payload) => (payload.db as unknown as { drizzle: Executor }).drizzle

async function make(payload: Payload, collection: CollectionSlug, data: Row, options: Row = {}): Promise<number> {
  const { id } = await payload.create({ collection, data, overrideAccess: true, ...options } as never)
  return Number(id)
}

export async function createAccount(
  payload: Payload,
  name: string,
  {
    accountStatus = 'active',
    addressConfirmed = false,
    exams = [],
    features = [],
    role = 'learner',
    uiLocale = 'bn',
  }: { accountStatus?: string; addressConfirmed?: boolean; exams?: ExamKey[]; features?: AccountFeature[]; role?: string; uiLocale?: 'bn' | 'en' } = {},
): Promise<TestAccount> {
  const email = `${name.toLowerCase().replaceAll(' ', '-')}@example.com`
  const id = await make(
    payload,
    'users',
    { accountStatus, addressConfirmed, displayName: name, email, exams, features, password: PASSWORD, role, supportMode: 'both', uiLocale },
    // Without the seed's mark every new account is a learner; a visitor's sign-ups are limited.
    { context: { [SEED_CONTEXT_FLAG]: true }, user: { accountStatus: 'active', collection: 'users', id: 0, role: 'admin' } },
  )
  return { email, id }
}

export async function createContent(payload: Payload): Promise<TestContent> {
  const word = (headword: string, lemma: string) =>
    make(payload, 'words', {
      _status: 'published',
      cefrLevel: 'A1',
      english: { meanings: [{ meaning: 'beach' }] },
      headword,
      lemma,
      slug: lemma.toLowerCase(),
      wordType: 'noun',
    })
  const draft = { draft: true }
  const [first, partner] = [await word('der Strand', 'Strand'), await word('die Angst', 'Angst')]
  const topic = await make(payload, 'grammar-topics', { englishTitle: 'Dative', name: 'Dativ', slug: 'dativ' }, draft)
  const examTask = await make(payload, 'exam-tasks', { level: 'A2', part: 'lesen-2', pool: 'practice', title: 'Alle finden einen Kurs', topic: 'freizeit' }, draft)
  return {
    examForm: await make(payload, 'exam-forms', { number: 7, tasks: [examTask], title: 'Übungssatz 7' }, draft),
    examTask,
    example: await make(payload, 'examples', { germanSentence: 'Der Strand ist lang.', kind: 'learner-sentence', word: first }, draft),
    exercise: await make(payload, 'grammar-exercises', { prompt: 'Ich helfe ___ Mann.', topic }, draft),
    partner,
    sentence: await make(payload, 'reading-pool', { germanSentence: 'Wir gehen an den Strand.' }, draft),
    topic,
    word: first,
  }
}

const AT = '2026-12-01T09:00:00.000Z'
const state = { difficulty: 5, due: AT, elapsedDays: 0, lapses: 0, learningStep: 0, reps: 1, scheduledDays: 3, stability: 3, state: 'review' }

/** Gives the account a row in every collection that names a user. */
export async function fillAccount(payload: Payload, { email, id }: TestAccount, content: TestContent): Promise<void> {
  const own = { learner: id }
  await make(payload, 'learner-profiles', {
    dailyStudyTarget: '20',
    germanLevel: 'A2',
    learningGoal: 'work',
    practiceStyle: 'mixed',
    primarySupportLanguage: 'bn',
    user: id,
  })
  for (const word of [content.word, content.partner]) {
    await make(payload, 'vocabulary', { ...own, addedAt: AT, addedHow: 'added-from-page', word })
  }
  await make(payload, 'learner-hooks', { ...own, keyword: `strand of ${email}`, scene: 'Hair on the beach.', word: content.word })
  const card = await make(payload, 'review-cards', {
    ...own,
    ...state,
    cardType: 'collocation',
    gapped: 'word',
    lastExample: content.example,
    partner: content.partner,
    word: content.word,
  })
  await make(
    payload,
    'review-logs',
    { ...own, after: state, before: state, card, example: content.example, rating: 'good', reviewNumber: 1, reviewedAt: AT, word: content.word },
    { user: { accountStatus: 'active', collection: 'users', id, role: 'learner' } },
  )
  // A mistake card (#147) holds what the learner wrote.
  const mistake = await make(payload, 'review-cards', {
    ...own,
    ...state,
    cardType: 'mistake',
    mistake: { better: 'weil ich krank bin', passage: `Fehler von ${email}`, source: 'letter:1:0', whyEnglish: 'The verb goes last.', whyGerman: 'Das Verb steht am Ende.' },
  })
  await make(
    payload,
    'review-logs',
    { ...own, after: state, before: state, card: mistake, rating: 'good', reviewNumber: 2, reviewedAt: AT },
    { user: { accountStatus: 'active', collection: 'users', id, role: 'learner' } },
  )
  const outcome = { answeredAt: AT, correct: true, itemsRight: 1, itemsTotal: 1 }
  await make(payload, 'exercise-results', { ...own, ...outcome, attempts: [outcome], exercise: content.exercise, grading: 'exact' })
  await make(payload, 'grammar-done-marks', { ...own, done: true, topic: content.topic })
  await make(payload, 'read-marks', { ...own, sentence: content.sentence })
  await make(payload, 'exam-study-marks', { ...own, letterKey: 'heizung' })
  await make(payload, 'exam-study-attempts', { ...own, letterKey: 'heizung', state: 'failed', take: `take-${id}`, text: `Brief von ${email}` })
  await make(payload, 'shadowed-sentences', { ...own, day: '2026-12-01T00:00:00.000Z', rating: 'ok', sentence: 'Der Strand ist lang.' })
  await make(payload, 'voice-samples', {
    ...own,
    agreedAt: AT,
    bytes: 1652,
    file: `no-such-file-of-${id}.webm`,
    seconds: 61,
    sentAt: AT,
    step: 'read-aloud',
    type: 'audio/webm',
  })
  await make(payload, 'progress-snapshots', { ...own, day: '2026-12-01T00:00:00.000Z', wordsLearning: 2 })
  await make(payload, 'ai-consents', { ...own, givenAt: AT, provider: 'fake' })
  const tokens = { cacheReadTokens: 0, cacheWriteTokens: 0, inputTokens: 40, outputTokens: 25 }
  await make(payload, 'ai-usage', { ...own, ...tokens, costUsd: 0.00066, day: '2026-12-01', model: 'fake', outcome: 'answered', provider: 'fake', purpose: 'grading' })

  // With the settings and what is kept for readiness, the weekly email and the exam day (#161).
  await make(payload, 'exam-profiles', {
    ...own,
    dayPhrases: [1, 2],
    examDate: '2026-12-31T00:00:00.000Z',
    examPath: true,
    minutesPerDay: 60,
    mockSkipped: '2026-12-01T00:00:00.000Z',
    practised: { '2026-12-01': 45 },
    sheetBirthDate: '2000-01-31T00:00:00.000Z',
    sheetCentre: 'Musterprüfstelle',
    sheetFirstName: 'Maria',
    sheetLook: 'grey',
    sheetName: 'Mustermann',
    sheetTown: 'Musterstadt',
    weeklyEmail: true,
    weeklyEmailWeek: '2026-W49',
  })
  await make(payload, 'exam-attempts', { ...own, day: '2026-12-01T00:00:00.000Z', kind: 'paper', name: `paper of ${email}`, sprechen: 74.5 })
  await make(payload, 'exam-attempts', {
    ...own, answeredAt: { 0: 1, 1: 2 }, answers: { 0: 'a', 1: 'x' }, asked: [0, 1], attemptNumber: 1, day: '2026-12-02T00:00:00.000Z', finishedAt: AT, kind: 'items',
    mode: 'exam', part: 'lesen-2', results: { 0: true, 1: false }, startedAt: AT, task: content.examTask,
  })
  // A mock exam (#151), closed, with its letter below.
  const mock = await make(payload, 'exam-attempts', {
    ...own, answeredAt: { 21: 3 }, answers: { 21: 'b' }, attemptNumber: 1, day: '2026-12-03T00:00:00.000Z', finishedAt: AT, form: content.examForm,
    formTasks: [{ id: content.examTask, items: 1, part: 'lesen-2' }], hoerenLesen: 1, kind: 'mock', played: [content.examTask], results: { 21: true }, schreiben: 12, section: null,
    sectionStartedAt: AT, sprechen: 80, startedAt: AT,
  })
  // A test from outside the site with a sheet of it (#256), which has to go before the test.
  const outside = await make(payload, 'exam-outside-tests', { ...own, address: `Buch von ${email}`, answerKey: { 1: { right: 'a' } }, name: 'Test 1', parts: ['hoeren-1'] })
  await make(payload, 'exam-attempts', {
    ...own, answeredAt: { 1: 5 }, answers: { 1: 'a' }, attemptNumber: 1, day: '2026-12-04T00:00:00.000Z', finishedAt: AT, kind: 'sheet', outsideTest: outside, results: { 1: true },
    sheet: { header: { surname: 'Mustermann' }, leftOut: true, parts: ['hoeren-1'], reasons: { 2: 'trap' } }, startedAt: AT,
  })
  await make(payload, 'exam-dictations', { ...own, given: `Diktat von ${email}`, isRight: false, sentence: 1, sentenceHash: 'a'.repeat(64), task: content.examTask })

  const judged = { level: 'A2', quotes: ['Brief'], reason: { english: 'Short.', german: 'Kurz.' } }
  const letter = await make(payload, 'exam-submissions', {
    ...own,
    ...{ gradingVersion: '1', model: 'fake', provider: 'fake' },
    ...{ claimedAt: AT, handedInAt: AT, lease: 'a lease', leaseUntil: AT, revision: 'a-revision' },
    mode: 'practice',
    plan: { closing: 'Gruß', greeting: 'Hallo', points: ['', '', '', ''] },
    mock,
    round: 1,
    state: 'done',
    text: `Brief von ${email}`,
    personPoints: {
      enteredAt: AT,
      notes: { communication: '', correctness: `Notiz zu ${email}`, task: '', vocabulary: '' },
      points: { communication: 2, correctness: 1, task: 3, vocabulary: 2 },
      role: 'teacher',
    },
    task: content.examTask,
    verdict: { aboutTask: true, communication: judged, correctness: judged, corrections: [], task: judged, vocabulary: judged },
    version: 1,
  })
  const handwriting = await make(payload, 'exam-handwritings', {
    ...own,
    ...{ claimedAt: AT, gradingVersion: '1', lease: 'a lease', leaseUntil: AT, model: 'fake', provider: 'fake' },
    filledIn: true,
    letter,
    photosGoneAt: null,
    state: 'done',
    task: content.examTask,
    verdict: { readable: true, text: `Gelesen von ${email}` },
  })
  await make(payload, 'exam-letter-photos', {
    ...own,
    ...{ file: `no-such-photo-of-${id}.jpg`, take: 'a-take' },
    bytes: 2048,
    handwriting,
    index: 1,
    sentAt: AT,
  })

  const spoken = await make(payload, 'exam-speaking-answers', {
    ...own,
    ...{ gradingVersion: '1', handedInAt: AT, model: 'fake', provider: 'fake' },
    ...{ claimedAt: AT, lease: 'a lease', leaseUntil: AT },
    // Given in the mock exam (#151).
    mock,
    round: 1,
    state: 'done',
    task: content.examTask,
    verdict: { tooShort: true },
  })
  await make(payload, 'exam-recordings', {
    ...own,
    ...{ lease: 'a lease', leaseUntil: AT, revision: 'a-revision', take: 'a-take' },
    answer: spoken,
    bytes: 1652,
    confirmedAt: AT,
    file: `no-such-recording-of-${id}.webm`,
    heard: { languageProbability: 0.9, seconds: 2, words: [{ end: 0.5, start: 0.1, word: 'Hallo' }] },
    heardText: 'Hallo',
    index: 0,
    kind: 'step',
    seconds: 2,
    sentAt: AT,
    text: `Hallo von ${email}`,
    transcription: 'done',
    type: 'audio/webm',
  })
  await make(payload, 'exam-conversation-turns', {
    ...own,
    ...{ claimedAt: AT, lease: 'a lease', leaseUntil: AT, take: 'a-turn' },
    answer: spoken,
    index: 0,
    speaker: 'learner',
    spoken: true,
    state: 'done',
    text: 'Wollen wir zusammen kochen?',
  })

  await make(payload, 'account-links', { expiresAt: AT, kind: 'confirm-address', tokenHash: `hash of the link of ${id}`, user: id })

  const user = { relationTo: 'users', value: id }
  await payload.db.create({ collection: 'payload-preferences', data: { key: 'collection-words', user, value: { limit: 10 } } })
  await payload.db.create({ collection: 'payload-locked-documents', data: { document: { relationTo: 'words', value: content.word }, user } })
}

/** A report about the word, sent by this account, or by a visitor. */
export function sendFeedback(
  payload: Payload,
  content: TestContent,
  data: { email?: string; message: string },
  sender: { id: number; role?: string } | null,
): Promise<number> {
  const about = { contentType: 'word', feedbackType: 'other', related: { relationTo: 'words', value: content.word }, relatedSlug: 'strand' }
  const user = sender && { accountStatus: 'active', collection: 'users', id: sender.id, role: sender.role ?? 'learner' }
  return make(payload, 'feedback', { ...about, submitterLocale: 'bn', ...data }, { user })
}

/** Every row of every table, as JSON, to compare the whole database before and after. */
export async function everyTable(payload: Payload): Promise<Record<string, string[]>> {
  const { rows } = await database(payload).execute(sql`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name
  `)
  const tables: Record<string, string[]> = {}
  for (const { name } of rows) {
    const { rows: found } = await database(payload).execute(
      sql`SELECT to_jsonb(t)::text AS row FROM ${sql.identifier(String(name))} t ORDER BY 1`,
    )
    tables[String(name)] = found.map(({ row }) => String(row))
  }
  return tables
}

/** How many rows of each foreign key to `users` name this account, keyed `table.column`. */
export async function rowsNaming(payload: Payload, id: number): Promise<Record<string, number>> {
  const { rows } = await database(payload).execute(sql`
    SELECT c.conrelid::regclass::text AS "table", a.attname AS "column"
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass ORDER BY 1, 2
  `)
  const counts: Record<string, number> = {}
  for (const { column, table } of rows) {
    const { rows: counted } = await database(payload).execute(
      sql`SELECT count(*)::int AS n FROM ${sql.identifier(String(table))} WHERE ${sql.identifier(String(column))} = ${id}`,
    )
    counts[`${table}.${column}`] = Number(counted[0].n)
  }
  return counts
}
