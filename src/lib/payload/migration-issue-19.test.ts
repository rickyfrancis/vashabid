import type { MigrateDownArgs } from '@payloadcms/db-postgres'
import { describe, expect, test } from 'vitest'

import { down } from '../../../migrations/20261211_223536_issue_19_conflict_actions'

/** The statements `down` sends to Postgres, in order. */
async function downStatements(): Promise<string[]> {
  const statements: string[] = []
  const db = {
    execute: async (query: { queryChunks: { value?: string[] }[] }) => {
      const text = query.queryChunks.map((chunk) => chunk.value?.join('') ?? '').join('')
      statements.push(...text.split(';').map((statement) => statement.trim()).filter(Boolean))
    },
  }
  await down({ db } as unknown as MigrateDownArgs)
  return statements
}

describe('the conflict actions migration rolls back (#19)', () => {
  test("deletes the CEFR milestones' import conflicts before narrowing the collection enum", async () => {
    const statements = await downStatements()
    const deletion = statements.findIndex(
      (statement) => statement.startsWith('DELETE FROM "import_conflicts"') && statement.includes(`'cefr-milestones'`),
    )
    const narrowing = statements.findIndex((statement) =>
      statement.startsWith('ALTER TABLE "import_conflicts" ALTER COLUMN "collection" SET DATA TYPE text'),
    )

    expect(deletion).toBeGreaterThanOrEqual(0)
    expect(narrowing).toBeGreaterThan(deletion)
  })
})
