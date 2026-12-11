import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

const collections = ['grammar-mistakes', 'learner-errors', 'false-friends']
const columns = ['grammar_mistakes_id', 'learner_errors_id', 'false_friends_id']

describe('issue 33 migration: grammar mistakes, learner errors and false friends', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_33_mistakes.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the three collections, their version twins and indexes, keeping stored data', () => {
    for (const table of [
      'grammar_mistakes',
      'grammar_mistakes_rels',
      'learner_errors',
      'learner_errors_levels',
      'learner_errors_examples',
      'false_friends',
    ]) {
      expect(up).toContain(`CREATE TABLE "${table}"`)
    }
    for (const table of ['_grammar_mistakes_v', '_learner_errors_v', '_false_friends_v']) {
      expect(up).toContain(`CREATE TABLE "${table}"`)
    }
    for (const index of [
      'grammar_mistakes_import_key_idx',
      'grammar_mistakes_topic_idx',
      'grammar_mistakes_rels_words_id_idx',
      'learner_errors_examples_topic_idx',
      'false_friends_import_key_idx',
    ]) {
      expect(up).toContain(`"${index}"`)
    }
    for (const collection of collections) {
      expect(up).toContain(`ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE '${collection}'`)
      expect(up).toContain(`ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE '${collection}'`)
    }
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back after an import: the rows that name the three collections go before the enums shrink', () => {
    for (const table of ['import_runs_counts', 'import_conflicts']) {
      const shrink = down.indexOf(`ALTER TABLE "${table}" ALTER COLUMN "collection" SET DATA TYPE text`)
      expect(shrink).toBeGreaterThan(-1)
      for (const collection of collections) {
        const deleteRows = down.indexOf(`DELETE FROM "${table}" WHERE "collection"::text = '${collection}'`)

        expect(deleteRows).toBeGreaterThan(-1)
        expect(deleteRows).toBeLessThan(shrink)
      }
    }
    for (const column of columns) {
      expect(down).toContain(`DELETE FROM "payload_locked_documents_rels" WHERE "${column}" IS NOT NULL`)
    }
  })

  test('drops no constraint after a table was dropped with CASCADE (the cascade already dropped it)', () => {
    const firstCascade = down.search(/DROP TABLE "[^"]+" CASCADE/)

    expect(firstCascade).toBeGreaterThan(-1)
    expect(down.slice(firstCascade)).not.toContain('DROP CONSTRAINT')
  })
})
