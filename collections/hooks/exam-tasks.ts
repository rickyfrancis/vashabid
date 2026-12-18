import type { CollectionBeforeDeleteHook, CollectionBeforeOperationHook, CollectionBeforeValidateHook } from 'payload'
import { ValidationError } from 'payload'

import { taskOfDocument } from '../../src/lib/exam-import/imported-exam'
import { checkStoredExamTask } from '../../src/lib/exam-import/schema'
import { isWorterImport } from '../../src/lib/worter-import/context'
import { valueFromUpdate } from './content'
import { imageLicenseProblem } from './image-license'

const restoresAsDraftContext = 'examTaskRestoredAsDraft'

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
 * Removes a listening task's dictations (#146) before the task is deleted. The generated foreign key is
 * `ON DELETE SET NULL` on a `NOT NULL` column, so Postgres would refuse the delete; passed `req`, they share its
 * transaction.
 */
export const removeExamTaskDictations: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({ collection: 'exam-dictations', overrideAccess: true, req, where: { task: { equals: id } } })
}
