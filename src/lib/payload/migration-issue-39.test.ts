import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 39 migration: exercise results and done marks', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_39_grammar_path.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the two collections, one per learner and exercise or topic, keeping stored data', () => {
    expect(up).toContain('CREATE TABLE "exercise_results"')
    expect(up).toContain('CREATE TABLE "exercise_results_attempts"')
    expect(up).toContain('CREATE TABLE "grammar_done_marks"')
    expect(up).toContain('CREATE UNIQUE INDEX "learner_exercise_idx" ON "exercise_results" USING btree ("learner_id","exercise_id")')
    expect(up).toContain('CREATE UNIQUE INDEX "learner_topic_idx" ON "grammar_done_marks" USING btree ("learner_id","topic_id")')
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back: the links to the new tables go before the tables drop them', () => {
    for (const table of ['exercise_results', 'grammar_done_marks']) {
      const dropTable = down.indexOf(`DROP TABLE "${table}" CASCADE`)
      const dropConstraint = down.indexOf(`DROP CONSTRAINT "payload_locked_documents_rels_${table}_fk"`)

      expect(dropConstraint).toBeGreaterThan(-1)
      expect(dropConstraint).toBeLessThan(dropTable)
      expect(down.indexOf(`DROP INDEX "payload_locked_documents_rels_${table}_id_idx"`)).toBeLessThan(dropTable)
    }
  })
})
