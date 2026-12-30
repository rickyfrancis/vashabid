import type { CollectionBeforeChangeHook, CollectionBeforeDeleteHook, CollectionBeforeOperationHook, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'
import { forgetTaskOf } from '../../src/features/exam-area/sheets/forget-task'
import { transactionOf } from '../../src/lib/worter-import/conflict-lock'

const notLid = (req: PayloadRequest, id?: number | string) =>
  new ValidationError({
    collection: 'exam-attempts',
    errors: [{ label: 'Exam', message: 'A test "Leben in Deutschland" is an attempt of the exam lid.', path: 'exam' }],
    id,
    req,
  })

/**
 * A test "Leben in Deutschland" is of the exam `lid` (#214), as the database's trigger has it too
 * (`migrations/20261225_165438_issue_214_exam_keys.ts`). Set before the field's default is, so that naming none is not naming DTZ B1.
 */
export const deriveLidExam: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== 'create') return args
  const { data } = args as { data?: { exam?: unknown; kind?: unknown } }
  if (data?.kind !== 'lid') return args
  if (data.exam !== undefined && data.exam !== 'lid') throw notLid(req)
  return { ...args, data: { ...data, exam: 'lid' } }
}

/** Nor does a later save give one another exam. */
export const keepLidExam: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  if ((data.kind ?? originalDoc?.kind) === 'lid' && data.exam !== undefined && data.exam !== 'lid') throw notLid(req, originalDoc?.id)
  return data
}

/**
 * The letter of an answer sheet (#260), with the task that was pasted for it, is the sheet's own: it goes when the sheet
 * does. The database would only take the sheet's number off it.
 */
export const removeSheetLetter: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const database = await transactionOf(req.payload, req)
  if (database) await database.execute(forgetTaskOf(Number(id)))
  await req.payload.delete({ collection: 'exam-submissions', overrideAccess: true, req, where: { sheet: { equals: id } } })
}
