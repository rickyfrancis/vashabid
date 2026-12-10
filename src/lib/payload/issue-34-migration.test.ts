import type { MigrateDownArgs } from '@payloadcms/db-postgres'
import { describe, expect, test } from 'vitest'

import { down } from '../../../migrations/20261210_012545_issue_34_reading_pool_graded_input'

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

const NEW_COLLECTIONS = ['reading-pool', 'graded-input-links']

describe('the reading pool migration rolls back (#34)', () => {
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
    'deletes the %s rows of the new collections before narrowing its collection enum',
    async (table) => {
      const statements = await downStatements()
      const deletion = statements.findIndex(
        (statement) =>
          statement.startsWith(`DELETE FROM "${table}"`) &&
          NEW_COLLECTIONS.every((collection) => statement.includes(`'${collection}'`)),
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
