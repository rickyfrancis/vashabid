import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 23 migration: examples', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_23_examples.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the examples collection with drafts and versions', () => {
    expect(up).toContain('CREATE TABLE "examples"')
    expect(up).toContain('CREATE TABLE "_examples_v"')
    expect(up).toContain(`AS ENUM('learner-sentence', 'dictionary-example', 'film-tv-line', 'news-sentence')`)
  })

  test("moves the words' embedded examples into the collection before the embedded field goes", () => {
    const move = up.indexOf('await moveEmbeddedWordExamples(')
    const createExamples = up.indexOf('CREATE TABLE "_examples_v"')
    expect(move).toBeGreaterThan(createExamples)
    for (const table of ['words_examples', '_words_v_version_examples']) {
      const drop = up.indexOf(`DROP TABLE "${table}" CASCADE`)
      expect(drop).toBeGreaterThan(move)
    }
  })

  test('rolls back: examples written in Vashabid go back onto their words before the collection drops', () => {
    const moveBack = down.indexOf('INSERT INTO "words_examples"')
    expect(moveBack).toBeGreaterThan(down.indexOf('CREATE TABLE "words_examples"'))
    expect(moveBack).toBeLessThan(down.indexOf('DROP TABLE "examples" CASCADE'))
  })

  test('rolls back: the links to examples go before the examples table drops them', () => {
    const dropTable = down.indexOf('DROP TABLE "examples" CASCADE')
    for (const constraint of [
      'import_conflicts_rels_examples_fk',
      'payload_locked_documents_rels_examples_fk',
    ]) {
      const dropConstraint = down.indexOf(`DROP CONSTRAINT "${constraint}"`)
      expect(dropConstraint).toBeGreaterThan(-1)
      expect(dropConstraint).toBeLessThan(dropTable)
    }
  })

  test('rolls back after an import: rows naming examples go before the enums shrink', () => {
    // Since #61 a run's conflict and archived lists are JSON: no enum to shrink there.
    for (const table of ['import_runs_counts', 'import_conflicts']) {
      const remove = down.indexOf(`DELETE FROM "${table}" WHERE "collection"::text = 'examples'`)
      const retype = down.indexOf(`ALTER TABLE "${table}" ALTER COLUMN "collection" SET DATA TYPE text`)
      expect(remove).toBeGreaterThan(-1)
      expect(remove).toBeLessThan(retype)
    }
  })
})
