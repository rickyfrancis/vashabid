import { expect, type APIRequestContext } from '@playwright/test'
import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'

/**
 * An exam learner's history (#174): finished tasks, a mock exam, letters and spoken parts with their grades, written
 * straight to the database, as grading them would take an AI. All invented.
 */

const DAY = 86_400_000

/**
 * The database of the app under test. Run by hand it is named in `.env.local`, which the tests don't read by themselves.
 * A gate run (CI, or a server started for it) has to name it: a guess could write to another database (#184).
 */
function database() {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI || process.env.PLAYWRIGHT_TEST_BASE_URL) throw new Error('DATABASE_URL is not set: name the database of the app under test')
    process.loadEnvFile('.env.local')
  }
  return drizzle(process.env.DATABASE_URL!)
}

const close = (db: ReturnType<typeof database>) => (db as unknown as { $client: { end(): Promise<void> } }).$client.end()
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()

/** Copies of example tasks for practice, and a form for the mock exam; `remove` takes them away again. */
export async function examTasks(request: APIRequestContext) {
  const made: string[] = []
  const copy = async (key: string) => {
    const found = await request.get(`/api/exam-tasks?depth=0&where[importKey][equals]=${key}`)
    const [doc] = (await found.json()).docs
    expect(doc, `${key} is seeded`).toBeTruthy()
    const task = JSON.parse(JSON.stringify(doc), (name, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(name) ? undefined : value))
    const created = await request.post('/api/exam-tasks', { data: { ...task, _status: 'published', pool: 'practice' } })
    expect(created.status(), await created.text()).toBe(201)
    const id = (await created.json()).doc.id as number
    made.push(`/api/exam-tasks/${id}`)
    return id
  }
  const tasks = {
    hoeren: await copy('beispiel-hoeren-1'),
    lesen: await copy('beispiel-lesen-3'),
    schreiben: await copy('beispiel-schreiben'),
    sprechen: await copy('beispiel-sprechen-1'),
  }
  return { paths: made, tasks }
}

export type ExamTasks = Awaited<ReturnType<typeof examTasks>>['tasks']

const judged = (level: string) => ({ level, quotes: ['ich bin'], reason: { english: 'An invented reason.', german: 'Ein erfundener Grund.' } })
const letter = { aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [], task: judged('B1-good'), vocabulary: judged('A2-good') }
const spoken = { aboutTask: true, better: [], correctness: judged('A2'), fluency: judged('A2'), mistakes: [], tasks: { '1A': judged('B1'), '1B': judged('B1') }, vocabulary: judged('A2') }
const rightOf = (count: number, right: number) => JSON.stringify(Object.fromEntries(Array.from({ length: count }, (_, index) => [index, index < right])))

export async function examHistory(learner: number, tasks: ExamTasks) {
  const db = database()
  try {
    for (const [task, part, days, right] of [[tasks.lesen, 'lesen-3', 12, 16], [tasks.hoeren, 'hoeren-1', 9, 13]] as const) {
      await db.execute(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "task_id", "part", "attempt_number", "day", "started_at", "finished_at", "results", "updated_at", "created_at")
        VALUES (${learner}, 'items', ${task}, ${part}, 1, ${ago(days)}::timestamptz, ${ago(days)}::timestamptz, ${ago(days)}::timestamptz, ${rightOf(20, right)}::jsonb, now(), now())`)
    }
    const form = await db.execute(sql`INSERT INTO "exam_forms" ("number", "title", "_status", "updated_at", "created_at")
      VALUES (${900 + Math.floor(Math.random() * 90)}, 'Modelltest der Proben', 'published', now(), now()) RETURNING "id"`)
    const formId = Number(form.rows[0].id)
    const formTasks = [{ id: tasks.hoeren, items: 2, part: 'hoeren-1' }, { id: tasks.lesen, items: 2, part: 'lesen-3' }]
    await db.execute(sql`INSERT INTO "exam_attempts" ("learner_id", "kind", "form_id", "attempt_number", "day", "started_at", "finished_at", "form_tasks", "results", "schreiben", "sprechen", "updated_at", "created_at")
      VALUES (${learner}, 'mock', ${formId}, 1, ${ago(6)}::timestamptz, ${ago(6)}::timestamptz, ${ago(6)}::timestamptz, ${JSON.stringify(formTasks)}::jsonb, ${rightOf(4, 3)}::jsonb, 12, 61, now(), now())`)
    for (const [round, days] of [[1, 5], [2, 3]]) {
      await db.execute(sql`INSERT INTO "exam_submissions" ("learner_id", "task_id", "round", "version", "mode", "state", "plan", "text", "revision", "verdict", "handed_in_at", "updated_at", "created_at")
        VALUES (${learner}, ${tasks.schreiben}, ${round}, 1, 'practice', 'done', '{}'::jsonb, 'Text', 'r', ${JSON.stringify(letter)}::jsonb, ${ago(days)}::timestamptz, now(), now())`)
    }
    for (const [round, days] of [[1, 8], [2, 4], [3, 2]]) {
      await db.execute(sql`INSERT INTO "exam_speaking_answers" ("learner_id", "task_id", "round", "state", "verdict", "handed_in_at", "updated_at", "created_at")
        VALUES (${learner}, ${tasks.sprechen}, ${round}, 'done', ${JSON.stringify(spoken)}::jsonb, ${ago(days)}::timestamptz, now(), now())`)
    }
    return formId
  } finally {
    await close(db)
  }
}

/** The letters and spoken parts written to the database for these tasks: a task with one can't be deleted. */
export async function removeAnswers(tasks: ExamTasks) {
  const db = database()
  try {
    await db.execute(sql`DELETE FROM "exam_submissions" WHERE "task_id" = ${tasks.schreiben}`)
    await db.execute(sql`DELETE FROM "exam_speaking_answers" WHERE "task_id" = ${tasks.sprechen}`)
  } finally {
    await close(db)
  }
}

export async function removeForm(id: number) {
  const db = database()
  try {
    const { rowCount } = await db.execute(sql`DELETE FROM "exam_forms" WHERE "id" = ${id}`)
    if (rowCount !== 1) throw new Error(`The exam form ${id} of the test was not removed`)
  } finally {
    await close(db)
  }
}

/** Removes a task a test made. One a learner has answered stays (#185): unpublished, so that no later test is given it. */
export async function removeExamTask(request: APIRequestContext, id: number) {
  const deleted = await request.delete(`/api/exam-tasks/${id}`)
  if (deleted.ok()) return
  const unpublished = await request.patch(`/api/exam-tasks/${id}`, { data: { _status: 'draft' } })
  expect(unpublished.ok(), await unpublished.text()).toBe(true)
}
