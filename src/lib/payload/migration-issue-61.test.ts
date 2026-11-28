import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 61 migration: fingerprinted fields, run status, run lists as JSON', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_61_import_run_lists.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the fingerprinted fields to every imported collection, its versions and the global', () => {
    for (const [table, column] of [
      ['words', 'import_fingerprint_fields'],
      ['_words_v', 'version_import_fingerprint_fields'],
      ['batches', 'import_fingerprint_fields'],
      ['_batches_v', 'version_import_fingerprint_fields'],
      ['gender_rules', 'import_fingerprint_fields'],
      ['_gender_rules_v', 'version_import_fingerprint_fields'],
      ['grammar_topics', 'import_fingerprint_fields'],
      ['_grammar_topics_v', 'version_import_fingerprint_fields'],
      ['cefr_milestones', 'import_fingerprint_fields'],
      ['_cefr_milestones_v', 'version_import_fingerprint_fields'],
    ]) {
      expect(up).toContain(`ALTER TABLE "${table}" ADD COLUMN "${column}" jsonb`)
    }
  })

  test("adds the run's status (stored runs succeeded), error and subset flag", () => {
    expect(up).toContain(`"status" "enum_import_runs_status" DEFAULT 'succeeded' NOT NULL`)
    expect(up).toContain('ADD COLUMN "error" varchar')
    expect(up).toContain('ADD COLUMN "subset" boolean DEFAULT false')
  })

  test("copies each stored run's conflicts, archived documents and warnings into its JSON lists before the array tables go", () => {
    for (const list of ['conflicts', 'archived', 'warnings']) {
      const copy = up.indexOf(`UPDATE "import_runs" SET "${list}" =`)
      const drop = up.indexOf(`DROP TABLE "import_runs_${list}" CASCADE`)
      expect(copy).toBeGreaterThan(-1)
      expect(drop).toBeGreaterThan(copy)
    }
  })

  test('rolls back: the JSON lists go back into array rows before their columns drop', () => {
    for (const list of ['conflicts', 'archived', 'warnings']) {
      const copy = down.indexOf(`INSERT INTO "import_runs_${list}"`)
      const drop = down.indexOf(`ALTER TABLE "import_runs" DROP COLUMN "${list}"`)
      expect(copy).toBeGreaterThan(-1)
      expect(drop).toBeGreaterThan(copy)
    }
    expect(down).toContain('DROP COLUMN "import_fingerprint_fields"')
  })
})
