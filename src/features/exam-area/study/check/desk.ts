import { sql } from '@payloadcms/db-postgres/drizzle'

import { studyLetter } from '@/features/exam/study'
import { databaseOf } from '@/lib/ai/spending'
import type { GradingDesk } from '../../writing/runner'
import { studyCheckRequest } from './grader'
import { STUDY_CHECK_VERSION } from './instructions'

/** Letters written after a study letter (#264), checked by the same runner as the letters of letter practice. */
export const studyDesk: GradingDesk = {
  name: 'Letters written after a study letter',
  table: 'exam_study_attempts',
  version: STUDY_CHECK_VERSION,
  withoutTask: true,
  async verdict({ id }, { ai, objection, payload }) {
    const { rows } = await databaseOf(await payload()).execute(sql`SELECT "letter_key", "text" FROM "exam_study_attempts" WHERE "id" = ${id}`)
    const [row] = rows as { letter_key: string; text: string }[]
    const letter = row && (await studyLetter(await payload(), row.letter_key))
    if (!letter) return { kind: 'failed' }
    return ai.structured({ account: { id: 0 }, objection, ...studyCheckRequest(letter, row.text) })
  },
}
