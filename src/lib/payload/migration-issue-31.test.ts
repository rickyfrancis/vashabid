import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 31 migration: grammar examples and the grammar topics in examples', () => {
  // Found by suffix: the timestamp changes whenever the migration is
  // regenerated on top of a newer main.
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_31_grammar_examples.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('an example may belong to a grammar topic instead of a word', () => {
    // The word was never NOT NULL in the database (drafts): only the collection required it.
    expect(migration).not.toMatch(/"word_id" (DROP|SET) NOT NULL/)
    expect(up).toMatch(/ALTER TABLE "examples" ADD COLUMN "grammar_topic_id" integer/)
    expect(up).toContain('CREATE INDEX "examples_grammar_topic_idx" ON "examples"')
    expect(up).toMatch(/ADD COLUMN "scores_all_words_max_batch" numeric/)
  })

  test('the grammar topics in an example are an indexed relationship, for the example and its versions', () => {
    expect(up).toContain('CREATE TABLE "examples_rels"')
    expect(up).toContain('CREATE TABLE "_examples_v_rels"')
    expect(up).toContain('CREATE INDEX "examples_rels_grammar_topics_id_idx"')
  })

  test('rolls back the grammar examples and their versions before the grammar topic column goes', () => {
    for (const [table, column] of [
      ['examples', 'grammar_topic_id'],
      ['_examples_v', 'version_grammar_topic_id'],
    ]) {
      const remove = down.indexOf(`DELETE FROM "${table}" WHERE "${column}" IS NOT NULL`)
      expect(remove).toBeGreaterThan(-1)
      expect(remove).toBeLessThan(down.indexOf(`ALTER TABLE "${table}" DROP COLUMN "${column}"`))
    }
  })

  test("rewrites unedited examples' fingerprints without the grammar fields before those go, so #23's code finds them unedited", () => {
    const rewrite = down.indexOf('await rewriteFingerprintsWithoutGrammar(')
    expect(rewrite).toBeGreaterThan(-1)
    expect(rewrite).toBeLessThan(down.indexOf('DROP TABLE "examples_rels" CASCADE'))
    expect(rewrite).toBeLessThan(down.indexOf('DELETE FROM "examples"'))
  })
})
