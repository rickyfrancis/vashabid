import { PgDialect } from '@payloadcms/db-postgres/drizzle/pg-core'
import { describe, expect, test, vi } from 'vitest'

import { PayloadReadMarks } from './read-marks-repository'

const learner = { accountStatus: 'active', collection: 'users', id: 7, role: 'learner' }
const dialect = new PgDialect()

function payloadWith() {
  const statements: { params: unknown[]; sql: string }[] = []
  const payload = {
    db: {
      drizzle: {
        execute: vi.fn(async (query: never) => {
          statements.push(dialect.sqlToQuery(query))
          return { rowCount: 1 }
        }),
      },
    },
    delete: vi.fn(async () => ({ docs: [], errors: [] })),
    find: vi.fn(async () => ({ docs: [{ id: 1, sentence: 12 }, { id: 2, sentence: { id: 14 } }] })),
  }
  return { client: async () => payload as never, payload, statements }
}

describe('PayloadReadMarks', () => {
  test("reads which of a page's sentences the learner has marked, in one query under their own access", async () => {
    const { client, payload } = payloadWith()

    expect(await new PayloadReadMarks(learner, client).findRead(7, [12, 13, 14])).toEqual([12, 14])
    expect(payload.find).toHaveBeenCalledTimes(1)
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'read-marks',
        overrideAccess: false,
        pagination: false,
        user: learner,
        where: { and: [{ learner: { equals: 7 } }, { sentence: { in: [12, 13, 14] } }] },
      }),
    )
  })

  test('reads nothing for a page without sentences', async () => {
    const { client, payload } = payloadWith()

    expect(await new PayloadReadMarks(learner, client).findRead(7, [])).toEqual([])
    expect(payload.find).not.toHaveBeenCalled()
  })

  test('marks a sentence read in one statement that keeps one row per learner and sentence (a double click)', async () => {
    const { client, statements } = payloadWith()

    await new PayloadReadMarks(learner, client).markRead(7, 12)

    expect(statements).toHaveLength(1)
    expect(statements[0].sql).toMatch(
      /INSERT INTO "read_marks" \("learner_id", "sentence_id", "updated_at", "created_at"\)[\s\S]*ON CONFLICT \("learner_id", "sentence_id"\) DO NOTHING/,
    )
    expect(statements[0].params).toEqual([7, 12])
  })

  test("marks it unread by deleting the learner's own mark", async () => {
    const { client, payload } = payloadWith()

    await new PayloadReadMarks(learner, client).markUnread(7, 12)

    expect(payload.delete).toHaveBeenCalledWith({
      collection: 'read-marks',
      overrideAccess: true,
      where: { and: [{ learner: { equals: 7 } }, { sentence: { equals: 12 } }] },
    })
  })

  test("never touches another learner's marks", async () => {
    const { client, payload } = payloadWith()
    const marks = new PayloadReadMarks(learner, client)

    await expect(marks.findRead(99, [12])).rejects.toThrow(/another learner/)
    await expect(marks.markRead(99, 12)).rejects.toThrow(/another learner/)
    await expect(marks.markUnread(99, 12)).rejects.toThrow(/another learner/)
    expect(payload.db.drizzle.execute).not.toHaveBeenCalled()
    expect(payload.delete).not.toHaveBeenCalled()
  })
})
