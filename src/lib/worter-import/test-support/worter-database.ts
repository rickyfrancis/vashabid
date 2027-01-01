import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { SOURCES_TABLE } from './worter-sources'
import { BATCH_TABLES } from './worter-batches'
import { GRAMMAR_TABLES } from './worter-grammar'
import { GRAMMAR_EXERCISES_TABLE } from './worter-grammar-exercises'
import { GRAMMAR_EXAMPLE_TABLES } from './worter-grammar-examples'
import { READING_TABLES } from './worter-reading'
import { RELATION_TABLES, relationRowDefaults, type WorterRelationTables } from './worter-relations'
import { PHRASE_TABLES } from './worter-phrases'
import { LINK_TEMPLATES_TABLE } from './worter-outside-links'
import { MISTAKE_TABLES } from './worter-mistakes'

/**
 * Wörter's `words` table, copied from the Wörter snapshot's schema
 * (`sqlite_master`), so prepare is tested against the real column shapes.
 */
const WORDS_TABLE = `CREATE TABLE words (
  id INTEGER PRIMARY KEY, rank INTEGER UNIQUE NOT NULL, batch INTEGER NOT NULL,
  lemma TEXT NOT NULL, display TEXT NOT NULL, pos TEXT NOT NULL, pos_de TEXT,
  article TEXT, articles_all TEXT, gender TEXT, plural TEXT, genitive TEXT, plural_only INTEGER, singular_only INTEGER,
  present_3sg TEXT, praeteritum TEXT, partizip2 TEXT, auxiliary TEXT, auxiliary_note TEXT, separable INTEGER,
  verb_type TEXT, is_irregular INTEGER, present_change TEXT, ablaut TEXT, strong_class INTEGER,
  object_cases TEXT, transitivity TEXT, valency TEXT, prepositions TEXT, reflexive TEXT, reflexive_share REAL, reflexive_use TEXT, comparative TEXT, superlative TEXT,
  governs_case TEXT, case_note TEXT, contraction_of TEXT, usage TEXT, usage_any TEXT,
  english TEXT, definitions_de TEXT, cefr TEXT, cefr_source TEXT,
  frequency INTEGER, per_million REAL, forms_seen TEXT,
  ipa TEXT, ipa_source TEXT, hyphenation TEXT, audio_url TEXT, synonyms TEXT, synonym_usage TEXT, antonyms TEXT,
  dwds_url TEXT, main_phrase TEXT, main_phrase_en TEXT, duplicate_of INTEGER REFERENCES words(id),
  verified TEXT, review_note TEXT
, coverage_spoken REAL, coverage_written REAL)`

/** Wörter's `senses` and `synonyms` tables (#22), copied from the snapshot's schema. */
const MEANING_TABLES = [
  `CREATE TABLE senses (
  id INTEGER PRIMARY KEY, word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  homograph INTEGER, source TEXT NOT NULL, source_sense TEXT, definition_de TEXT, english TEXT,
  gloss_en TEXT, qualifier TEXT, usage TEXT
)`,
  `CREATE TABLE synonyms (
  word_id INTEGER NOT NULL REFERENCES words(id), sense_id INTEGER REFERENCES senses(id), kind TEXT NOT NULL,
  sort INTEGER NOT NULL, term TEXT NOT NULL, sources TEXT NOT NULL, usage TEXT, flagged INTEGER NOT NULL,
  term_word_id INTEGER REFERENCES words(id)
)`,
]

/** Wörter's `examples` table (#23), copied from the snapshot's schema. */
const EXAMPLES_TABLE = `CREATE TABLE examples (
  id INTEGER PRIMARY KEY, word_id INTEGER NOT NULL REFERENCES words(id),
  sort INTEGER NOT NULL, de TEXT NOT NULL, en TEXT, source TEXT NOT NULL,
  source_id INTEGER, source_url TEXT, date TEXT,
  audio_url TEXT, audio_license TEXT, audio_by TEXT, audio_attribution_url TEXT,
  sense_id INTEGER REFERENCES senses(id), max_batch INTEGER, unknown INTEGER
)`

/** A table prepare must never copy (spec #15: left out of the bundle). */
const OVERRIDES_TABLE = `CREATE TABLE overrides (id INTEGER PRIMARY KEY, word_id INTEGER, field TEXT, value TEXT)`

/**
 * The form tables issue #20 reads, copied from the snapshot's schema
 * (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro" '.schema <table>'`).
 */
const FORM_TABLES = [
  `CREATE TABLE gender_rules (
  suffix TEXT PRIMARY KEY, gender TEXT NOT NULL, article TEXT NOT NULL, reliability REAL NOT NULL,
  nouns INTEGER NOT NULL, families INTEGER NOT NULL, family_exceptions INTEGER NOT NULL, type_reliability REAL NOT NULL,
  exceptions_example TEXT, examples TEXT, words INTEGER NOT NULL, word_exceptions INTEGER NOT NULL,
  wikipedia TEXT NOT NULL, note TEXT
)`,
  `CREATE TABLE noun_cases (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  "case" TEXT NOT NULL, number TEXT NOT NULL, form TEXT NOT NULL
)`,
  `CREATE TABLE noun_patterns (
  word_id INTEGER PRIMARY KEY REFERENCES words(id), gender_rule TEXT REFERENCES gender_rules(suffix),
  gender_exception INTEGER, plural_pattern TEXT, plural_issue TEXT
)`,
  `CREATE TABLE adjective_declension (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  declension TEXT NOT NULL, "case" TEXT NOT NULL, gender TEXT NOT NULL, form TEXT NOT NULL
)`,
  // Issue #21's verb forms.
  `CREATE TABLE conjugations (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  tense TEXT NOT NULL, person TEXT NOT NULL, form TEXT NOT NULL
)`,
]

export interface WorterGenderRuleRow {
  article: string
  examples?: null | string
  exceptions_example?: null | string
  families: number
  family_exceptions: number
  gender: string
  note?: null | string
  nouns: number
  reliability: number
  suffix: string
  type_reliability: number
  wikipedia: string
  word_exceptions: number
  words: number
}

export interface WorterNounCaseRow {
  case: string
  form: string
  number: string
  sort: number
  word_id: number
}

export interface WorterNounPatternRow {
  gender_exception?: null | number
  gender_rule?: null | string
  plural_issue?: null | string
  plural_pattern?: null | string
  word_id: number
}

export interface WorterAdjectiveDeclensionRow {
  case: string
  declension: string
  form: string
  gender: string
  sort: number
  word_id: number
}

export interface WorterConjugationRow {
  form: string
  person: string
  sort: number
  tense: string
  word_id: number
}

/** A row of Wörter's `senses`: one meaning of a word. */
export interface WorterSenseRow {
  definition_de?: null | string
  english?: null | string
  gloss_en?: null | string
  homograph?: null | number
  id: number
  qualifier?: null | string
  sort: number
  /** Default `wiktionary-de`. */
  source?: string
  source_sense?: null | string
  usage?: null | string
  word_id: number
}

/** A row of Wörter's `synonyms`: per sense, or word-level without one. */
export interface WorterSynonymRow {
  /** Default 0. */
  flagged?: number
  kind: 'antonym' | 'synonym'
  sense_id?: null | number
  sort: number
  /** Default `["openthesaurus"]`. */
  sources?: string
  term: string
  term_word_id?: null | number
  /** Default `[]`. */
  usage?: null | string
  word_id: number
}

/** A row of Wörter's `examples`: one example sentence of a word. */
export interface WorterExampleRow {
  audio_attribution_url?: null | string
  audio_by?: null | string
  audio_license?: null | string
  audio_url?: null | string
  date?: null | string
  de: string
  en?: null | string
  id: number
  max_batch?: null | number
  sense_id?: null | number
  sort: number
  /** Default `tatoeba`. */
  source?: string
  source_id?: null | number
  source_url?: null | string
  unknown?: null | number
  word_id: number
}

/** Rows of the form, meaning and example tables, inserted after the words. */
export interface WorterFormTables extends WorterRelationTables {
  adjective_declension?: readonly WorterAdjectiveDeclensionRow[]
  examples?: readonly WorterExampleRow[]
  conjugations?: readonly WorterConjugationRow[]
  gender_rules?: readonly WorterGenderRuleRow[]
  noun_cases?: readonly WorterNounCaseRow[]
  noun_patterns?: readonly WorterNounPatternRow[]
  senses?: readonly WorterSenseRow[]
  synonyms?: readonly WorterSynonymRow[]
}

/** Wörter's NOT NULL columns of the meaning tables, filled when a test leaves them out. */
const rowDefaults: Record<string, object> = {
  ...relationRowDefaults,
  examples: { source: 'tatoeba' },
  senses: { source: 'wiktionary-de' },
  synonyms: { flagged: 0, sources: '["openthesaurus"]', usage: '[]' },
}

/** The verb columns of Wörter's `words` (#21). */
export interface WorterVerbColumns {
  ablaut?: null | string
  auxiliary?: null | string
  auxiliary_note?: null | string
  is_irregular?: null | number
  object_cases?: null | string
  partizip2?: null | string
  praeteritum?: null | string
  prepositions?: null | string
  present_3sg?: null | string
  present_change?: null | string
  reflexive?: null | string
  reflexive_share?: null | number
  reflexive_use?: null | string
  separable?: null | number
  strong_class?: null | number
  transitivity?: null | string
  valency?: null | string
  verb_type?: null | string
}

export interface WorterWordRow extends WorterVerbColumns {
  article?: null | string
  /** The pronunciation recording, hyphenation and DWDS link (#28). */
  audio_url?: null | string
  dwds_url?: null | string
  hyphenation?: null | string
  articles_all?: null | string
  case_note?: null | string
  comparative?: null | string
  contraction_of?: null | string
  genitive?: null | string
  governs_case?: null | string
  plural?: null | string
  plural_only?: null | number
  singular_only?: null | number
  superlative?: null | string
  batch: number
  cefr: string
  cefr_source?: null | string
  display: string
  english?: null | string
  /** Wörter's forms seen in its corpora: a JSON list of lower-case forms (#24). */
  forms_seen?: null | string
  gender?: null | string
  id?: number
  ipa?: null | string
  ipa_source?: null | string
  lemma: string
  /** The word's main phrase and its English (#26). */
  main_phrase?: null | string
  main_phrase_en?: null | string
  pos: string
  /** Wörter's detailed German word types, a JSON list (#236). */
  pos_de?: null | string
  rank: number
  review_note?: null | string
  antonyms?: null | string
  synonym_usage?: null | string
  synonyms?: null | string
  usage?: null | string
  verified?: null | string
}

/**
 * Builds a tiny Wörter database on disk with the given words and returns its
 * path. Every test gets its own directory.
 */
export function createWorterDatabase(
  words: readonly WorterWordRow[],
  tables: WorterFormTables = {},
): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'worter-test-'))
  const databasePath = path.join(directory, 'worter.db')
  const database = new DatabaseSync(databasePath)
  // A throwaway file: waiting for the disk after every statement made tests time out on a busy machine.
  database.exec('PRAGMA synchronous = OFF')

  database.exec(WORDS_TABLE)
  database.exec(SOURCES_TABLE)
  database.exec(OVERRIDES_TABLE)
  for (const table of FORM_TABLES) database.exec(table)
  for (const table of MEANING_TABLES) database.exec(table)
  database.exec(EXAMPLES_TABLE)
  database.exec(BATCH_TABLES)
  for (const table of GRAMMAR_TABLES) database.exec(table)
  database.exec(GRAMMAR_EXERCISES_TABLE)
  for (const table of GRAMMAR_EXAMPLE_TABLES) database.exec(table)
  for (const table of READING_TABLES) database.exec(table)
  for (const table of RELATION_TABLES) database.exec(table)
  for (const table of PHRASE_TABLES) database.exec(table)
  database.exec(LINK_TEMPLATES_TABLE)
  for (const table of MISTAKE_TABLES) database.exec(table)

  for (const word of words) {
    insertRow(database, 'words', {
      ...word,
      cefr_source: word.cefr_source === undefined ? 'verbformen' : word.cefr_source,
      id: word.id ?? word.rank,
    })
  }
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows as readonly object[]) {
      insertRow(database, table, { ...rowDefaults[table], ...row })
    }
  }

  database.close()
  return databasePath
}

function insertRow(database: DatabaseSync, table: string, row: object): void {
  const entries = Object.entries(row).filter(([, value]) => value !== undefined)
  const columns = entries.map(([column]) => `"${column}"`).join(', ')
  const values = entries.map(() => '?').join(', ')
  database
    .prepare(`INSERT INTO ${table} (${columns}) VALUES (${values})`)
    .run(...(entries.map(([, value]) => value) as (null | number | string)[]))
}
