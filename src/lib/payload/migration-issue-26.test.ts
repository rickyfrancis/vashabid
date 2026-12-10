import type { MigrateDownArgs } from '@payloadcms/db-postgres'
import { describe, expect, test } from 'vitest'

import { down } from '../../../migrations/20261210_115407_issue_26_phrases'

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

describe('the phrases migration rolls back (#26)', () => {
  test('drops no constraint after a table was dropped with CASCADE (the cascade already dropped it)', async () => {
    const statements = await downStatements()
    const firstCascade = statements.findIndex((statement) => /^DROP TABLE .* CASCADE$/.test(statement))
    const lateConstraintDrops = statements
      .slice(firstCascade)
      .filter((statement) => statement.includes('DROP CONSTRAINT'))

    expect(firstCascade).toBeGreaterThanOrEqual(0)
    expect(lateConstraintDrops).toEqual([])
  })

  test.each(['import_runs_counts', 'import_conflicts'])(
    'deletes the %s rows of phrases before narrowing its collection enum',
    async (table) => {
      const statements = await downStatements()
      const deletion = statements.findIndex(
        (statement) => statement.startsWith(`DELETE FROM "${table}"`) && statement.includes(`'phrases'`),
      )
      const narrowing = statements.findIndex((statement) =>
        statement.startsWith(`ALTER TABLE "${table}" ALTER COLUMN "collection" SET DATA TYPE text`),
      )

      expect(narrowing).toBeGreaterThanOrEqual(0)
      expect(deletion).toBeGreaterThanOrEqual(0)
      expect(deletion).toBeLessThan(narrowing)
    },
  )
})
