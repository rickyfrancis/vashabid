import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

import { planEmbeddedExampleMove, type EmbeddedExample } from './migrations/move-word-examples'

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

  test("rolls back: a word's draft examples go back onto its latest draft, never onto the published word", () => {
    const moveBack = down.slice(down.indexOf('INSERT INTO "words_examples"'), down.indexOf('ALTER TABLE'))
    expect(moveBack).toContain(`"_status" = 'published'`)
    const draftBack = down.indexOf('INSERT INTO "_words_v_version_examples"')
    expect(draftBack).toBeGreaterThan(down.indexOf('CREATE TABLE "_words_v_version_examples"'))
    expect(draftBack).toBeLessThan(down.indexOf('DROP TABLE "_examples_v" CASCADE'))
  })

  test("rolls back: a published word's latest version gets its examples back, so a later update keeps them", () => {
    // Payload starts an update from the latest version: an empty one would wipe the restored examples.
    const restore = down.indexOf(
      `INSERT INTO "_words_v_version_examples" ("_order", "_parent_id", "german_sentence", "english_explanation", "_uuid")
  SELECT we."_order", v."id", we."german_sentence", we."english_explanation", we."id"
  FROM "_words_v" v JOIN "words_examples" we ON we."_parent_id" = v."parent_id"
  WHERE v."latest" = true AND v."version__status" = 'published';`,
    )
    expect(restore).toBeGreaterThan(down.indexOf('INSERT INTO "words_examples"'))
    expect(restore).toBeLessThan(down.indexOf('DROP TABLE "examples" CASCADE'))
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

describe("issue 23 migration: which of a word's embedded examples move, and how", () => {
  const embedded = (order: number, germanSentence: string, englishExplanation: null | string = null): EmbeddedExample => ({
    banglaExplanation: null,
    englishExplanation,
    germanSentence,
    order,
  })

  test('a published word: its examples move published, one version each', () => {
    const plan = planEmbeddedExampleMove([
      {
        current: [embedded(1, ' Ich gehe. ', 'I go.'), embedded(2, '  '), embedded(3, 'Er geht.', ' ')],
        latestDraft: null,
        slug: 'gehen',
        status: 'published',
        wordID: 7,
      },
    ])

    expect(plan.examples).toEqual([
      { draft: null, published: { englishTranslation: 'I go.', germanSentence: 'Ich gehe.', order: 0 }, word: 7 },
      { draft: null, published: { englishTranslation: null, germanSentence: 'Er geht.', order: 2 }, word: 7 },
    ])
    expect(plan.warnings).toEqual([])
  })

  test("a published word with a newer draft: the draft's examples move as drafts, nothing is lost", () => {
    const plan = planEmbeddedExampleMove([
      {
        current: [embedded(1, 'Ich gehe.', 'I go.'), embedded(2, 'Er geht.', 'He goes.'), embedded(3, 'Wir gehen.')],
        // The editor's unpublished draft: a better translation, a new sentence, "Wir gehen." taken out.
        latestDraft: [
          embedded(1, 'Ich gehe.', 'I am going.'),
          embedded(2, 'Er geht.', 'He goes.'),
          embedded(3, 'Sie geht heim.', 'She goes home.'),
        ],
        slug: 'gehen',
        status: 'published',
        wordID: 7,
      },
    ])

    expect(plan.examples).toEqual([
      // Changed in the draft: published as it was, with the draft as its newer version.
      {
        draft: { englishTranslation: 'I am going.', germanSentence: 'Ich gehe.', order: 0 },
        published: { englishTranslation: 'I go.', germanSentence: 'Ich gehe.', order: 0 },
        word: 7,
      },
      // The same in both: published only.
      { draft: null, published: { englishTranslation: 'He goes.', germanSentence: 'Er geht.', order: 1 }, word: 7 },
      { draft: null, published: { englishTranslation: null, germanSentence: 'Wir gehen.', order: 2 }, word: 7 },
      // Only in the draft: a draft example.
      { draft: { englishTranslation: 'She goes home.', germanSentence: 'Sie geht heim.', order: 2 }, published: null, word: 7 },
    ])
    expect(plan.warnings).toEqual([
      'Word gehen: its unpublished draft takes out the example "Wir gehen."; the example stays published (archive it to take it out).',
    ])
  })

  test("a draft word: its latest draft's examples move as drafts", () => {
    const plan = planEmbeddedExampleMove([
      {
        current: [embedded(1, 'Alt.')],
        latestDraft: [embedded(1, 'Neu.', 'New.')],
        slug: 'neu',
        status: 'draft',
        wordID: 8,
      },
      { current: [embedded(1, 'Nur hier.')], latestDraft: null, slug: 'hier', status: 'draft', wordID: 9 },
    ])

    expect(plan.examples).toEqual([
      { draft: { englishTranslation: 'New.', germanSentence: 'Neu.', order: 0 }, published: null, word: 8 },
      { draft: { englishTranslation: null, germanSentence: 'Nur hier.', order: 0 }, published: null, word: 9 },
    ])
  })

  test('a Bangla explanation that cannot move is named in a warning, once', () => {
    const withBangla = { ...embedded(1, 'Ich gehe.'), banglaExplanation: 'আমি যাই।' }
    const plan = planEmbeddedExampleMove([
      { current: [withBangla], latestDraft: [withBangla], slug: 'gehen', status: 'published', wordID: 7 },
    ])

    expect(plan.warnings).toEqual([
      'Word gehen: the Bangla explanation of the example "Ich gehe." was not moved (examples have no Bangla field yet): আমি যাই।',
    ])
  })
})
