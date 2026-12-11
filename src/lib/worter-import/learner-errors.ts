import type { DatabaseSync } from 'node:sqlite'

import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import type { ImportedCollection, ImportReferences } from './imported-collection'

/** How often learners at one CEFR level make an error type: measured figures, read-only in the admin. */
export interface PreparedLearnerErrorLevel {
  errors: null | number
  level: CefrLevel
  /** Errors per 100 words the learners wrote. */
  per100Words: null | number
  /** Learner texts and words of that level the figures are counted over. */
  texts: null | number
  words: null | number
}

/** A real learner's sentence with the error marked, and its correction. */
export interface PreparedLearnerErrorExample {
  correctedSentence: string
  /** The learner's sentence, the wrong part in `[brackets]`. */
  learnerSentence: string
  level: CefrLevel
  /** Wörter's id of the learner text it comes from; Wörter has none for some. */
  textId: null | string
  /** Import key of the grammar topic whose page shows it. */
  topic: null | string
}

/**
 * A learner error as the Wörter import writes it (#33): one error type
 * (`G_Art`: articles), its figures per CEFR level and its learner sentences.
 */
export interface PreparedLearnerError {
  description: null | string
  errorType: string
  /** By CEFR level, then in Wörter's order. */
  examples: PreparedLearnerErrorExample[]
  /** The error type: its identity across imports. */
  importKey: string
  /** In CEFR order. */
  levels: PreparedLearnerErrorLevel[]
  /** Import key of the grammar topic the error type belongs to. */
  topic: null | string
}

interface LearnerErrorRow {
  description: null | string
  error_type: string
  errors: null | number
  level: string
  per_100_words: null | number
  texts: null | number
  topic_id: null | string
  words: null | number
}

interface ExampleRow {
  corrected: string
  error_type: string
  learner: string
  level: string
  text_id: null | string
  topic_id: null | string
}

function text(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

function toLevel(value: string, errorType: string): CefrLevel {
  const level = value.trim()
  if (!(cefrLevels as readonly string[]).includes(level)) {
    throw new Error(`Unknown CEFR level "${level}" for learner error ${errorType}`)
  }
  return level as CefrLevel
}

const levelOrder = (level: CefrLevel) => cefrLevels.indexOf(level)

/**
 * prepare: Wörter's `learner_errors` and `learner_error_examples` → one
 * learner error per error type. An unknown CEFR level or topic, a level given
 * twice, or an example of an error type without figures stops prepare.
 */
export function readLearnerErrors(database: DatabaseSync, topicImportKeys: ReadonlySet<string>): PreparedLearnerError[] {
  const rows = database
    .prepare(
      `SELECT error_type, description, topic_id, level, texts, words, errors, per_100_words
       FROM learner_errors ORDER BY error_type, rowid`,
    )
    .all() as unknown as LearnerErrorRow[]
  const exampleRows = database
    .prepare('SELECT error_type, level, learner, corrected, text_id, topic_id FROM learner_error_examples ORDER BY rowid')
    .all() as unknown as ExampleRow[]

  const knownTopic = (topic: null | string, errorType: string) => {
    const key = text(topic)
    if (key !== null && !topicImportKeys.has(key)) {
      throw new Error(`Learner error ${errorType} belongs to ${key}, which Wörter has no topic for`)
    }
    return key
  }

  const errors = new Map<string, PreparedLearnerError>()
  for (const row of rows) {
    const errorType = row.error_type.trim()
    const error = errors.get(errorType) ?? {
      description: text(row.description),
      errorType,
      examples: [],
      importKey: errorType,
      levels: [],
      topic: knownTopic(row.topic_id, errorType),
    }
    const level = toLevel(row.level, errorType)
    if (error.levels.some((entry) => entry.level === level)) {
      throw new Error(`Learner error ${errorType} has level ${level} twice`)
    }
    error.levels.push({
      errors: row.errors,
      level,
      per100Words: row.per_100_words,
      texts: row.texts,
      words: row.words,
    })
    errors.set(errorType, error)
  }

  for (const row of exampleRows) {
    const errorType = row.error_type.trim()
    const error = errors.get(errorType)
    if (!error) {
      throw new Error(`A learner error example has the error type ${errorType}, which Wörter has no figures for`)
    }
    error.examples.push({
      correctedSentence: row.corrected.trim(),
      learnerSentence: row.learner.trim(),
      level: toLevel(row.level, errorType),
      textId: text(row.text_id),
      topic: knownTopic(row.topic_id, errorType),
    })
  }

  return [...errors.values()].map((error) => ({
    ...error,
    // Stable sorts: Wörter's order within a level.
    examples: error.examples.toSorted((a, b) => levelOrder(a.level) - levelOrder(b.level)),
    levels: error.levels.toSorted((a, b) => levelOrder(a.level) - levelOrder(b.level)),
  }))
}

type Data = Record<string, unknown>

function rows(value: unknown): Data[] {
  return (value as Data[] | null | undefined) ?? []
}

function relationshipID(value: unknown): null | number {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return ((value as { id?: unknown }).id as number | undefined) ?? null
  return value as number
}

/** A topic the bundle doesn't hold (a subset's) is left out, as a phrase's missing word is. */
function storedTopic(topic: null | string, references: ImportReferences): null | number {
  return topic === null ? null : (references['grammar-topics']?.get(topic) ?? null)
}

function importedLearnerErrorFields(error: PreparedLearnerError, references: ImportReferences) {
  return {
    description: error.description,
    errorType: error.errorType,
    examples: error.examples.map((example) => ({
      correctedSentence: example.correctedSentence,
      learnerSentence: example.learnerSentence,
      level: example.level,
      textId: example.textId,
      topic: storedTopic(example.topic, references),
    })),
    levels: error.levels.map((level) => ({ ...level })),
    topic: storedTopic(error.topic, references),
  }
}

/**
 * Learner errors take part in re-imports by error type. Their topics are
 * relationships, written (and fingerprinted) as the stored ids the grammar
 * topics' load gave them; the levels and examples as plain rows.
 */
export const importedLearnerErrors: ImportedCollection<PreparedLearnerError> = {
  collection: 'learner-errors',
  // Published as reviewed (ADR 0005).
  createData: (error, references) => ({
    ...importedLearnerErrorFields(error, references),
    _status: 'published',
    importKey: error.importKey,
    lifecycleStatus: 'active',
  }),
  importedValues: (source: Data) => ({
    description: source.description ?? null,
    errorType: source.errorType ?? null,
    examples: rows(source.examples).map((example) => ({
      correctedSentence: example.correctedSentence ?? null,
      learnerSentence: example.learnerSentence ?? null,
      level: example.level ?? null,
      textId: example.textId ?? null,
      topic: relationshipID(example.topic),
    })),
    levels: rows(source.levels).map((level) => ({
      errors: level.errors ?? null,
      level: level.level ?? null,
      per100Words: level.per100Words ?? null,
      texts: level.texts ?? null,
      words: level.words ?? null,
    })),
    topic: relationshipID(source.topic),
  }),
  title: (doc) => String(doc.description ?? doc.errorType ?? ''),
  updateData: importedLearnerErrorFields,
}
