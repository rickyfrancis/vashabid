/**
 * Wörter's word-relation tables (#25), copied from the Wörter snapshot's
 * schema (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro" '.schema collocations'`
 * and the like), so prepare is tested against the real column shapes.
 * `createWorterDatabase` creates them empty.
 */
export const RELATION_TABLES = [
  `CREATE TABLE collocations (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL, partner TEXT NOT NULL, partner_pos TEXT NOT NULL,
  partner_word_id INTEGER REFERENCES words(id), pattern TEXT NOT NULL, prep TEXT, phrase TEXT, "case" TEXT,
  case_share REAL, case_measured TEXT, score REAL NOT NULL, count INTEGER NOT NULL, source TEXT NOT NULL,
  leipzig_score REAL, example_source TEXT NOT NULL, example_id INTEGER, example_de TEXT NOT NULL, example_en TEXT,
  example_url TEXT, fixed TEXT CHECK (fixed IN ('words.prepositions', 'fixed_prepositions')), fixed_case TEXT,
  weak INTEGER NOT NULL DEFAULT 0 CHECK (weak IN (0, 1))
)`,
  `CREATE TABLE fixed_prepositions (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL, preposition TEXT NOT NULL, "case" TEXT,
  case_share REAL, display TEXT NOT NULL, sources TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK (confidence IN ('dictionary', 'object', 'co-occurrence')), count INTEGER NOT NULL, object_count INTEGER NOT NULL,
  share REAL, lift REAL, english TEXT, example_source TEXT, example_id INTEGER, example_de TEXT, example_en TEXT,
  note TEXT
)`,
  `CREATE TABLE word_family (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  member_lemma TEXT NOT NULL, member_pos TEXT NOT NULL, member_word_id INTEGER REFERENCES words(id),
  relation TEXT NOT NULL, distance INTEGER NOT NULL, via TEXT, support TEXT NOT NULL, same_cluster INTEGER,
  conversion INTEGER NOT NULL, sources TEXT NOT NULL, sub_pm REAL, news_pm REAL, shown INTEGER NOT NULL,
  PRIMARY KEY (word_id, member_lemma, member_pos)
)`,
  `CREATE TABLE word_compounds (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL,
  compound_lemma TEXT NOT NULL, compound_pos TEXT NOT NULL, compound_word_id INTEGER REFERENCES words(id),
  position TEXT, linking TEXT, sub_pm REAL, news_pm REAL, common INTEGER NOT NULL, sources TEXT NOT NULL,
  PRIMARY KEY (word_id, compound_lemma, compound_pos)
)`,
  `CREATE TABLE compound_parts (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL, kind TEXT NOT NULL, role TEXT NOT NULL,
  form TEXT, lemma TEXT, pos TEXT, part_word_id INTEGER REFERENCES words(id), aligned INTEGER NOT NULL,
  sources TEXT NOT NULL, PRIMARY KEY (word_id, sort)
)`,
  `CREATE TABLE topics (
  id TEXT PRIMARY KEY, sort INTEGER NOT NULL, name TEXT NOT NULL, name_de TEXT NOT NULL, about TEXT,
  words INTEGER NOT NULL, words_1_50 INTEGER NOT NULL
)`,
  `CREATE TABLE word_topics (
  word_id INTEGER NOT NULL REFERENCES words(id), sort INTEGER NOT NULL, topic_id TEXT NOT NULL REFERENCES topics(id),
  sense_id INTEGER REFERENCES senses(id), source TEXT NOT NULL, evidence TEXT NOT NULL,
  PRIMARY KEY (word_id, topic_id)
)`,
  // A meaning's topics (#235).
  `CREATE TABLE sense_topics (
  sense_id INTEGER NOT NULL REFERENCES senses(id), word_id INTEGER NOT NULL REFERENCES words(id),
  topic_id TEXT NOT NULL REFERENCES topics(id), votes INTEGER NOT NULL, evidence TEXT NOT NULL,
  PRIMARY KEY (sense_id, topic_id)
)`,
] as const

/** A row of Wörter's `collocations`: one word that goes with the word. */
export interface WorterCollocationRow {
  case?: null | string
  case_measured?: null | string
  case_share?: null | number
  /** Default 3. */
  count?: number
  example_de: string
  example_en?: null | string
  example_id?: null | number
  /** Default `tatoeba`. */
  example_source?: string
  example_url?: null | string
  fixed?: null | string
  fixed_case?: null | string
  leipzig_score?: null | number
  partner: string
  partner_pos: string
  partner_word_id?: null | number
  pattern: string
  phrase?: null | string
  prep?: null | string
  /** Default 10. */
  score?: number
  sort: number
  /** Default `tatoeba`. */
  source?: string
  /** Default 0. */
  weak?: number
  word_id: number
}

/** A row of Wörter's `fixed_prepositions`: the preposition an adjective or noun takes. */
export interface WorterFixedPrepositionRow {
  case?: null | string
  case_share?: null | number
  /** Default `dictionary`. */
  confidence?: string
  /** Default 1. */
  count?: number
  display: string
  english?: null | string
  example_de?: null | string
  example_en?: null | string
  example_id?: null | number
  example_source?: null | string
  lift?: null | number
  note?: null | string
  /** Default 0. */
  object_count?: number
  preposition: string
  share?: null | number
  sort: number
  /** Default `["worter"]`. */
  sources?: string
  word_id: number
}

/** A row of Wörter's `word_family`: a member of the word's family. */
export interface WorterFamilyRow {
  /** Default 0. */
  conversion?: number
  /** Default 1. */
  distance?: number
  member_lemma: string
  member_pos: string
  member_word_id?: null | number
  news_pm?: null | number
  relation: string
  same_cluster?: null | number
  /** Default 1. */
  shown?: number
  sort: number
  /** Default `["wikt-de"]`. */
  sources?: string
  sub_pm?: null | number
  /** Default `wiktionary`. */
  support?: string
  via?: null | string
  word_id: number
}

/** A row of Wörter's `word_compounds`: a compound that contains the word. */
export interface WorterCompoundRow {
  /** Default 1. */
  common?: number
  compound_lemma: string
  compound_pos: string
  compound_word_id?: null | number
  linking?: null | string
  news_pm?: null | number
  position?: null | string
  sort: number
  /** Default `["wikt-de"]`. */
  sources?: string
  sub_pm?: null | number
  word_id: number
}

/** A row of Wörter's `compound_parts`: one part of how the word is built. */
export interface WorterCompoundPartRow {
  /** Default 1. */
  aligned?: number
  form?: null | string
  kind: string
  lemma?: null | string
  part_word_id?: null | number
  pos?: null | string
  role: string
  sort: number
  /** Default `["wikt-de"]`. */
  sources?: string
  word_id: number
}

/** A row of Wörter's `topics`. */
export interface WorterTopicRow {
  about?: null | string
  id: string
  name: string
  name_de: string
  sort: number
  /** Default 0. */
  words?: number
  /** Default 0. */
  words_1_50?: number
}

/** A row of Wörter's `word_topics`: one topic of a word. */
export interface WorterWordTopicRow {
  /** Default `odenet`. */
  evidence?: string
  sense_id?: null | number
  sort: number
  /** Default `odenet`. */
  source?: string
  topic_id: string
  word_id: number
}

/** A row of Wörter's `sense_topics`: one topic of a meaning (#235). */
export interface WorterSenseTopicRow {
  /** A JSON list, each entry a kind and what it found (`de:Sportart`). */
  evidence: string
  sense_id: number
  topic_id: string
  votes: number
  word_id: number
}

export interface WorterRelationTables {
  collocations?: readonly WorterCollocationRow[]
  compound_parts?: readonly WorterCompoundPartRow[]
  fixed_prepositions?: readonly WorterFixedPrepositionRow[]
  topics?: readonly WorterTopicRow[]
  sense_topics?: readonly WorterSenseTopicRow[]
  word_compounds?: readonly WorterCompoundRow[]
  word_family?: readonly WorterFamilyRow[]
  word_topics?: readonly WorterWordTopicRow[]
}

/** Wörter's NOT NULL columns of the relation tables, filled when a test leaves them out. */
export const relationRowDefaults: Record<keyof WorterRelationTables, object> = {
  collocations: { count: 3, example_source: 'tatoeba', score: 10, source: 'tatoeba', weak: 0 },
  compound_parts: { aligned: 1, sources: '["wikt-de"]' },
  fixed_prepositions: { confidence: 'dictionary', count: 1, object_count: 0, sources: '["worter"]' },
  sense_topics: {},
  topics: { words: 0, words_1_50: 0 },
  word_compounds: { common: 1, sources: '["wikt-de"]' },
  word_family: { conversion: 0, distance: 1, shown: 1, sources: '["wikt-de"]', support: 'wiktionary' },
  word_topics: { evidence: 'odenet', source: 'odenet' },
}
