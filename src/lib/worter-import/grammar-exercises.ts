import type { ExerciseAnswer, ExerciseGrading, ExerciseType } from '@/features/grammar/exercises/model'
import type { CefrLevel } from '@/lib/content/cefr'
import type { ImportedCollection, ImportReferences } from './imported-collection'
import { exerciseCreditData, exerciseCreditValues, type PreparedExerciseCredit } from './source-credits'

/** A grammar exercise as the Wörter import writes it, with its credit (#97; absent in bundles prepared before). */
export interface PreparedGrammarExercise extends Partial<PreparedExerciseCredit> {
  /** Each blank's answer with its alternatives (see `ExerciseAnswer`). */
  answers: ExerciseAnswer[]
  cefrLevel: CefrLevel | null
  exerciseType: ExerciseType
  grading: ExerciseGrading
  hint: null | string
  /** Wörter's set id and the exercise's position in it (`cas_03_01_fib:0`). */
  importKey: string
  instructions: null | string
  /** A word bank (fill-in), the choices (multiple choice), the words to drag (drag text). */
  options: string[]
  /** Place among its topic's exercises: sets in Wörter's order, then position in the set. */
  order: number
  prompt: string
  /** Wörter's set id: the exercises practised together. */
  set: string
  /** Import key (Wörter's topic id) of the grammar topic it practises. */
  topic: string
}

export function grammarExerciseImportKey(set: string, position: number): string {
  return `${set}:${position}`
}

type Data = Record<string, unknown>

/** Array rows as plain values: Postgres gives every row an id the fingerprint must not see. */
function rows<T>(value: unknown, read: (row: Data) => T): T[] {
  return ((value as Data[] | null | undefined) ?? []).map(read)
}

function answersOf(source: Data) {
  return rows(source.answers, (row) => ({
    alternatives: rows(row.alternatives, (alternative) => String(alternative.alternative ?? '')),
    answer: String(row.answer ?? ''),
  }))
}

function relationshipID(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : (value ?? null)
}

/**
 * Grammar exercises take part in re-imports by set id and position. The
 * topic is a relationship, written (and fingerprinted) as the stored id of
 * the topic the grammar topics' load gave it.
 */
export const importedGrammarExercises: ImportedCollection<PreparedGrammarExercise> = (() => {
  const importedFields = (exercise: PreparedGrammarExercise, references: ImportReferences) => {
    const topic = references['grammar-topics']?.get(exercise.topic)
    if (topic === undefined) {
      throw new Error(`Grammar exercise ${exercise.importKey} practises ${exercise.topic}, which is not loaded`)
    }
    return {
      answers: exercise.answers.map(({ alternatives, answer }) => ({
        alternatives: alternatives.map((alternative) => ({ alternative })),
        answer,
      })),
      cefrLevel: exercise.cefrLevel,
      exerciseType: exercise.exerciseType,
      grading: exercise.grading,
      hint: exercise.hint,
      instructions: exercise.instructions,
      options: exercise.options.map((option) => ({ option })),
      order: exercise.order,
      prompt: exercise.prompt,
      set: exercise.set,
      ...exerciseCreditData(exercise),
      topic,
    }
  }

  return {
    collection: 'grammar-exercises',
    // Published as reviewed (ADR 0005).
    createData: (exercise, references) => ({
      ...importedFields(exercise, references),
      _status: 'published',
      importKey: exercise.importKey,
      lifecycleStatus: 'active',
    }),
    importedValues: (source) => ({
      answers: answersOf(source),
      cefrLevel: source.cefrLevel ?? null,
      exerciseType: source.exerciseType ?? null,
      grading: source.grading ?? null,
      hint: source.hint ?? null,
      instructions: source.instructions ?? null,
      options: rows(source.options, (row) => String(row.option ?? '')),
      order: source.order ?? null,
      prompt: source.prompt ?? null,
      set: source.set ?? null,
      ...exerciseCreditValues(source),
      topic: relationshipID(source.topic),
    }),
    title: (doc) => `${String(doc.set ?? '')} ${String(doc.order ?? '')}: ${String(doc.prompt ?? '')}`.slice(0, 120),
    updateData: importedFields,
  }
})()
