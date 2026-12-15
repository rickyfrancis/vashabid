import { DatabaseSync } from 'node:sqlite'

/**
 * Wörter's `grammar_exercises` table, copied from the Wörter snapshot's
 * schema (`sqlite3 worter.db '.schema grammar_exercises'`), so prepare is
 * tested against the real column shapes. `createWorterDatabase` creates it
 * empty.
 */
export const GRAMMAR_EXERCISES_TABLE = `CREATE TABLE grammar_exercises (
  id INTEGER PRIMARY KEY, topic_id TEXT REFERENCES grammar_topics(id), source TEXT NOT NULL, set_id TEXT, sort INTEGER,
  type TEXT NOT NULL, cefr TEXT, instructions TEXT, prompt TEXT NOT NULL, answers TEXT NOT NULL, options TEXT,
  license TEXT, author TEXT, url TEXT, grading TEXT NOT NULL, hint TEXT, source_id INTEGER
)`

export interface WorterGrammarExerciseRow {
  /** A JSON list: each blank's answer, alternatives separated by `|`. */
  answers: string
  author?: null | string
  cefr?: null | string
  grading?: string
  hint?: null | string
  id: number
  instructions?: null | string
  license?: null | string
  /** A JSON list, or null. */
  options?: null | string
  prompt: string
  set_id: string
  sort: number
  source?: string
  source_id?: null | number
  topic_id: string
  type: string
  url?: null | string
}

/**
 * Adds grammar exercises to a tiny Wörter database. Foreign keys are off, so
 * a test can add an exercise whose topic Wörter doesn't have.
 */
export function insertGrammarExercises(
  databasePath: string,
  exercises: readonly WorterGrammarExerciseRow[],
): void {
  const database = new DatabaseSync(databasePath, { enableForeignKeyConstraints: false })
  const insert = database.prepare(
    `INSERT INTO grammar_exercises (id, topic_id, source, set_id, sort, type, cefr, instructions, prompt, answers, options, license, author, url, grading, hint, source_id)
     VALUES (:id, :topic_id, :source, :set_id, :sort, :type, :cefr, :instructions, :prompt, :answers, :options, :license, :author, :url, :grading, :hint, :source_id)`,
  )
  for (const exercise of exercises) {
    insert.run({
      answers: exercise.answers,
      author: exercise.author === undefined ? 'Grimm Grammar team' : exercise.author,
      cefr: exercise.cefr ?? null,
      grading: exercise.grading ?? 'exact',
      hint: exercise.hint ?? null,
      id: exercise.id,
      instructions: exercise.instructions ?? null,
      license: exercise.license === undefined ? 'CC BY-NC-SA 4.0' : exercise.license,
      options: exercise.options ?? null,
      prompt: exercise.prompt,
      set_id: exercise.set_id,
      sort: exercise.sort,
      source: exercise.source ?? 'grimm',
      source_id: exercise.source_id === undefined ? 4711 : exercise.source_id,
      topic_id: exercise.topic_id,
      type: exercise.type,
      url: exercise.url === undefined ? 'https://coerll.utexas.edu/gg/' : exercise.url,
    })
  }
  database.close()
}
