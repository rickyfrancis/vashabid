import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 38 migration: read marks', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_38_read_marks.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the read marks, one per learner and reading sentence, keeping stored data', () => {
    expect(up).toContain('CREATE TABLE "read_marks"')
    expect(up).toContain('CREATE UNIQUE INDEX "learner_sentence_idx" ON "read_marks" USING btree ("learner_id","sentence_id")')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the link to the new table goes before the table drop removes it', () => {
    const dropTable = down.indexOf('DROP TABLE "read_marks" CASCADE')
    const dropConstraint = down.indexOf('DROP CONSTRAINT "payload_locked_documents_rels_read_marks_fk"')

    expect(dropConstraint).toBeGreaterThan(-1)
    expect(dropConstraint).toBeLessThan(dropTable)
    expect(down.indexOf('DROP INDEX "payload_locked_documents_rels_read_marks_id_idx"')).toBeLessThan(dropTable)
    expect(down).toContain('DROP COLUMN "read_marks_id"')
  })
})
