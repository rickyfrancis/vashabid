import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's mistake, learner error and false friend tables (#33), copied from
 * the Wörter snapshot's schema (`sqlite3 "file:$WORTER_SNAPSHOT?mode=ro"
 * '.schema grammar_mistakes'` and so on), so prepare is tested against the
 * real column shapes. `createWorterDatabase` creates them empty.
 */
export const MISTAKE_TABLES = [
  `CREATE TABLE grammar_mistakes (
  id INTEGER PRIMARY KEY, topic_id TEXT REFERENCES grammar_topics(id), source TEXT NOT NULL, rule_id TEXT,
  category TEXT, title TEXT, message_de TEXT, wrong TEXT, correction TEXT, correct TEXT, url TEXT,
  learner_relevant INTEGER NOT NULL CHECK (learner_relevant IN (0, 1)), relevance TEXT NOT NULL, message_en TEXT
)`,
  `CREATE INDEX grammar_mistakes_topic ON grammar_mistakes(topic_id, learner_relevant)`,
  `CREATE TABLE grammar_mistake_words (
  mistake_id INTEGER NOT NULL REFERENCES grammar_mistakes(id), word_id INTEGER NOT NULL REFERENCES words(id),
  role TEXT NOT NULL CHECK (role IN ('right', 'confused'))
)`,
  `CREATE INDEX grammar_mistake_words_word ON grammar_mistake_words(word_id)`,
  `CREATE TABLE learner_errors (
  error_type TEXT NOT NULL, description TEXT, topic_id TEXT REFERENCES grammar_topics(id), level TEXT NOT NULL,
  texts INTEGER, words INTEGER, errors INTEGER, per_100_words REAL
)`,
  `CREATE TABLE learner_error_examples (
  error_type TEXT NOT NULL, level TEXT NOT NULL, learner TEXT NOT NULL, corrected TEXT NOT NULL, text_id TEXT,
  topic_id TEXT REFERENCES grammar_topics(id)
)`,
  `CREATE TABLE false_friends (de TEXT NOT NULL, means_en TEXT, not_en TEXT, en_means_de TEXT, example TEXT)`,
] as const

/** A row of Wörter's `grammar_mistakes`. */
export interface WorterGrammarMistakeRow {
  category?: null | string
  correct?: null | string
  correction?: null | string
  id: number
  /** Default 1. */
  learner_relevant?: number
  message_de?: null | string
  message_en?: null | string
  /** Default `learner`. */
  relevance?: string
  rule_id?: null | string
  /** Default `languagetool`. */
  source?: string
  title?: null | string
  topic_id?: null | string
  url?: null | string
  wrong?: null | string
}

/** A row of Wörter's `grammar_mistake_words`: a right or confused word of a vocabulary mistake. */
export interface WorterGrammarMistakeWordRow {
  mistake_id: number
  role: 'confused' | 'right'
  word_id: number
}

/** A row of Wörter's `learner_errors`: one error type at one CEFR level. */
export interface WorterLearnerErrorRow {
  description?: null | string
  error_type: string
  errors?: null | number
  level: string
  per_100_words?: null | number
  texts?: null | number
  topic_id?: null | string
  words?: null | number
}

/** A row of Wörter's `learner_error_examples`. */
export interface WorterLearnerErrorExampleRow {
  corrected: string
  error_type: string
  learner: string
  level: string
  text_id?: null | string
  topic_id?: null | string
}

/** A row of Wörter's `false_friends`. */
export interface WorterFalseFriendRow {
  de: string
  en_means_de?: null | string
  example?: null | string
  means_en?: null | string
  not_en?: null | string
}

export interface WorterMistakeTables {
  falseFriends?: readonly WorterFalseFriendRow[]
  learnerErrorExamples?: readonly WorterLearnerErrorExampleRow[]
  learnerErrors?: readonly WorterLearnerErrorRow[]
  mistakeWords?: readonly WorterGrammarMistakeWordRow[]
  mistakes?: readonly WorterGrammarMistakeRow[]
}

function insert(database: DatabaseSync, table: string, row: object): void {
  const entries = Object.entries(row).filter(([, value]) => value !== undefined)
  database
    .prepare(
      `INSERT INTO ${table} (${entries.map(([column]) => `"${column}"`).join(', ')}) VALUES (${entries.map(() => '?').join(', ')})`,
    )
    .run(...(entries.map(([, value]) => value) as (null | number | string)[]))
}

/** Adds mistakes, learner errors and false friends to a tiny Wörter database. */
export function insertMistakeRows(
  databasePath: string,
  { falseFriends = [], learnerErrorExamples = [], learnerErrors = [], mistakeWords = [], mistakes = [] }: WorterMistakeTables,
): void {
  const database = new DatabaseSync(databasePath)
  // Rows that name a topic or word Wörter lacks, to test prepare's own checks.
  database.exec('PRAGMA foreign_keys = OFF')
  try {
    for (const row of mistakes) {
      insert(database, 'grammar_mistakes', {
        learner_relevant: 1,
        relevance: 'learner',
        source: 'languagetool',
        ...row,
      })
    }
    for (const row of mistakeWords) insert(database, 'grammar_mistake_words', row)
    for (const row of learnerErrors) insert(database, 'learner_errors', row)
    for (const row of learnerErrorExamples) insert(database, 'learner_error_examples', row)
    for (const row of falseFriends) insert(database, 'false_friends', row)
  } finally {
    database.close()
  }
}
