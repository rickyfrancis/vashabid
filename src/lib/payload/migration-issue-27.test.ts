import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 27 migration: batches and coverage', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_27_batches_and_coverage.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test("adds the batches, the CEFR milestones and each word's measured figures, keeping stored words", () => {
    expect(up).toContain('CREATE TABLE "batches"')
    expect(up).toContain('CREATE TABLE "cefr_milestones"')
    expect(up).toContain('ALTER TABLE "words" ADD COLUMN "measures_coverage_share_spoken" numeric')
    expect(up).toContain('ALTER TABLE "_words_v" ADD COLUMN "version_measures_coverage_share_written" numeric')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the links to batches go before the batches table drops them', () => {
    const dropTable = down.indexOf('DROP TABLE "batches" CASCADE')
    for (const constraint of [
      'import_runs_rels_batches_fk',
      'import_conflicts_rels_batches_fk',
      'payload_locked_documents_rels_batches_fk',
    ]) {
      const dropConstraint = down.indexOf(`DROP CONSTRAINT "${constraint}"`)
      expect(dropConstraint).toBeGreaterThan(-1)
      expect(dropConstraint).toBeLessThan(dropTable)
    }
  })

  test('rolls back after an import: rows naming the new targets go before the enums shrink', () => {
    for (const table of ['import_runs_counts', 'import_runs_conflicts', 'import_runs_archived', 'import_conflicts']) {
      const remove = down.indexOf(`DELETE FROM "${table}" WHERE "collection"::text IN ('batches', 'cefr-milestones')`)
      const retype = down.indexOf(`ALTER TABLE "${table}" ALTER COLUMN "collection" SET DATA TYPE text`)
      expect(remove).toBeGreaterThan(-1)
      expect(remove).toBeLessThan(retype)
    }
  })
})
