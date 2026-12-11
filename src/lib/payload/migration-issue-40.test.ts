import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 40 migration: progress snapshots', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_40_progress_view.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the progress snapshots, one per learner and day, keeping stored data', () => {
    expect(up).toContain('CREATE TABLE "progress_snapshots"')
    expect(up).toContain('"captured_at" timestamp(3) with time zone NOT NULL')
    expect(up).toContain('CREATE UNIQUE INDEX "learner_day_idx" ON "progress_snapshots" USING btree ("learner_id","day")')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the link to the new table goes before the table drops it', () => {
    const dropTable = down.indexOf('DROP TABLE "progress_snapshots" CASCADE')
    const dropConstraint = down.indexOf('DROP CONSTRAINT "payload_locked_documents_rels_progress_snapshots_fk"')

    expect(dropConstraint).toBeGreaterThan(-1)
    expect(dropConstraint).toBeLessThan(dropTable)
    expect(down.indexOf('DROP INDEX "payload_locked_documents_rels_progress_snapshots_id_idx"')).toBeLessThan(dropTable)
  })
})
