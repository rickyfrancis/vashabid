import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { BATCH_TABLES } from './worter-batches'
import { GRAMMAR_TABLES } from './worter-grammar'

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
  usage?: null | string
  verified?: null | string
}

/**
 * Builds a tiny Wörter database on disk with the given words and returns its
 * path. Every test gets its own directory.
 */
export function createWorterDatabase(words: readonly WorterWordRow[]): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'worter-test-'))
  const databasePath = path.join(directory, 'worter.db')
  const database = new DatabaseSync(databasePath)

  database.exec(WORDS_TABLE)
  database.exec(SOURCES_TABLE)
  database.exec(OVERRIDES_TABLE)
  database.exec(BATCH_TABLES)
  for (const table of GRAMMAR_TABLES) database.exec(table)
  database.exec(
    `INSERT INTO sources (name, license, url) VALUES ('wiktionary-de', 'CC BY-SA 4.0', 'https://de.wiktionary.org')`,
  )

  const insert = database.prepare(
    `INSERT INTO words (id, rank, batch, lemma, display, pos, article, gender, usage, english, cefr, cefr_source, ipa, ipa_source, verified, review_note)
     VALUES (:id, :rank, :batch, :lemma, :display, :pos, :article, :gender, :usage, :english, :cefr, :cefr_source, :ipa, :ipa_source, :verified, :review_note)`,
  )

  for (const word of words) {
    insert.run({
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
      usage: word.usage ?? null,
      verified: word.verified ?? null,
    })
  }

  database.close()
  return databasePath
}
