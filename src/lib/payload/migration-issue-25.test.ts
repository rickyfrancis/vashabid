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

  test("rolls back the words' fingerprints too: the import before #25 adopts each unedited word again instead of counting it edited", () => {
    // A fingerprint taken with the relations covers fields the earlier import
    // doesn't know; cleared, the word is a document imported without one.
    expect(down).toContain('UPDATE "words" SET "import_fingerprint" = NULL, "import_fingerprint_fields" = NULL;')
    expect(down).toContain(
      'UPDATE "_words_v" SET "version_import_fingerprint" = NULL, "version_import_fingerprint_fields" = NULL;',
    )
    expect(up).not.toContain('UPDATE "words"')
  })

  test("rolls back the topic links the import wrote, before it clears the fingerprints that say so: back up, those words take Wörter's topics again instead of looking edited", () => {
    const links = down.indexOf(
      `DELETE FROM "words_rels" WHERE "path" = 'topicTags' AND "topic_tags_id" IN (SELECT "id" FROM "topic_tags" WHERE "import_key" IS NOT NULL) AND "parent_id" IN (SELECT "id" FROM "words" WHERE "import_fingerprint_fields" @> '["topicTags"]'::jsonb);`,
    )
    const versionLinks = down.indexOf(
      `DELETE FROM "_words_v_rels" WHERE "path" = 'version.topicTags' AND "topic_tags_id" IN (SELECT "id" FROM "topic_tags" WHERE "import_key" IS NOT NULL) AND "parent_id" IN (SELECT "id" FROM "_words_v" WHERE "version_import_fingerprint_fields" @> '["topicTags"]'::jsonb);`,
    )
    const fingerprints = down.indexOf('UPDATE "words" SET "import_fingerprint" = NULL')
    const importKeys = down.indexOf('ALTER TABLE "topic_tags" DROP COLUMN "import_key"')

    expect(links).toBeGreaterThan(-1)
    expect(versionLinks).toBeGreaterThan(-1)
    for (const statement of [links, versionLinks]) {
      expect(statement).toBeLessThan(fingerprints)
      expect(statement).toBeLessThan(importKeys)
    }
  })
})
