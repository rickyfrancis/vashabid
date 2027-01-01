import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 235 migration: detailed word types and topics per meaning', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) => name.endsWith('_issue_235_word_details.ts'))
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the detailed word types and their version twin, and changes nothing stored', () => {
    expect(up).toContain('CREATE TABLE "words_detailed_word_types"')
    expect(up).toContain('CREATE TABLE "_words_v_version_detailed_word_types"')
    expect(up).not.toMatch(/DROP |DELETE FROM|UPDATE "|RENAME/)
  })

  test("rolls back the fingerprints of the words that have them, and the meanings' topic links, before the table goes: the import before #235 then adopts those words instead of counting them edited", () => {
    const steps = [
      down.indexOf('UPDATE "words" SET "import_fingerprint" = NULL, "import_fingerprint_fields" = NULL WHERE'),
      down.indexOf(`DELETE FROM "words_rels" WHERE "path" LIKE 'meanings.%.topicTags'`),
      down.indexOf('DROP TABLE "words_detailed_word_types"'),
    ]
    const versionSteps = [
      down.indexOf('UPDATE "_words_v" SET "version_import_fingerprint" = NULL, "version_import_fingerprint_fields" = NULL WHERE'),
      down.indexOf(`DELETE FROM "_words_v_rels" WHERE "path" LIKE 'version.meanings.%.topicTags'`),
      down.indexOf('DROP TABLE "_words_v_version_detailed_word_types"'),
    ]
    for (const order of [steps, versionSteps]) {
      expect(Math.min(...order)).toBeGreaterThan(-1)
      expect(order).toEqual([...order].sort((a, b) => a - b))
    }
  })
})
