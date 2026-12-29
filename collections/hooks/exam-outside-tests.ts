import { sql } from '@payloadcms/db-postgres/drizzle'
import type { CollectionBeforeDeleteHook, CollectionBeforeValidateHook } from 'payload'

import { sourceOf } from '../../src/features/exam-area/sheets/source'
import { transactionOf } from '../../src/lib/worter-import/conflict-lock'
import { refuse } from './refuse'

/**
 * A test an admin prepares gets what follows from its link or book name as a learner's does: the source, the video and
 * the key by which two entries are the same test (#256).
 */
export const deriveTestSource: CollectionBeforeValidateHook = ({ data, originalDoc }) => {
  const update = (data ?? {}) as Record<string, unknown>
  if (update.address === undefined && update.name === undefined) return data
  const address = String(update.address ?? originalDoc?.address ?? '')
  const source = sourceOf(address, String(update.name ?? originalDoc?.name ?? ''))
  if (!source) refuse('The address must be an http(s) link or the name of a book.')
  return { ...update, ...source }
}

/**
 * Refuses to delete a test that sheets were done of (#256): they would lose what they are of. The row is locked first,
 * so no sheet begins between the check and the delete. Deleting an account takes its sheets before its tests.
 */
export const keepTestWithSheets: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const database = await transactionOf(req.payload, req)
  if (!database) return
  const test = Number(id)
  await database.execute(sql`SELECT "id" FROM "exam_outside_tests" WHERE "id" = ${test} FOR UPDATE`)
  const { rows } = await database.execute(sql`SELECT EXISTS (SELECT 1 FROM "exam_attempts" WHERE "outside_test_id" = ${test}) AS "used"`)
  if (rows[0]?.used) refuse('This test can’t be deleted: learners have answer sheets of it.')
}
