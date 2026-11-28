import { DatabaseSync } from 'node:sqlite'

import { nounArticles, type NounArticle } from '@/features/words/forms'

import type { ImportedCollection } from './imported-collection'

/**
 * A gender rule as the Wörter import writes it: an ending that predicts a
 * noun's gender, with Wörter's measured figures of how reliably it does.
 */
export interface PreparedGenderRule {
  article: NounArticle
  ending: string
  /** Wörter's examples, as one comma-separated line. */
  examples: null | string
  exceptionsExample: null | string
  families: number
  familyExceptions: number
  /** The ending (`-ung`): the rule's identity across Wörter imports. */
  importKey: string
  /** Whether Wikipedia's "Grammatical gender in German" lists this rule. */
  listedOnWikipedia: boolean
  listWordExceptions: number
  listWords: number
  note: null | string
  nouns: number
  reliability: number
  typeReliability: number
}

interface GenderRuleRow {
  article: string
  examples: null | string
  exceptions_example: null | string
  families: number
  family_exceptions: number
  note: null | string
  nouns: number
  reliability: number
  suffix: string
  type_reliability: number
  wikipedia: string
  word_exceptions: number
  words: number
}

function text(value: null | string): null | string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

function toArticle(row: GenderRuleRow): NounArticle {
  if (!(nounArticles as readonly string[]).includes(row.article)) {
    throw new Error(`Unknown Wörter article "${row.article}" for gender rule ${row.suffix}`)
  }
  return row.article as NounArticle
}

/** Wörter records Wikipedia's listing as `rule: <article>` or `not listed`. */
function toListedOnWikipedia(row: GenderRuleRow): boolean {
  if (row.wikipedia === 'not listed') return false
  if (row.wikipedia.startsWith('rule:')) return true
  throw new Error(`Unknown Wikipedia listing "${row.wikipedia}" for gender rule ${row.suffix}`)
}

/**
 * Every gender rule, the most common endings among the list words first.
 * The seed fixture takes them all: there are only a few dozen.
 */
export function readGenderRules(databasePath: string): PreparedGenderRule[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const rows = database
      .prepare(`SELECT * FROM gender_rules ORDER BY words DESC, suffix`)
      .all() as unknown as GenderRuleRow[]
    return rows.map((row) => ({
      article: toArticle(row),
      ending: row.suffix.trim(),
      examples: text(row.examples),
      exceptionsExample: text(row.exceptions_example),
      families: row.families,
      familyExceptions: row.family_exceptions,
      importKey: row.suffix.trim(),
      listedOnWikipedia: toListedOnWikipedia(row),
      listWordExceptions: row.word_exceptions,
      listWords: row.words,
      note: text(row.note),
      nouns: row.nouns,
      reliability: row.reliability,
      typeReliability: row.type_reliability,
    }))
  } finally {
    database.close()
  }
}

/** A gender rule's imported fields, as the import writes them (create and update). */
function importedGenderRuleFields(rule: PreparedGenderRule) {
  return {
    article: rule.article,
    ending: rule.ending,
    examples: rule.examples,
    exceptionsExample: rule.exceptionsExample,
    families: rule.families,
    familyExceptions: rule.familyExceptions,
    listedOnWikipedia: rule.listedOnWikipedia,
    listWordExceptions: rule.listWordExceptions,
    listWords: rule.listWords,
    note: rule.note,
    nouns: rule.nouns,
    reliability: rule.reliability,
    typeReliability: rule.typeReliability,
  }
}

type Data = Record<string, unknown>

/** Gender rules take part in re-imports by their ending (Wörter's suffix). */
export const importedGenderRules: ImportedCollection<PreparedGenderRule> = {
  collection: 'gender-rules',
  // Published as reviewed (ADR 0005).
  createData: (rule) => ({
    ...importedGenderRuleFields(rule),
    _status: 'published',
    importKey: rule.importKey,
    lifecycleStatus: 'active',
  }),
  // Stored fingerprints from before #61 cover the rule's fields as of #20.
  fieldsBeforeRecording: [
    [
      'article',
      'ending',
      'examples',
      'exceptionsExample',
      'families',
      'familyExceptions',
      'listedOnWikipedia',
      'listWordExceptions',
      'listWords',
      'note',
      'nouns',
      'reliability',
      'typeReliability',
    ],
  ],
  importedValues: (source: Data) => ({
    article: source.article ?? null,
    ending: source.ending ?? null,
    examples: source.examples ?? null,
    exceptionsExample: source.exceptionsExample ?? null,
    families: source.families ?? null,
    familyExceptions: source.familyExceptions ?? null,
    listedOnWikipedia: source.listedOnWikipedia ?? false,
    listWordExceptions: source.listWordExceptions ?? null,
    listWords: source.listWords ?? null,
    note: source.note ?? null,
    nouns: source.nouns ?? null,
    reliability: source.reliability ?? null,
    typeReliability: source.typeReliability ?? null,
  }),
  title: (doc) => String(doc.ending ?? ''),
  updateData: importedGenderRuleFields,
}
