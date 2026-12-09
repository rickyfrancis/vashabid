import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 36 migration: vocabulary and the daily new-word limit', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_36_vocabulary.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the vocabulary, one entry per learner and word, and the limit, keeping stored data', () => {
    expect(up).toContain('CREATE TABLE "vocabulary"')
    expect(up).toContain('CREATE UNIQUE INDEX "learner_word_idx" ON "vocabulary" USING btree ("learner_id","word_id")')
    expect(up).toContain('ALTER TABLE "learner_profiles" ADD COLUMN "daily_new_word_limit" numeric DEFAULT 20')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the link to the vocabulary goes before the vocabulary table drops it', () => {
    const dropTable = down.indexOf('DROP TABLE "vocabulary" CASCADE')
    const dropConstraint = down.indexOf('DROP CONSTRAINT "payload_locked_documents_rels_vocabulary_fk"')

    expect(dropConstraint).toBeGreaterThan(-1)
    expect(dropConstraint).toBeLessThan(dropTable)
    expect(down.indexOf('DROP INDEX "payload_locked_documents_rels_vocabulary_id_idx"')).toBeLessThan(dropTable)
  })
})
