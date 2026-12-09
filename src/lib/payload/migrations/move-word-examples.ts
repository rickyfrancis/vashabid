import { sql, type MigrateUpArgs } from '@payloadcms/db-postgres'

/** One of a word's embedded examples (`words.examples`), as a row stores it. */
export interface EmbeddedExample {
  banglaExplanation: null | string
  englishExplanation: null | string
  germanSentence: null | string
  /** Payload's `_order`, from 1. */
  order: number
}

/** A word's embedded examples: its own row's, and its latest version's when that is an unpublished draft. */
export interface WordExampleStates {
  /** The word's own row: the published examples when the word is published. */
  current: EmbeddedExample[]
  /** The examples of the word's latest version when that is a draft (Payload keeps a draft out of the word's row). */
  latestDraft: EmbeddedExample[] | null
  slug: string
  status: 'draft' | 'published'
  wordID: number
}

export interface MovedExampleValues {
  englishTranslation: null | string
  germanSentence: string
  /** From 0, as Wörter's examples are ordered. */
  order: number
}

/**
 * An example to write: published values (its row and a published version),
 * draft values (a draft version, the latest), or both (published, with a
 * newer draft), as Payload stores a document with drafts.
 */
export interface PlannedExample {
  draft: MovedExampleValues | null
  published: MovedExampleValues | null
  word: number
}

export interface ExampleMovePlan {
  examples: PlannedExample[]
  warnings: string[]
}

function clean(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function valuesOf(example: EmbeddedExample): MovedExampleValues | null {
  const germanSentence = clean(example.germanSentence)
  if (!germanSentence) return null
  return { englishTranslation: clean(example.englishExplanation), germanSentence, order: example.order - 1 }
}

function sameValues(a: MovedExampleValues, b: MovedExampleValues): boolean {
  return a.englishTranslation === b.englishTranslation && a.germanSentence === b.germanSentence && a.order === b.order
}

/**
 * Issue #23: which of the words' embedded examples become examples, and in
 * which publishing state, so no example is lost when the embedded field goes.
 *
 * - A published word's own examples are published examples.
 * - When its latest version is an unpublished draft, that draft's examples
 *   move too: one changed in the draft (matched by its German sentence) gets
 *   the draft as its newer version; one only in the draft is a draft example.
 *   One the draft takes out stays published (an example is its own document
 *   now, so a draft cannot take it out): a warning names it.
 * - A draft word's examples are draft examples, from its latest draft.
 *
 * Examples have no Bangla field yet (a later field): each Bangla explanation
 * that cannot move is named in a warning, never dropped silently.
 */
export function planEmbeddedExampleMove(words: readonly WordExampleStates[]): ExampleMovePlan {
  const examples: PlannedExample[] = []
  const warnings = new Set<string>()

  for (const word of words) {
    const moved = word.status === 'published' ? word.current : (word.latestDraft ?? word.current)
    for (const example of [...moved, ...(word.status === 'published' ? (word.latestDraft ?? []) : [])]) {
      const sentence = clean(example.germanSentence)
      const bangla = clean(example.banglaExplanation)
      if (sentence && bangla) {
        warnings.add(
          `Word ${word.slug}: the Bangla explanation of the example "${sentence}" was not moved (examples have no Bangla field yet): ${bangla}`,
        )
      }
    }

    if (word.status !== 'published') {
      for (const values of moved.map(valuesOf)) {
        if (values) examples.push({ draft: values, published: null, word: word.wordID })
      }
      continue
    }

    const published = word.current
      .map(valuesOf)
      .filter((values) => values !== null)
      .map((values): PlannedExample => ({ draft: null, published: values, word: word.wordID }))
    const draftOnly: PlannedExample[] = []
    if (word.latestDraft) {
      const unmatched = new Set(published)
      for (const draft of word.latestDraft.map(valuesOf)) {
        if (!draft) continue
        const match = [...unmatched].find((planned) => planned.published?.germanSentence === draft.germanSentence)
        if (!match) {
          draftOnly.push({ draft, published: null, word: word.wordID })
          continue
        }
        unmatched.delete(match)
        if (match.published && !sameValues(match.published, draft)) match.draft = draft
      }
      for (const planned of unmatched) {
        warnings.add(
          `Word ${word.slug}: its unpublished draft takes out the example "${planned.published?.germanSentence}"; the example stays published (archive it to take it out).`,
        )
      }
    }
    examples.push(...published, ...draftOnly)
  }
  return { examples, warnings: [...warnings] }
}

type Row = Record<string, unknown>

function toEmbedded(row: Row): EmbeddedExample {
  return {
    banglaExplanation: (row.bangla_explanation as null | string) ?? null,
    englishExplanation: (row.english_explanation as null | string) ?? null,
    germanSentence: (row.german_sentence as null | string) ?? null,
    order: Number(row._order),
  }
}

/** Reads every word with embedded examples, in its own row or in its latest draft. */
async function readWordExampleStates({ db }: Pick<MigrateUpArgs, 'db'>): Promise<WordExampleStates[]> {
  const words = new Map<number, WordExampleStates>()
  const wordOf = (row: Row): WordExampleStates => {
    const wordID = Number(row.word_id)
    let word = words.get(wordID)
    if (!word) {
      word = {
        current: [],
        latestDraft: null,
        slug: String(row.slug ?? wordID),
        status: row.status === 'published' ? 'published' : 'draft',
        wordID,
      }
      words.set(wordID, word)
    }
    return word
  }

  const current = await db.execute(sql`
    SELECT w."id" AS "word_id", w."slug", w."_status"::text AS "status", e."_order", e."german_sentence",
      e."english_explanation", e."bangla_explanation"
    FROM "words_examples" e JOIN "words" w ON w."id" = e."_parent_id"
    ORDER BY w."id", e."_order";
  `)
  for (const row of current.rows as Row[]) wordOf(row).current.push(toEmbedded(row))

  // A word's latest version, when it is a draft, holds the editor's unpublished examples (none: an empty list).
  const drafts = await db.execute(sql`
    SELECT w."id" AS "word_id", w."slug", w."_status"::text AS "status", e."_order", e."german_sentence",
      e."english_explanation", e."bangla_explanation"
    FROM "_words_v" v
    JOIN "words" w ON w."id" = v."parent_id"
    LEFT JOIN "_words_v_version_examples" e ON e."_parent_id" = v."id"
    WHERE v."latest" = true AND v."version__status" = 'draft'
    ORDER BY w."id", e."_order";
  `)
  for (const row of drafts.rows as Row[]) {
    const word = wordOf(row)
    word.latestDraft ??= []
    if (row._order !== null && row._order !== undefined) word.latestDraft.push(toEmbedded(row))
  }
  return [...words.values()]
}

async function writeExample({ db }: Pick<MigrateUpArgs, 'db'>, example: PlannedExample): Promise<void> {
  const main = example.published ?? example.draft
  if (!main) return
  const status = example.published ? 'published' : 'draft'
  const inserted = await db.execute(sql`
    INSERT INTO "examples" (
      "german_sentence", "english_translation", "word_id", "kind", "order", "lifecycle_status",
      "has_recording", "edited", "open_import_conflict", "archived_by_import", "_status", "created_at", "updated_at"
    )
    VALUES (
      ${main.germanSentence}, ${main.englishTranslation}, ${example.word}, 'learner-sentence', ${main.order}, 'active',
      false, false, false, false, ${status}::"enum_examples_status", now(), now()
    )
    RETURNING "id";
  `)
  const id = (inserted.rows[0] as Row).id
  const versions = [
    ...(example.published ? [{ status: 'published', values: example.published }] : []),
    ...(example.draft ? [{ status: 'draft', values: example.draft }] : []),
  ]
  for (const [index, version] of versions.entries()) {
    // The last version is the latest; clock_timestamp keeps the draft newer than the published one.
    await db.execute(sql`
      INSERT INTO "_examples_v" (
        "parent_id", "version_german_sentence", "version_english_translation", "version_word_id", "version_kind",
        "version_order", "version_lifecycle_status", "version_has_recording", "version_edited",
        "version_open_import_conflict", "version_archived_by_import", "version__status", "version_created_at",
        "version_updated_at", "created_at", "updated_at", "latest"
      )
      VALUES (
        ${id}, ${version.values.germanSentence}, ${version.values.englishTranslation}, ${example.word},
        'learner-sentence', ${version.values.order}, 'active', false, false, false, false,
        ${version.status}::"enum__examples_v_version_status", now(), clock_timestamp(), now(), clock_timestamp(),
        ${index === versions.length - 1}
      );
    `)
  }
}

/**
 * Issue #23: the words' embedded examples (the hand-written seed era's
 * `words.examples`, published and in unpublished drafts) move to the Examples
 * collection before the migration drops the embedded field, as
 * `planEmbeddedExampleMove` decides. Each becomes an example written in
 * Vashabid (no import key) of the kind "learner sentence", with its English
 * explanation as the English translation and its versions as Payload writes
 * them. Older word versions' examples go with the field.
 */
export async function moveEmbeddedWordExamples({ db, payload }: Pick<MigrateUpArgs, 'db' | 'payload'>): Promise<void> {
  const plan = planEmbeddedExampleMove(await readWordExampleStates({ db }))
  for (const warning of plan.warnings) payload.logger.warn(warning)
  for (const example of plan.examples) await writeExample({ db }, example)
  payload.logger.info(
    `Moved ${plan.examples.length} embedded examples into the examples collection (${plan.examples.filter((example) => example.draft).length} with a draft)`,
  )
}
