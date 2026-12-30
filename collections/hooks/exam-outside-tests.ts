import { sql } from '@payloadcms/db-postgres/drizzle'
import type { CollectionAfterChangeHook, CollectionBeforeDeleteHook, CollectionBeforeOperationHook, CollectionBeforeValidateHook } from 'payload'

import { regradeSheets, testSaves } from '../../src/features/exam-area/sheets/key-change'
import { sourceOf } from '../../src/features/exam-area/sheets/source'
import { parseKey } from '../../src/features/exam-area/sheets/stored'
import { lockDocumentInRequest, transactionOf } from '../../src/lib/worter-import/conflict-lock'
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
 * An update waits for any other before Payload reads the test: see `testSaves`. It then takes the row of the test it
 * names, which a learner's check holds while it writes the key of their own test: Payload saves every field it has read,
 * so it must read that key and not the one before. The test comes before its sheets here as it does in a check.
 */
export const takeTestInTurn: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'update') return args
  await lockDocumentInRequest(req.payload, req, testSaves)
  // An id that is none, as a request may send, is left to Payload, which finds nothing by it.
  const id = Number((args as { id?: number | string }).id)
  const database = Number.isSafeInteger(id) ? await transactionOf(req.payload, req) : null
  if (database) await database.execute(sql`SELECT "id" FROM "exam_outside_tests" WHERE "id" = ${id} FOR UPDATE`)
  return args
}

/**
 * A prepared test whose key is another scores its sheets again (#261), whichever way it was changed: on the page of the
 * exam area or here in the admin area. In the transaction of the save.
 */
export const regradeSheetsOfPreparedTest: CollectionAfterChangeHook = async ({ doc, operation, previousDoc, req }) => {
  if (operation !== 'update' || doc.learner) return doc
  const [before, after] = [parseKey(previousDoc?.answerKey), parseKey(doc.answerKey)]
  if (JSON.stringify(before) === JSON.stringify(after)) return doc
  const database = await transactionOf(req.payload, req)
  if (database) await regradeSheets(database, Number(doc.id), before, after, new Date())
  return doc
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
