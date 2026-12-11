import type { MigrateDownArgs } from '@payloadcms/db-postgres'
import { describe, expect, test } from 'vitest'

import { down } from '../../../migrations/20261211_145411_issue_28_recordings_outside_links'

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

describe('the recordings and outside links migration rolls back (#28)', () => {
  test("deletes the import runs' counts rows of the outside links before narrowing their collection enum", async () => {
    const statements = await downStatements()
    const deletion = statements.findIndex(
      (statement) => statement.startsWith('DELETE FROM "import_runs_counts"') && statement.includes(`'outside-links'`),
    )
    const narrowing = statements.findIndex((statement) =>
      statement.startsWith('ALTER TABLE "import_runs_counts" ALTER COLUMN "collection" SET DATA TYPE text'),
    )

    expect(deletion).toBeGreaterThanOrEqual(0)
    expect(narrowing).toBeGreaterThan(deletion)
  })

  test('drops no constraint after a table was dropped with CASCADE', async () => {
    const statements = await downStatements()
    const firstCascade = statements.findIndex((statement) => /^DROP TABLE .* CASCADE$/.test(statement))

    expect(firstCascade).toBeGreaterThanOrEqual(0)
    expect(statements.slice(firstCascade).filter((statement) => statement.includes('DROP CONSTRAINT'))).toEqual([])
  })
})
