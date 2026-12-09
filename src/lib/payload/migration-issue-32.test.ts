import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 32 migration: grammar exercises', () => {
  // Found by suffix: the timestamp changes whenever the migration is
  // regenerated on top of a newer main.
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_32_grammar_exercises.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('creates the exercises, their answers with alternatives, their options and their versions', () => {
    for (const table of [
      'grammar_exercises',
      'grammar_exercises_answers',
      'grammar_exercises_answers_alternatives',
      'grammar_exercises_options',
      '_grammar_exercises_v',
    ]) {
      expect(up).toContain(`CREATE TABLE "${table}"`)
    }
    expect(up).toContain(`ADD VALUE 'grammar-exercises'`)
  })

  test('rolls back runs and conflicts that name exercises before the collection enums shrink', () => {
    for (const [table, type] of [
      ['import_runs_counts', 'enum_import_runs_counts_collection'],
      ['import_conflicts', 'enum_import_conflicts_collection'],
    ]) {
      const remove = down.indexOf(`DELETE FROM "${table}" WHERE "collection" = 'grammar-exercises'`)
      expect(remove).toBeGreaterThan(-1)
      expect(remove).toBeLessThan(down.indexOf(`DROP TYPE "public"."${type}"`))
    }
  })

  test('rolls back the links to exercises before their tables go, and drops no constraint twice', () => {
    for (const table of ['import_conflicts_rels', 'payload_locked_documents_rels']) {
      const remove = down.indexOf(`DELETE FROM "${table}" WHERE "grammar_exercises_id" IS NOT NULL`)
      expect(remove).toBeGreaterThan(-1)
      expect(remove).toBeLessThan(down.indexOf('DROP TABLE "grammar_exercises" CASCADE'))
    }
    // DROP TABLE … CASCADE already dropped the links' foreign keys.
    expect(down).not.toMatch(/DROP CONSTRAINT "(import_conflicts|payload_locked_documents)_rels_grammar_exercises_fk"/)
  })
})
