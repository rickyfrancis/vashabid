// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, type TestAccount } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { Evidence } from './readiness'
import type { PayloadReadinessEvidence } from './evidence-repository'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** What readiness is counted from (#161), on a real Postgres: first attempts count, repeats are there but don't. */
describe.skipIf(!process.env.DATABASE_URL)('the evidence of readiness (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let of: (account: TestAccount) => PayloadReadinessEvidence
  let learner: TestAccount
  let other: TestAccount
  let made = 0
  const tasks = { hoeren: 9101, lesen: 9102, schreiben: 9103, sprechen: 9104 }

  const run = (query: ReturnType<typeof sql>) => (payload.db as unknown as { drizzle: { execute(q: unknown): Promise<{ rows: Record<string, unknown>[] }> } }).drizzle.execute(query)

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('readiness161'))
    const { PayloadReadinessEvidence: Repository } = await import('./evidence-repository')
    of = (account) => new Repository({ id: account.id }, async () => payload)
    await createAccount(payload, 'First Admin', { role: 'admin' })
    for (const [part, id] of [['hoeren-1', tasks.hoeren], ['lesen-1', tasks.lesen], ['schreiben', tasks.schreiben], ['sprechen-1', tasks.sprechen]] as const) {
      await run(sql`INSERT INTO "exam_tasks" ("id", "title", "part") VALUES (${id}, 'A task', ${part})`)
    }
  }, 180_000)
  afterAll(() => close?.())
  beforeEach(async () => {
    made += 1
    learner = await createAccount(payload, `Ready ${made}`, { exams: ['dtz-b1', 'lid'], features: [] })
    other = await createAccount(payload, `Other ${made}`, { exams: ['dtz-b1', 'lid'], features: [] })
  })

  const items = (who: TestAccount, task: number, part: string, number: number, finished: string, results: Record<string, boolean>) =>
    run(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "task_id", "part", "attempt_number", "day", "started_at", "finished_at", "results", "updated_at", "created_at")
      VALUES (${who.id}, 'items', ${task}, ${part}, ${number}, ${finished}::timestamptz, ${finished}::timestamptz, ${finished}::timestamptz, ${JSON.stringify(results)}::jsonb, now(), now())`)

  async function mock(who: TestAccount, number: number, day: string, { results, schreiben = null, sprechen = null }: { results: Record<string, boolean>; schreiben?: null | number; sprechen?: null | number }) {
    const formTasks = [{ id: tasks.hoeren, items: 2, part: 'hoeren-1' }, { id: tasks.lesen, items: 2, part: 'lesen-1' }, { id: tasks.schreiben, items: 0, part: 'schreiben' }]
    const { rows } = await run(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "attempt_number", "day", "started_at", "finished_at", "form_tasks", "results", "schreiben", "sprechen", "updated_at", "created_at")
      VALUES (${who.id}, 'mock', ${number}, ${`${day}T00:00:00.000Z`}::timestamptz, ${`${day}T08:00:00.000Z`}::timestamptz, ${`${day}T10:00:00.000Z`}::timestamptz,
        ${JSON.stringify(formTasks)}::jsonb, ${JSON.stringify(results)}::jsonb, ${schreiben}, ${sprechen}, now(), now()) RETURNING "id"`)
    return Number(rows[0].id)
  }

  const judged = (level: string) => ({ level, quotes: ['ich bin'], reason: { english: 'Why.', german: 'Warum.' } })
  /** 5 + 4 + 2 + 3: 14 points. */
  const verdict = { aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [], task: judged('B1-good'), vocabulary: judged('A2-good') }
  /** 2 + 2 + 2 + 2: 8 points. */
  const personPoints = { enteredAt: '2026-06-05T10:00:00.000Z', notes: { communication: '', correctness: '', task: '', vocabulary: '' }, points: { communication: 2, correctness: 2, task: 2, vocabulary: 2 }, role: 'teacher' }

  async function letter(who: TestAccount, { mockId = null, person = false, round = 1, tooShort = false, version = 1, when }: { mockId?: null | number; person?: boolean; round?: number; tooShort?: boolean; version?: number; when: string }) {
    await run(sql`INSERT INTO "exam_submissions" ("learner_id", "task_id", "mock_id", "round", "version", "mode", "state", "plan", "text", "revision", "verdict", "person_points", "handed_in_at", "updated_at", "created_at")
      VALUES (${who.id}, ${tasks.schreiben}, ${mockId}, ${round}, ${version}, 'practice', 'done', '{}'::jsonb, 'Text', 'r', ${JSON.stringify(tooShort ? { tooShort: true } : verdict)}::jsonb,
        ${person ? JSON.stringify(personPoints) : null}::jsonb, ${when}::timestamptz, now(), now())`)
  }

  /** Teil 1: 1A and 1B (5 each) at B1, the three language criteria (10, 15, 15) at A2: 4 + 4 + 4 + 6 + 6 = 24 of 50. */
  const spoken = { aboutTask: true, better: [], correctness: judged('A2'), fluency: judged('A2'), mistakes: [], tasks: { '1A': judged('B1'), '1B': judged('B1') }, vocabulary: judged('A2') }
  const answer = (who: TestAccount, round: number, when: string, mockId: null | number = null) =>
    run(sql`INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "mock_id", "round", "state", "verdict", "handed_in_at", "updated_at", "created_at")
      VALUES (${who.id}, ${tasks.sprechen}, ${mockId}, ${round}, 'done', ${JSON.stringify(spoken)}::jsonb, ${when}::timestamptz, now(), now())`)

  const ofArea = (evidence: Evidence[], area: Evidence['area']) => evidence.filter((each) => each.area === area)

  test('practice tasks of Hören and Lesen: the first attempt counts, the attempt of the wrong ones again does not', async () => {
    await items(learner, tasks.hoeren, 'hoeren-1', 1, '2026-06-01T10:00:00.000Z', { 0: true, 1: false, 2: true, 3: true })
    await items(learner, tasks.hoeren, 'hoeren-1', 2, '2026-06-04T10:00:00.000Z', { 1: true })
    await items(learner, tasks.lesen, 'lesen-1', 1, '2026-06-02T10:00:00.000Z', { 0: false, 1: false })
    await items(other, tasks.lesen, 'lesen-1', 1, '2026-06-02T10:00:00.000Z', { 0: true, 1: true })
    const evidence = await of(learner).evidence()
    expect(ofArea(evidence, 'hoeren')).toEqual([
      { area: 'hoeren', day: '2026-06-01', first: true, kind: 'practice', max: 4, points: 3 },
      { area: 'hoeren', day: '2026-06-04', first: false, kind: 'practice', max: 1, points: 1 },
    ])
    expect(ofArea(evidence, 'lesen')).toEqual([{ area: 'lesen', day: '2026-06-02', first: true, kind: 'practice', max: 2, points: 0 }])
  })

  test('mocks: Hören and Lesen by their items, typed points of Sprechen and Schreiben; a repeat of the form does not count', async () => {
    await mock(learner, 1, '2026-06-01', { results: { 1: true, 2: false, 3: true, 4: true }, schreiben: 12, sprechen: 60 })
    await mock(learner, 2, '2026-06-08', { results: { 1: true, 2: true, 3: true, 4: true }, sprechen: 80 })
    const evidence = (await of(learner).evidence()).filter(({ kind }) => kind === 'mock')
    expect(evidence).toEqual([
      { area: 'hoeren', day: '2026-06-01', first: true, kind: 'mock', max: 2, points: 1 },
      { area: 'lesen', day: '2026-06-01', first: true, kind: 'mock', max: 2, points: 2 },
      { area: 'schreiben', day: '2026-06-01', first: true, kind: 'mock', max: 20, points: 12 },
      { area: 'sprechen', day: '2026-06-01', first: true, kind: 'mock', max: 100, points: 60 },
      { area: 'hoeren', day: '2026-06-08', first: false, kind: 'mock', max: 2, points: 2 },
      { area: 'lesen', day: '2026-06-08', first: false, kind: 'mock', max: 2, points: 2 },
      { area: 'sprechen', day: '2026-06-08', first: false, kind: 'mock', max: 100, points: 80 },
    ])
  })

  test("letters: a person's points where they exist; a second version, a new round and the letter of a repeated mock do not count", async () => {
    const repeated = await mock(learner, 2, '2026-06-06', { results: {} })
    await letter(learner, { when: '2026-06-01T10:00:00.000Z' })
    await letter(learner, { version: 2, when: '2026-06-02T10:00:00.000Z' })
    await letter(learner, { person: true, round: 2, when: '2026-06-03T10:00:00.000Z' })
    await letter(learner, { round: 3, tooShort: true, when: '2026-06-04T10:00:00.000Z' })
    await letter(learner, { mockId: repeated, round: 4, when: '2026-06-06T10:00:00.000Z' })
    await letter(other, { when: '2026-06-01T10:00:00.000Z' })
    expect(ofArea(await of(learner).evidence(), 'schreiben')).toEqual([
      { area: 'schreiben', day: '2026-06-01', first: true, kind: 'letter', max: 20, points: 14 },
      { area: 'schreiben', day: '2026-06-02', first: false, kind: 'letter', max: 20, points: 14 },
      { area: 'schreiben', day: '2026-06-03', first: false, kind: 'letter', max: 20, points: 8 },
      { area: 'schreiben', day: '2026-06-06', first: false, kind: 'letter', max: 20, points: 14 },
    ])
  })

  test("a mock's graded letter stands in for its typed points", async () => {
    const id = await mock(learner, 1, '2026-06-01', { results: {}, schreiben: 3 })
    await letter(learner, { mockId: id, person: true, when: '2026-06-01T10:00:00.000Z' })
    expect(ofArea(await of(learner).evidence(), 'schreiben')).toEqual([{ area: 'schreiben', day: '2026-06-01', first: true, kind: 'letter', max: 20, points: 8 }])
  })

  test('spoken parts: the first round of a task, and the parts of a first mock', async () => {
    const first = await mock(learner, 1, '2026-06-05', { results: {} })
    await answer(learner, 1, '2026-06-01T10:00:00.000Z')
    await answer(learner, 2, '2026-06-02T10:00:00.000Z')
    await answer(learner, 3, '2026-06-05T10:00:00.000Z', first)
    expect(ofArea(await of(learner).evidence(), 'sprechen')).toEqual([
      { area: 'sprechen', day: '2026-06-01', first: true, kind: 'speaking', max: 50, points: 24 },
      { area: 'sprechen', day: '2026-06-02', first: false, kind: 'speaking', max: 50, points: 24 },
      { area: 'sprechen', day: '2026-06-05', first: true, kind: 'mock', max: 50, points: 24 },
    ])
  })

  test('Sprechen of one mock counts once: the typed points first, else its parts done alone as one result', async () => {
    const typed = await mock(learner, 1, '2026-06-01', { results: {}, sprechen: 70 })
    await answer(learner, 1, '2026-06-01T11:00:00.000Z', typed)
    await answer(learner, 2, '2026-06-01T11:10:00.000Z', typed)
    const alone = await mock(learner, 1, '2026-06-03', { results: {} })
    await answer(learner, 3, '2026-06-03T11:00:00.000Z', alone)
    await answer(learner, 4, '2026-06-03T11:10:00.000Z', alone)
    const evidence = await of(learner).evidence()
    expect(ofArea(evidence, 'sprechen')).toEqual([
      { area: 'sprechen', day: '2026-06-01', first: true, kind: 'mock', max: 100, points: 70 },
      { area: 'sprechen', day: '2026-06-03', first: true, kind: 'mock', max: 100, points: 48 },
    ])
    // Three results are needed for Sprechen: one mock is one of them, however it was graded.
    const { readiness } = await import('./readiness')
    expect(readiness(evidence.slice(0, 4), { areas: ['sprechen'], today: '2026-06-02' })[0].now).toBeNull()
  })

  test('within a day the newest is the one that came last by the clock, whatever its kind', async () => {
    await letter(learner, { when: '2026-06-01T12:00:00.000Z' })
    await mock(learner, 1, '2026-06-01', { results: {}, schreiben: 3 })
    expect(ofArea(await of(learner).evidence(), 'schreiben').map(({ kind }) => kind)).toEqual(['mock', 'letter'])
  })

  test('papers: Schreiben and Sprechen, a paper of the same name again as a repeat; Hören and Lesen together are not split', async () => {
    const paper = (day: string, name: null | string) =>
      payload.create({ collection: 'exam-attempts', data: { exam: 'dtz-b1', day: `${day}T00:00:00.000Z`, hoerenLesen: 30, kind: 'paper', learner: learner.id, name, schreiben: 10, sprechen: 70 }, overrideAccess: true })
    await paper('2026-06-01', 'Satz 1')
    await paper('2026-06-03', 'Satz 1')
    await paper('2026-06-04', null)
    const evidence = (await of(learner).evidence()).filter(({ kind }) => kind === 'paper')
    expect(evidence.map(({ area, day, first }) => `${area} ${day} ${first}`)).toEqual([
      'schreiben 2026-06-01 true',
      'sprechen 2026-06-01 true',
      'schreiben 2026-06-03 false',
      'sprechen 2026-06-03 false',
      'schreiben 2026-06-04 true',
      'sprechen 2026-06-04 true',
    ])
  })

  test('a paper entered later for an earlier day is the first of its name, and the later one the repeat', async () => {
    const paper = (day: string) =>
      payload.create({ collection: 'exam-attempts', data: { exam: 'dtz-b1', day: `${day}T00:00:00.000Z`, kind: 'paper', learner: learner.id, name: 'Satz 1', schreiben: 10 }, overrideAccess: true })
    await paper('2026-06-10')
    await paper('2026-06-01')
    expect(ofArea(await of(learner).evidence(), 'schreiben').map(({ day, first }) => `${day} ${first}`)).toEqual(['2026-06-01 true', '2026-06-10 false'])
  })

  test('mistakes: grammar topics of corrections and of wrong items, criteria below B1, and mistake cards by topic', async () => {
    const paragraph = { children: [{ detail: 0, format: 0, mode: 'normal', style: '', text: 'Explained.', type: 'text', version: 1 }], direction: null, format: '', indent: 0, type: 'paragraph', version: 1 }
    const explained = { root: { children: [paragraph], direction: null, format: '', indent: 0, type: 'root', version: 1 } }
    const topic = async (slug: string) =>
      (await payload.create({
        collection: 'grammar-topics',
        data: { _status: 'published', cefrLevel: 'A2', english: { explanations: [{ explanation: explained }] }, englishTitle: slug, importKey: `${slug}-${made}`, lifecycleStatus: 'active', name: slug, order: made, slug: `${slug}-${made}`, summary: 'Explained.' } as never,
        draft: false,
      })).id
    const perfect = await topic('perfekt')
    await run(sql`INSERT INTO "exam_tasks_items" ("_order", "_parent_id", "id", "grammar_topic") VALUES (1, ${tasks.lesen}, ${`item-a-${made}`}, NULL), (2, ${tasks.lesen}, ${`item-b-${made}`}, ${`perfekt-${made}`})`)
    await items(learner, tasks.lesen, 'lesen-1', 1, '2026-06-02T10:00:00.000Z', { 0: false, 1: false })
    await letter(learner, { when: '2026-06-01T10:00:00.000Z' })
    await run(sql`UPDATE "exam_submissions" SET "correction_topics" = ${JSON.stringify([perfect, null])}::jsonb WHERE "learner_id" = ${learner.id}`)
    await answer(learner, 1, '2026-06-01T10:00:00.000Z')
    const { PayloadMistakeCards } = await import('@/features/learning/mistake-cards')
    await new PayloadMistakeCards({ id: learner.id }, async () => payload).make(
      { better: 'Besser.', passage: 'Falsch.', source: 'letter:1:0', topic: perfect, why: { english: 'Why.', german: 'Warum.' } },
      { now: new Date(), topic: 'keep' },
    )

    const found = await of(learner).mistakes(new Date('2026-05-01T00:00:00.000Z'))
    const link = { name: 'perfekt', slug: `perfekt-${made}` }
    expect(found.topics).toEqual([{ source: 'letter', topic: link }, { source: 'item', topic: link }])
    expect(found.mistakeCards).toEqual(new Map([[link.slug, 1]]))
    // The letter: correctness and vocabulary at A2 and A2-good. The spoken part: its three language criteria at A2.
    expect(found.criteria.filter(({ belowB1 }) => belowB1)).toEqual([
      { area: 'schreiben', belowB1: true, criterion: 'correctness' },
      { area: 'schreiben', belowB1: true, criterion: 'vocabulary' },
      { area: 'sprechen', belowB1: true, criterion: 'fluency' },
      { area: 'sprechen', belowB1: true, criterion: 'correctness' },
      { area: 'sprechen', belowB1: true, criterion: 'vocabulary' },
    ])
    // Older ones don't count, and nobody else's.
    expect((await of(learner).mistakes(new Date('2026-07-01T00:00:00.000Z'))).topics).toEqual([])
    expect((await of(other).mistakes(new Date('2026-05-01T00:00:00.000Z'))).criteria).toEqual([])
  })

  test('letters and spoken parts count only where their task is of the exam', async () => {
    await letter(learner, { when: '2026-06-01T10:00:00.000Z' })
    await answer(learner, 1, '2026-06-01T10:00:00.000Z')
    const since = new Date('2026-05-01T00:00:00.000Z')
    const counted = async () => (await of(learner).evidence()).map(({ area }) => area).sort()
    expect(await counted()).toEqual(['schreiben', 'sprechen'])
    expect(new Set((await of(learner).mistakes(since)).criteria.map(({ area }) => area))).toEqual(new Set(['schreiben', 'sprechen']))

    await run(sql`UPDATE "exam_tasks" SET "exam" = 'lid' WHERE "id" IN (${tasks.schreiben}, ${tasks.sprechen})`)
    try {
      expect(await counted()).toEqual([])
      expect((await of(learner).mistakes(since)).criteria).toEqual([])
    } finally {
      await run(sql`UPDATE "exam_tasks" SET "exam" = 'dtz-b1' WHERE "id" IN (${tasks.schreiben}, ${tasks.sprechen})`)
    }
  })

  test('tests of "Leben in Deutschland": the right answers of the questions asked', async () => {
    await run(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "day", "started_at", "finished_at", "asked", "answers", "results", "updated_at", "created_at")
      VALUES (${learner.id}, 'lid', 'lid', '2026-06-02T00:00:00.000Z', '2026-06-02T10:00:00.000Z', '2026-06-02T10:30:00.000Z', '[1, 2, 3]'::jsonb,
        '{"0": "a", "1": "b", "2": null}'::jsonb, '{"0": "a", "1": "c", "2": "d"}'::jsonb, now(), now())`)
    expect(ofArea(await of(learner).evidence(), 'lid')).toEqual([{ area: 'lid', day: '2026-06-02', first: true, kind: 'lid-test', max: 3, points: 1 }])
  })

  test('"Leben in Deutschland" is an area only for an account that may use it, whatever it did before (#213)', async () => {
    const { areasOf } = await import('./service')
    await run(sql`INSERT INTO "exam_attempts" ("learner_id", "exam", "kind", "day", "started_at", "finished_at", "asked", "answers", "results", "updated_at", "created_at")
      VALUES (${learner.id}, 'lid', 'lid', '2026-06-02T00:00:00.000Z', '2026-06-02T10:00:00.000Z', '2026-06-02T10:30:00.000Z', '[1]'::jsonb, '{"0": "a"}'::jsonb, '{"0": "a"}'::jsonb, now(), now())`)
    const areas = async (exams: ('dtz-b1' | 'lid')[]) => (await areasOf({ accountStatus: 'active', exams, id: learner.id }, new Date('2026-06-03T10:00:00Z'), async () => payload)).map(({ area }) => area)
    expect(await areas(['dtz-b1', 'lid'])).toContain('lid')
    expect(await areas(['dtz-b1'])).toEqual(['hoeren', 'lesen', 'schreiben', 'sprechen'])
  })
})
