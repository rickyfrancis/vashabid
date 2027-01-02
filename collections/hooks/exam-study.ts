import type { CollectionBeforeValidateHook } from 'payload'
import { ValidationError } from 'payload'

import { strategyPageOfDocument, studyLetterOfDocument } from '../../src/lib/exam-import/imported-exam'
import { checkStrategyPage, checkStudyLetter } from '../../src/lib/exam-import/study-schema'
import { isWorterImport } from '../../src/lib/worter-import/context'
import { valueFromUpdate } from './content'

type Data = Record<string, unknown>
type Check = (document: Data) => { problems: { field: string; message: string }[] } | object

/** A published document follows the rules its file would have to follow; a draft may break them. The import has checked its bundle already. */
const enforcing =
  (check: Check): CollectionBeforeValidateHook =>
  ({ collection, data, originalDoc, req }) => {
    if (isWorterImport(req.context)) return data
    const update = (data ?? {}) as Data
    const original = (originalDoc ?? {}) as Data
    if (valueFromUpdate(update, original, '_status') !== 'published') return data
    const checked = check({ ...original, ...update })
    if (!('problems' in checked)) return data
    const errors = (checked.problems as { field: string; message: string }[]).map(({ field, message }) => ({
      message: `${field} ${message}`.trim(),
      path: field.replace(/\[(\d+)\]/g, '.$1'),
    }))
    throw new ValidationError({ collection: collection.slug, errors, id: originalDoc?.id, req })
  }

/** A published study letter must still read as a study letter after a correction in the admin area (#193). */
export const enforceStudyLetterPublication = enforcing((document) =>
  checkStudyLetter({ ...studyLetterOfDocument(document), key: document.importKey ?? 'written-here' }),
)

/** A published strategy page keeps to the allowed Markdown (#193). */
export const enforceStrategyPagePublication = enforcing((document) => checkStrategyPage(strategyPageOfDocument(document)))
