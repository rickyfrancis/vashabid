import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 25 migration: word relations and topic tags in the Wörter import', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_25_word_relations.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test("adds the word relation tables, their version twins and the topic tags' import fields, keeping stored data", () => {
    for (const table of ['collocations', 'fixed_prepositions', 'word_family', 'compounds', 'word_parts']) {
      expect(up).toContain(`CREATE TABLE "words_${table}"`)
      expect(up).toContain(`CREATE TABLE "_words_v_version_${table}"`)
    }
    // Hand-made topic tags stay public: they are active.
    expect(up).toContain(
      `ALTER TABLE "topic_tags" ADD COLUMN "lifecycle_status" "enum_topic_tags_lifecycle_status" DEFAULT 'active'`,
    )
    expect(up).toContain('CREATE UNIQUE INDEX "topic_tags_import_key_idx"')
    expect(up).toContain(`ALTER TYPE "public"."enum_import_runs_counts_collection" ADD VALUE 'topic-tags'`)
    expect(up).toContain(`ALTER TYPE "public"."enum_import_conflicts_collection" ADD VALUE 'topic-tags'`)
    expect(up).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|RENAME/)
  })

  test('rolls back after an import: the rows that name topic tags go before the enums shrink', () => {
    for (const table of ['import_runs_counts', 'import_conflicts']) {
      const deleteRows = down.indexOf(`DELETE FROM "${table}" WHERE "collection"::text = 'topic-tags'`)
      const shrink = down.indexOf(`ALTER TABLE "${table}" ALTER COLUMN "collection" SET DATA TYPE text`)

      expect(deleteRows).toBeGreaterThan(-1)
      expect(deleteRows).toBeLessThan(shrink)
    }
  })
})
