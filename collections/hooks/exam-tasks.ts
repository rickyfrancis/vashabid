import { sql } from '@payloadcms/db-postgres/drizzle'
import type { CollectionAfterErrorHook, CollectionBeforeDeleteHook, CollectionBeforeOperationHook, CollectionBeforeValidateHook } from 'payload'
import { ValidationError } from 'payload'

import { taskOfDocument } from '../../src/lib/exam-import/imported-exam'
import { checkStoredExamTask } from '../../src/lib/exam-import/schema'
import { transactionOf } from '../../src/lib/worter-import/conflict-lock'
import { isWorterImport } from '../../src/lib/worter-import/context'
import { valueFromUpdate } from './content'
import { imageLicenseProblem } from './image-license'
import { refuse } from './refuse'

const restoresAsDraftContext = 'examTaskRestoredAsDraft'
const taskBeingDeleted = 'examTaskBeingDeleted'

/** Restoring a version as a draft publishes nothing, though the version itself says "published". */
export const markExamTaskRestoredAsDraft: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  req.context[restoresAsDraftContext] = operation === 'restoreVersion' && args.draft === true
  return args
}

/**
 * A published exam task follows the rules its file would have to follow, so
 * a correction in the admin area can't leave an item without its right
 * answer, and its photo has a license name. A draft may break them. The
 * import has checked its bundle already.
 */
export const enforceExamTaskPublication: CollectionBeforeValidateHook = async ({ collection, data, originalDoc, req }) => {
  if (isWorterImport(req.context) || req.context[restoresAsDraftContext] === true) return data
  const update = (data ?? {}) as Record<string, unknown>
  const original = (originalDoc ?? {}) as Record<string, unknown>
  if (valueFromUpdate(update, original, '_status') !== 'published') return data

  const task = { ...original, ...update }
  const checked = checkStoredExamTask({ ...taskOfDocument(task), key: task.importKey ?? 'written-here' })
  const errors =
    'problems' in checked
      ? checked.problems.map(({ field, message }) => ({ message: `${field} ${message}`, path: field.replace(/\[(\d+)\]/g, '.$1') }))
      : []
  if ('value' in checked && 'photo' in checked.value) {
    const problem = await imageLicenseProblem(req, checked.value.photo)
    if (problem) errors.push({ message: problem, path: 'photo' })
  }
  if (errors.length > 0) throw new ValidationError({ collection: collection.slug, errors, id: originalDoc?.id, req })
  return data
}

/**
 * Whether a learner has answered the task: any row that names it, or a mock exam that holds it in its form. A new
 * collection that points at `exam-tasks` belongs here if it keeps what a learner did. Letter photos, recordings and
 * turns of conversations hang on a letter or spoken answer, so those cover them.
 */
const learnerAnswered = (id: number) => sql`
  SELECT EXISTS (SELECT 1 FROM "exam_attempts" WHERE "task_id" = ${id} OR "form_tasks" @> jsonb_build_array(jsonb_build_object('id', ${id}::int)))
    OR EXISTS (SELECT 1 FROM "exam_submissions" WHERE "task_id" = ${id})
    OR EXISTS (SELECT 1 FROM "exam_handwritings" WHERE "task_id" = ${id})
    OR EXISTS (SELECT 1 FROM "exam_speaking_answers" WHERE "task_id" = ${id})
    OR EXISTS (SELECT 1 FROM "exam_dictations" WHERE "task_id" = ${id}) AS "answered"`

/** Says why a task stays, and what to do instead. Never who answered it. */
const answeredTaskMessage = (name: string) =>
  `The exam task ${name} can’t be deleted: learners have answered it, and their answers and results would be lost. Unpublish it instead.`

/**
 * Refuses to delete a task a learner has answered (#185). The database would not: it empties an attempt's or a letter's
 * task. The task's row is locked first, for the rest of the transaction: an answer being written is waited for and then
 * seen, and one that comes later waits and then fails on its foreign key, so none is stored between check and delete.
 */
export const keepAnsweredExamTask: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const database = await transactionOf(req.payload, req)
  if (!database) return
  const task = Number(id)
  const { rows } = await database.execute(sql`SELECT "title", "import_key" FROM "exam_tasks" WHERE "id" = ${task} FOR UPDATE`)
  if (rows.length === 0) return
  const { import_key: key, title } = rows[0]
  const name = `“${String(title)}”${key ? ` (${String(key)})` : ''}`
  req.context[taskBeingDeleted] = name
  const answered = (await database.execute(learnerAnswered(task))).rows[0]?.answered
  if (answered) refuse(answeredTaskMessage(name))
}

/** Postgres refusing to empty a row's task (not null) or to leave a row pointing at none (foreign key). */
const isHeldByAnotherRow = (error: unknown) =>
  ['23502', '23503'].includes((error as { cause?: { code?: string } })?.cause?.code ?? '')

/** The database has the last word: should it refuse the delete, its sender reads the same message, not a 500. */
export const explainRefusedExamTaskDelete: CollectionAfterErrorHook = ({ error, req }) => {
  const name = req.context[taskBeingDeleted]
  if (typeof name !== 'string' || !isHeldByAnotherRow(error)) return
  return { response: { errors: [{ message: answeredTaskMessage(name) }] }, status: 400 }
}
