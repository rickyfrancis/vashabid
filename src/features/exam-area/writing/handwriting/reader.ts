import { sql } from '@payloadcms/db-postgres/drizzle'
import { z } from 'zod'

import type { AiData } from '@/lib/ai'
import { databaseOf } from '@/lib/ai/spending'
import { kindOf } from '@/lib/error-kind'
import { MAX_TEXT_LENGTH, storable } from '../letter'
import type { GradingDesk } from '../runner'
import { letterPhotoFiles } from './files'

/** Raise it with the instructions: each reading stores it. */
export const READING_VERSION = '1'

/**
 * What the AI is told about the photos. A reading is only worth something when it keeps the learner's mistakes: the grade
 * is about them, and the learner corrects only what was read wrong, never what they wrote wrong.
 */
export const readingInstructions = `You read photos of a letter that a learner of German wrote by hand for the exam "Deutsch-Test für Zuwanderer" (levels A2 to B1). The pages come in their order, each after its number. Write down the letter exactly as it is written, as a typist would who must not change anything: a grade is given for it later, and the learner checks your text against their pages.

- Keep every mistake as it is: spelling, grammar, word order, capital and small letters, punctuation, missing words, and umlauts written as ae, oe, ue or left out. Never correct, complete, improve or translate anything, even where the right form is obvious.
- Where you cannot read a word, or part of one, with confidence, write [?] in its place. Never guess from what would make sense.
- Leave out what the writer crossed out, page numbers, and printed text that is not the letter.
- Keep the greeting, the closing and the paragraphs on lines of their own, as on the page. Join the lines of running text with spaces, and a word divided at the end of a line into one word.
- readable is false only when the photos show no handwritten letter at all; then the text is empty.`

export const readingSchema = z.object({
  readable: z.boolean().describe('False when the photos show no handwritten letter.'),
  text: z.string().max(MAX_TEXT_LENGTH).describe('The letter as written, mistakes included, with [?] for what cannot be read.'),
})
export type Reading = z.infer<typeof readingSchema>

/**
 * Photos of letters written by hand (#157), read by the grading runner like a letter is graded: taken with a lease, sent
 * once, and a reading that may have been paid for is asked for again only by the learner. What was read goes into the
 * letter only while that is empty, as a new revision: a text the learner typed meanwhile is never overwritten.
 */
export const readingDesk: GradingDesk = {
  name: 'Handwritten letters',
  purpose: 'handwriting',
  table: 'exam_handwritings',
  version: READING_VERSION,
  async verdict({ id }, { ai, objection, payload }) {
    const { rows } = await databaseOf(await payload()).execute(
      sql`SELECT "file" FROM "exam_letter_photos" WHERE "handwriting_id" = ${id} ORDER BY "index"`,
    )
    const files = letterPhotoFiles()
    const data: AiData[] = []
    for (const [index, { file }] of (rows as { file: string }[]).entries()) {
      const bytes = await files.read(file)
      if (!bytes) return { kind: 'failed' }
      data.push({ name: 'page', text: String(index + 1) }, { image: new Uint8Array(bytes), type: 'image/jpeg' })
    }
    // Deleted after 7 days, or the letter was handed in meanwhile: nothing to read.
    if (data.length === 0) return { kind: 'failed' }
    return ai.structured({ account: { id: 0 }, data, instructions: readingInstructions, objection, purpose: 'handwriting', schema: readingSchema })
  },
  async graded(claimed, value, { payload }) {
    const { readable, text } = value as Reading
    if (!readable || text.trim() === '') return
    try {
      await databaseOf(await payload()).execute(sql`
        WITH "filled" AS (
          UPDATE "exam_submissions" "s" SET "text" = ${storable(text)}, "revision" = ${crypto.randomUUID()}, "updated_at" = now()
          FROM "exam_handwritings" "h"
          WHERE "h"."id" = ${claimed.id} AND "s"."id" = "h"."letter_id" AND "s"."state" = 'draft' AND btrim(COALESCE("s"."text", '')) = ''
          RETURNING "s"."id"
        )
        UPDATE "exam_handwritings" SET "filled_in" = true WHERE "id" = ${claimed.id} AND EXISTS (SELECT 1 FROM "filled")
      `)
    } catch (error) {
      // The reading stays, beside the letter.
      console.error(`What was read could not go into the letter (${kindOf(error)}).`)
    }
  },
}
