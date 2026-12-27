// @vitest-environment node
import { sql } from '@payloadcms/db-postgres/drizzle'
import type { CollectionSlug, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { createAccount, everyTable, type TestAccount } from '@/features/account/test-support/accounts'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

/** Deleting an exam task (#185) on a real Postgres: refused once a learner has answered it, so no answer is lost. */
describe.skipIf(!process.env.DATABASE_URL)('deleting an exam task (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let api: ReturnType<typeof restApi>
  let admin: ApiAccount
  let learner: TestAccount
  let form: number
  let made = 0

  const AT = '2026-12-01T09:00:00.000Z'

  const make = async (collection: CollectionSlug, data: Record<string, unknown>, options: object = {}) =>
    Number((await payload.create({ collection, data, overrideAccess: true, ...options } as never)).id)

  /** A task of its own, so that no other test's answer is on it. */
  const task = (title = `Aufgabe ${(made += 1)}`) =>
    make('exam-tasks', { level: 'A2', part: 'lesen-2', pool: 'practice', title, topic: 'freizeit' }, { draft: true })

  const attempt = (data: Record<string, unknown>) => make('exam-attempts', { day: AT, learner: learner.id, ...data })

  const letter = (data: Record<string, unknown>) =>
    make('exam-submissions', { learner: learner.id, mode: 'practice', round: 1, state: 'draft', text: 'Hallo', version: 1, ...data })

  const spoken = (taskId: number) => make('exam-speaking-answers', { learner: learner.id, round: 1, state: 'draft', task: taskId })

  /** Every kind of answer a learner can give to a task. */
  const answers: Record<string, (taskId: number) => Promise<unknown>> = {
    'a task answered on the screen': (id) => attempt({ kind: 'items', task: id }),
    'a speaking task done on a day': (id) => attempt({ kind: 'speaking', task: id }),
    'a mock exam that holds the task': (id) => attempt({ form, finishedAt: AT, formTasks: [{ id, items: 1, part: 'lesen-2' }], kind: 'mock' }),
    'a letter': (id) => letter({ task: id }),
    'a letter written by hand': async (id) =>
      make('exam-handwritings', { learner: learner.id, letter: await letter({ task: await task() }), state: 'draft', task: id }),
    'a spoken answer': async (id) => {
      const answer = await spoken(id)
      await make('exam-recordings', { answer, bytes: 1, index: 0, kind: 'step', learner: learner.id, seconds: 1, sentAt: AT, transcription: 'waiting', type: 'audio/webm' })
    },
    'a conversation with the AI partner': async (id) => {
      const answer = await spoken(id)
      await make('exam-conversation-turns', { answer, index: 0, learner: learner.id, speaker: 'partner', state: 'done', text: 'Guten Tag.' })
    },
    'a dictation': (id) => make('exam-dictations', { given: 'Um zehn', learner: learner.id, sentence: 0, sentenceHash: 'a'.repeat(64), task: id }),
  }

  interface Database {
    execute(query: ReturnType<typeof sql>): Promise<{ rows: Record<string, unknown>[] }>
    transaction<T>(work: (tx: Database) => Promise<T>): Promise<T>
  }
  const database = () => (payload.db as unknown as { drizzle: Database }).drizzle

  const titleOf = async (id: number) => (await payload.findByID({ collection: 'exam-tasks', draft: true, id, overrideAccess: true })).title
  const exists = async (id: number) =>
    (await payload.count({ collection: 'exam-tasks', overrideAccess: true, where: { id: { equals: id } } })).totalDocs === 1
  const remove = (id: number) => api.call('DELETE', `exam-tasks/${id}`, admin)
  const refusal = (title: string, key?: string) =>
    `The exam task “${title}”${key ? ` (${key})` : ''} can’t be deleted: learners have answered it, and their answers and results would be lost. Unpublish it instead.`

  beforeAll(async () => {
    ;({ close, payload } = await realPayload('taskdelete185'))
    api = restApi(payload)
    admin = await api.account('deleting admin', 'admin')
    learner = await createAccount(payload, 'Answering Learner')
    form = await make('exam-forms', { number: 1, tasks: [await task()], title: 'Übungssatz 1' }, { draft: true })
  }, 180_000)

  afterAll(async () => {
    await close?.()
  }, 60_000)

  test.each(Object.keys(answers))('is refused for %s, and changes nothing', async (kind) => {
    const id = await task()
    await answers[kind](id)
    const title = await titleOf(id)
    const before = await everyTable(payload)

    const { body, status } = await remove(id)

    expect(status).toBe(400)
    expect(body.errors).toEqual([{ message: refusal(title) }])
    expect(await everyTable(payload)).toEqual(before)
  })

  test('is done for a task nobody has answered', async () => {
    const id = await task()

    expect((await remove(id)).status).toBe(200)

    expect(await exists(id)).toBe(false)
  })

  test('in bulk refuses the answered tasks by name and import key, and deletes the others', async () => {
    const [answered, unanswered] = [await task('Beantwortet'), await task()]
    await database().execute(sql`UPDATE "exam_tasks" SET "import_key" = 'beispiel-lesen' WHERE "id" = ${answered}`)
    const letterId = await letter({ task: answered })

    const { body } = await api.call('DELETE', `exam-tasks?where[id][in]=${answered},${unanswered}`, admin)

    expect(body.errors).toEqual([expect.objectContaining({ id: answered, message: refusal('Beantwortet', 'beispiel-lesen') })])
    expect(body.docs.map(({ id }: { id: number }) => id)).toEqual([unanswered])
    expect([await exists(answered), await exists(unanswered)]).toEqual([true, false])
    expect(await payload.findByID({ collection: 'exam-submissions', depth: 0, id: letterId, overrideAccess: true })).toMatchObject({ task: answered })
  })

  /** Until a statement of this database waits for another's lock. */
  async function untilOneWaits(): Promise<void> {
    await vi.waitFor(
      async () => {
        const { rows } = await database().execute(
          sql`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        )
        expect(rows).not.toEqual([])
      },
      { interval: 20, timeout: 10_000 },
    )
  }

  const insertLetter = (taskId: number) => sql`
    INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "updated_at", "created_at")
    VALUES (${learner.id}, ${taskId}, 1, 1, 'practice', 'draft', now(), now())`

  test('waits for an answer that is being written, and is then refused', async () => {
    const id = await task('Gleichzeitig')
    let commit = () => {}
    let written = () => {}
    const held = new Promise<void>((resolve) => (commit = resolve))
    const inserted = new Promise<void>((resolve) => (written = resolve))
    const writing = database().transaction(async (tx) => {
      await tx.execute(insertLetter(id))
      written()
      await held
    })
    await inserted
    const deleting = remove(id)
    await untilOneWaits()
    commit()
    await writing

    expect(await deleting).toMatchObject({ body: { errors: [{ message: refusal('Gleichzeitig') }] }, status: 400 })
    expect((await payload.count({ collection: 'exam-submissions', overrideAccess: true, where: { task: { equals: id } } })).totalDocs).toBe(1)
  })

  /** Deletes the task, holding the delete between its look for answers and its last step while `meanwhile` begins. */
  async function whileDeleting(id: number, meanwhile: () => Promise<unknown>) {
    const deleteOne = payload.db.deleteOne.bind(payload.db)
    let release = () => {}
    let reached = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const looked = new Promise<void>((resolve) => (reached = resolve))
    vi.spyOn(payload.db, 'deleteOne').mockImplementationOnce(async (args) => {
      reached()
      await held
      return deleteOne(args)
    })

    const deleting = remove(id)
    await looked
    const writing = meanwhile().then(() => 'stored', () => 'turned away')
    await untilOneWaits()
    release()
    return { deleted: (await deleting).status, written: await writing }
  }

  test('takes no answer once it has looked: none is left without its task', async () => {
    const id = await task()

    expect(await whileDeleting(id, () => database().execute(insertLetter(id)))).toEqual({ deleted: 200, written: 'turned away' })
  })

  test.each(['begun on screen', 'typed in from the answer sheet'])('lets no mock %s hold the task once it has looked', async (how) => {
    const { PayloadMocks } = await import('@/features/exam-area/mock/repository')
    const mocks = new PayloadMocks({ id: learner.id }, async () => payload)
    const id = await task()
    const tasks = [{ id, items: 1, part: 'lesen-2' as const }]
    const at = new Date(AT)

    const outcome = await whileDeleting(id, () =>
      how === 'begun on screen'
        ? mocks.begin({ deadline: at, form, now: at, section: 'lesen', tasks })
        : mocks.typeSheet({ answers: {}, form, now: at, points: 0, results: {}, tasks }),
    )

    expect(outcome).toEqual({ deleted: 200, written: 'turned away' })
  })

  test('gives the same answer when the database itself refuses', async () => {
    const id = await task('Verbunden')
    // A row the check knows nothing of, as a later collection could add it.
    await database().execute(sql`CREATE TABLE "late_answers" ("task_id" integer NOT NULL REFERENCES "exam_tasks" ON DELETE SET NULL)`)
    await database().execute(sql`INSERT INTO "late_answers" VALUES (${id})`)

    const { body, status } = await remove(id)

    expect(status).toBe(400)
    expect(body.errors).toEqual([{ message: refusal('Verbunden') }])
    expect(await exists(id)).toBe(true)
    await database().execute(sql`DROP TABLE "late_answers"`)
  })

  test('knows every table that points at a task', async () => {
    const { rows } = await database().execute(sql`
      SELECT DISTINCT conrelid::regclass::text AS "name" FROM pg_constraint WHERE contype = 'f' AND confrelid = 'exam_tasks'::regclass`)
    // A new one is either what a learner did, which `keepAnsweredExamTask` looks for, or content that may go.
    const answersOfLearners = ['exam_attempts', 'exam_dictations', 'exam_handwritings', 'exam_speaking_answers', 'exam_submissions']
    const content = ['_exam_forms_v_rels', '_exam_tasks_v', 'exam_audio', 'exam_forms_rels', 'import_conflicts_rels', 'payload_locked_documents_rels']
    const partsOfTheTask = (name: string) => name.startsWith('exam_tasks_')
    expect(rows.map(({ name }) => String(name)).filter((name) => !partsOfTheTask(name)).sort()).toEqual([...answersOfLearners, ...content].sort())
  })
})
