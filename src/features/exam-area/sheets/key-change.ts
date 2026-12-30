import { sql } from '@payloadcms/db-postgres/drizzle'

import { pointsOf, regrade, resultsOf, shownOf, standingSaid, type AnswerKey, type SheetAnswers } from './check'
import { reasonsOfWrong } from './reasons'
import { parseSheet, statementsOf } from './stored'
import { questionsOf } from './table'

// Loaded with the collections, also where `server-only` can not be: nothing for a page is here.

interface Executor {
  execute(query: unknown): Promise<{ rows: Record<string, unknown>[] }>
}

/**
 * The lock that a save of a test from outside takes before anything reads the test (#261). Payload writes back every
 * field of what it read, so a save that read before another's commit would undo it: an old key would come back, and no
 * sheet would be scored for it. One lock for all tests, since a change of several at once names none.
 */
export const testSaves = 'exam-outside-tests'

/**
 * A prepared test has another key (#261): every finished sheet of it, of whichever learner, is scored again, and those
 * that now show something else are noted. Open checks lose what the new key contradicts. In the transaction that wrote
 * the key, which has the test's row locked already; then the sheets, as everywhere.
 */
export async function regradeSheets(database: Executor, test: number, before: AnswerKey, after: AnswerKey, now: Date): Promise<void> {
  const { rows } = await database.execute(sql`
    SELECT "id", "answers", "results", "sheet", "finished_at" FROM "exam_attempts"
    WHERE "outside_test_id" = ${test} AND "kind" = 'sheet' AND ("finished_at" IS NOT NULL OR "sheet"->>'handedInAt' IS NOT NULL)
    ORDER BY "id" FOR UPDATE
  `)
  for (const row of rows) {
    const id = Number(row.id)
    const answers = (row.answers ?? {}) as SheetAnswers
    const sheet = parseSheet(row.sheet)
    const write = (changed: object) => database.execute(sql`UPDATE "exam_attempts" SET "sheet" = COALESCE("sheet", '{}'::jsonb) || ${JSON.stringify(changed)}::jsonb, "updated_at" = now() WHERE "id" = ${id}`)
    if (!row.finished_at) {
      const { answeredAt: saidAt, answers: said } = standingSaid(answers, after, { answeredAt: sheet.saidAt, answers: sheet.said })
      await write({ said, saidAt })
      continue
    }
    const statements = statementsOf(sheet.said)
    const earlier = (row.results ?? resultsOf(sheet.parts, answers, before, statements)) as Record<string, boolean>
    const { results, said } = regrade(sheet.parts, answers, after, statements)
    const isShownOtherwise = questionsOf(sheet.parts).some(({ number }) => {
      const one = shownOf(answers[number], earlier[number] === true, before[number], statements[number])
      const other = shownOf(answers[number], results[number], after[number], said[number])
      return one.wrong !== other.wrong || one.right !== other.right
    })
    // As after the learner's own correction: a question that is right now has no reason why it was wrong.
    const reasons = reasonsOfWrong(sheet.reasons ?? {}, results)
    await write(isShownOtherwise ? { keyCorrectedAt: now.toISOString(), reasons, said } : { reasons, said })
    await database.execute(sql`UPDATE "exam_attempts" SET "results" = ${JSON.stringify(results)}::jsonb, "hoeren_lesen" = ${pointsOf(sheet.parts, results)} WHERE "id" = ${id}`)
  }
}
