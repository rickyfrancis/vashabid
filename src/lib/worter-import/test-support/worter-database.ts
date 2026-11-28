import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { BATCH_TABLES } from './worter-batches'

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

/** Wörter's `senses` and `synonyms` tables, copied from the snapshot's schema. */
const SENSES_TABLE = `CREATE TABLE senses (
  id INTEGER PRIMARY KEY, word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  homograph INTEGER, source TEXT NOT NULL, source_sense TEXT, definition_de TEXT, english TEXT,
  gloss_en TEXT, qualifier TEXT, usage TEXT
)`
const SYNONYMS_TABLE = `CREATE TABLE synonyms (
  word_id INTEGER NOT NULL REFERENCES words(id), sense_id INTEGER REFERENCES senses(id), kind TEXT NOT NULL,
  sort INTEGER NOT NULL, term TEXT NOT NULL, sources TEXT NOT NULL, usage TEXT, flagged INTEGER NOT NULL,
  term_word_id INTEGER REFERENCES words(id)
)`

/** Tables prepare must never copy (spec #15: left out of the bundle). */
const SOURCES_TABLE = `CREATE TABLE sources (id INTEGER PRIMARY KEY, name TEXT, license TEXT, url TEXT)`
const OVERRIDES_TABLE = `CREATE TABLE overrides (id INTEGER PRIMARY KEY, word_id INTEGER, field TEXT, value TEXT)`

export interface WorterWordRow {
  article?: null | string
  batch: number
  cefr: string
  cefr_source?: null | string
  display: string
  english?: null | string
  gender?: null | string
  id?: number
  ipa?: null | string
  ipa_source?: null | string
  lemma: string
  pos: string
  rank: number
  review_note?: null | string
  antonyms?: null | string
  synonym_usage?: null | string
  synonyms?: null | string
  usage?: null | string
  verified?: null | string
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
  source?: string
  source_sense?: null | string
  usage?: null | string
  word_id: number
}

/** A row of Wörter's `synonyms`: per sense, or word-level without one. */
export interface WorterSynonymRow {
  flagged?: number
  kind: 'antonym' | 'synonym'
  sense_id?: null | number
  sort: number
  sources?: string
  term: string
  term_word_id?: null | number
  usage?: null | string
  word_id: number
}

export interface WorterDatabaseContent {
  senses?: readonly WorterSenseRow[]
  synonyms?: readonly WorterSynonymRow[]
}

/**
 * Builds a tiny Wörter database on disk with the given words and returns its
 * path. Every test gets its own directory.
 */
export function createWorterDatabase(
  words: readonly WorterWordRow[],
  { senses = [], synonyms = [] }: WorterDatabaseContent = {},
): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'worter-test-'))
  const databasePath = path.join(directory, 'worter.db')
  const database = new DatabaseSync(databasePath)

  database.exec(WORDS_TABLE)
  database.exec(SENSES_TABLE)
  database.exec(SYNONYMS_TABLE)
  database.exec(SOURCES_TABLE)
  database.exec(OVERRIDES_TABLE)
  database.exec(BATCH_TABLES)
  database.exec(
    `INSERT INTO sources (name, license, url) VALUES ('wiktionary-de', 'CC BY-SA 4.0', 'https://de.wiktionary.org')`,
  )

  const insert = database.prepare(
    `INSERT INTO words (id, rank, batch, lemma, display, pos, article, gender, usage, english, cefr, cefr_source, ipa, ipa_source, verified, review_note, synonyms, synonym_usage, antonyms)
     VALUES (:id, :rank, :batch, :lemma, :display, :pos, :article, :gender, :usage, :english, :cefr, :cefr_source, :ipa, :ipa_source, :verified, :review_note, :synonyms, :synonym_usage, :antonyms)`,
  )

  for (const word of words) {
    insert.run({
      antonyms: word.antonyms ?? null,
      article: word.article ?? null,
      batch: word.batch,
      cefr: word.cefr,
      cefr_source: word.cefr_source ?? 'verbformen',
      display: word.display,
      english: word.english ?? null,
      gender: word.gender ?? null,
      id: word.id ?? word.rank,
      ipa: word.ipa ?? null,
      ipa_source: word.ipa_source ?? null,
      lemma: word.lemma,
      pos: word.pos,
      rank: word.rank,
      review_note: word.review_note ?? null,
      synonym_usage: word.synonym_usage ?? null,
      synonyms: word.synonyms ?? null,
      usage: word.usage ?? null,
      verified: word.verified ?? null,
    })
  }

  const insertSense = database.prepare(
    `INSERT INTO senses (id, word_id, sort, homograph, source, source_sense, definition_de, english, gloss_en, qualifier, usage)
     VALUES (:id, :word_id, :sort, :homograph, :source, :source_sense, :definition_de, :english, :gloss_en, :qualifier, :usage)`,
  )
  for (const sense of senses) {
    insertSense.run({
      definition_de: sense.definition_de ?? null,
      english: sense.english ?? null,
      gloss_en: sense.gloss_en ?? null,
      homograph: sense.homograph ?? null,
      id: sense.id,
      qualifier: sense.qualifier ?? null,
      sort: sense.sort,
      source: sense.source ?? 'wiktionary-de',
      source_sense: sense.source_sense ?? null,
      usage: sense.usage ?? null,
      word_id: sense.word_id,
    })
  }

  const insertSynonym = database.prepare(
    `INSERT INTO synonyms (word_id, sense_id, kind, sort, term, sources, usage, flagged, term_word_id)
     VALUES (:word_id, :sense_id, :kind, :sort, :term, :sources, :usage, :flagged, :term_word_id)`,
  )
  for (const synonym of synonyms) {
    insertSynonym.run({
      flagged: synonym.flagged ?? 0,
      kind: synonym.kind,
      sense_id: synonym.sense_id ?? null,
      sort: synonym.sort,
      sources: synonym.sources ?? '["openthesaurus"]',
      term: synonym.term,
      term_word_id: synonym.term_word_id ?? null,
      usage: synonym.usage ?? '[]',
      word_id: synonym.word_id,
    })
  }

  database.close()
  return databasePath
}
