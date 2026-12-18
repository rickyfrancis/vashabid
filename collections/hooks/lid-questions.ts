import { sql } from '@payloadcms/db-postgres/drizzle'
import type { CollectionAfterChangeHook } from 'payload'

import type { SqlExecutor } from '../../src/lib/worter-import/conflict-lock'

type Question = { _status?: null | string; answer?: null | string; id: number; options?: { text?: null | string }[] | null }

const keyOf = (question: Partial<Question> | undefined) => JSON.stringify([question?.answer ?? null, (question?.options ?? []).map(({ text }) => text ?? null)])

/**
 * A question whose right answer or options change, by an import or an editor, is a new question for whoever learnt it
 * (#152): its cards lose "I know this" and their schedule, and are due at once. Only what learners see counts: a
 * published save, compared with the one before it. In the save's own transaction.
 */
export const resetCardsOfChangedQuestion: CollectionAfterChangeHook = async ({ doc, operation, previousDoc, req }) => {
  const question = doc as Question
  if (operation !== 'update' || question._status !== 'published' || keyOf(question) === keyOf(previousDoc as Question)) return doc
  const adapter = req.payload.db as unknown as { drizzle?: SqlExecutor; sessions?: Record<string, { db: SqlExecutor }> }
  if (!adapter.drizzle) return doc
  const transaction = req.transactionID ? await req.transactionID : undefined
  const db = (transaction !== undefined && adapter.sessions?.[String(transaction)]?.db) || adapter.drizzle
  await db.execute(sql`
    UPDATE "review_cards" SET "known" = false, "due" = now(), "state" = 'new', "last_review" = NULL, "stability" = 0, "difficulty" = 0,
      "elapsed_days" = 0, "scheduled_days" = 0, "reps" = 0, "lapses" = 0, "learning_step" = 0, "updated_at" = now()
    WHERE "question_id" = ${question.id}
  `)
  return doc
}
