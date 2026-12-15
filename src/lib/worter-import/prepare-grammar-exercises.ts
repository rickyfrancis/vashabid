import type { DatabaseSync } from 'node:sqlite'

import {
  exerciseProblems,
  type ExerciseAnswer,
  type ExerciseGrading,
  type ExerciseType,
} from '@/features/grammar/exercises/model'
import { cefrLevels, type CefrLevel } from '@/lib/content/cefr'
import { grammarExerciseImportKey, type PreparedGrammarExercise } from './grammar-exercises'
import { readExerciseCredit } from './source-credits'
import { sourceTextReader } from './source-texts'

interface GrammarExerciseRow {
  answers: string
  author: null | string
  cefr: null | string
  grading: string
  hint: null | string
  id: number
  instructions: null | string
  license: null | string
  options: null | string
  prompt: string
  set_id: string
  sort: number
  source: string
  source_id: null | number
  topic_id: string
  type: string
  url: null | string
}

const worterTypes: Record<string, ExerciseType> = {
  drag_text: 'drag-text',
  fill_in: 'fill-in',
  mark_words: 'mark-words',
  multiple_choice: 'multiple-choice',
}

const worterGradings: Record<string, ExerciseGrading> = {
  exact: 'exact',
  model_answer: 'model-answer',
}

function text(value: null | string): null | string {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function describe(row: GrammarExerciseRow): string {
  return `grammar exercise ${grammarExerciseImportKey(row.set_id, row.sort)}`
}

function stringList(value: null | string, what: string, row: GrammarExerciseRow): string[] {
  if (value === null || value.trim() === '') return []
  const parsed: unknown = JSON.parse(value)
  if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== 'string')) {
    throw new Error(`The ${what} of ${describe(row)} are not a list of strings`)
  }
  return parsed as string[]
}

function accepted(value: string): string[] {
  return value.split('|').map((entry) => entry.trim()).filter(Boolean)
}

/**
 * Wörter lists one answer per blank, alternatives separated by `|`. A
 * multiple choice has one choice to make: every answer Wörter lists is a right
 * option, the first the answer and the others its alternatives.
 */
function toAnswers(row: GrammarExerciseRow, exerciseType: ExerciseType): ExerciseAnswer[] {
  const answers = stringList(row.answers, 'answers', row).map(accepted)
  if (exerciseType === 'multiple-choice') {
    const [answer = '', ...alternatives] = answers.flat()
    return [{ alternatives, answer }]
  }
  return answers.map(([answer = '', ...alternatives]) => ({ alternatives, answer }))
}

function known<T>(names: Record<string, T>, value: string, what: string, row: GrammarExerciseRow): T {
  const name = names[value]
  if (name === undefined) throw new Error(`Unknown Wörter exercise ${what} "${value}" for ${describe(row)}`)
  return name
}

function toCefrLevel(row: GrammarExerciseRow): CefrLevel | null {
  if (row.cefr === null || row.cefr.trim() === '') return null
  if (!(cefrLevels as readonly string[]).includes(row.cefr)) {
    throw new Error(`Unknown CEFR level "${row.cefr}" for ${describe(row)}`)
  }
  return row.cefr as CefrLevel
}

/**
 * Wörter's grammar exercises, by topic: each topic's sets in Wörter's order
 * (the order of their first row), each set's exercises by position, each with
 * the credit of its outside source (#97). An unknown type or grading, or an exercise that cannot be played
 * (blanks and answers that don't pair up), stops prepare.
 */
export function readGrammarExercises(database: DatabaseSync): PreparedGrammarExercise[] {
  const rows = database
    .prepare(
      `SELECT e.id, e.topic_id, e.set_id, e.sort, e.type, e.cefr, e.instructions, e.prompt, e.answers, e.options, e.grading, e.hint,
              e.source, e.source_id, e.author, e.license, e.url
       FROM grammar_exercises e
       JOIN (SELECT set_id, MIN(id) AS first_id FROM grammar_exercises GROUP BY set_id) s ON s.set_id = e.set_id
       ORDER BY e.topic_id, s.first_id, e.sort`,
    )
    .all() as unknown as GrammarExerciseRow[]

  const readText = sourceTextReader(database)
  const orders = new Map<string, number>()
  return rows.map((row) => {
    const exerciseType = known(worterTypes, row.type, 'type', row)
    const exercise: PreparedGrammarExercise = {
      answers: toAnswers(row, exerciseType),
      cefrLevel: toCefrLevel(row),
      exerciseType,
      grading: known(worterGradings, row.grading, 'grading', row),
      hint: text(row.hint),
      importKey: grammarExerciseImportKey(row.set_id, row.sort),
      instructions: text(row.instructions),
      options: stringList(row.options, 'options', row)
        .map((option) => option.trim())
        .filter(Boolean),
      order: (orders.get(row.topic_id) ?? 0) + 1,
      prompt: row.prompt.trim(),
      set: row.set_id,
      ...readExerciseCredit(row, readText),
      topic: row.topic_id,
    }
    orders.set(row.topic_id, exercise.order)
    const problems = exerciseProblems(exercise)
    if (problems.length > 0) {
      throw new Error(`Wörter's ${describe(row)} cannot be played: ${problems.join(' ')}`)
    }
    return exercise
  })
}

/**
 * The exercises of the topics in the bundle (all of them, or the seed
 * fixture's). An exercise for a topic Wörter has no topic for stops prepare.
 */
export function exercisesOfTopics(
  exercises: readonly PreparedGrammarExercise[],
  allTopics: readonly { importKey: string }[],
  bundleTopics: readonly { importKey: string }[],
): PreparedGrammarExercise[] {
  const known = new Set(allTopics.map((topic) => topic.importKey))
  for (const exercise of exercises) {
    if (!known.has(exercise.topic)) {
      throw new Error(`Grammar exercise ${exercise.importKey} practises ${exercise.topic}, which Wörter has no topic for`)
    }
  }
  const kept = new Set(bundleTopics.map((topic) => topic.importKey))
  return exercises.filter((exercise) => kept.has(exercise.topic))
}
