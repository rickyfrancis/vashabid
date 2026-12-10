import type { ExerciseGrading } from '@/features/grammar/exercises/model'
import type { GrammarPathEngine } from './grammar-path'
import type { ExerciseAttempt } from './grammar-path-types'

/** The signed-in learner, as the session gives them. */
export interface GrammarActor {
  id: number | string
}

/** What the exercise player reports: the exercise and, for exact grading, each item right or not. */
export interface ReportedResult {
  exerciseId: number
  items: readonly boolean[]
}

export type RecordResultOutcome = 'error' | 'kept' | 'visitor'
export type SetDoneOutcome = 'done' | 'error' | 'not-done' | 'visitor'

/** At most this many items in one result: a mark-words text or a long fill-in has dozens, not hundreds. */
const MAX_ITEMS = 500

/**
 * Keeps a learner's exercise results and done marks (the grammar path). The
 * learner comes from the session; the grading from the stored exercise, never
 * from the browser. Visitors' results are not kept.
 */
export class GrammarProgressService {
  constructor(
    private readonly engineFor: (actor: GrammarActor) => GrammarPathEngine,
    /** A published, active exercise's grading, or null. */
    private readonly findExercise: (id: number) => Promise<{ grading: ExerciseGrading } | null>,
    /** A published, active topic's id by its page's slug, or null. */
    private readonly findTopicId: (slug: string) => Promise<number | null>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async recordResult(result: ReportedResult, actor: GrammarActor | null): Promise<RecordResultOutcome> {
    if (!actor) return 'visitor'
    if (!Number.isInteger(result.exerciseId)) return 'error'

    const exercise = await this.findExercise(result.exerciseId)
    if (!exercise) return 'error'

    let attempt: ExerciseAttempt
    if (exercise.grading === 'model-answer') {
      attempt = { exerciseId: result.exerciseId, grading: 'model-answer' }
    } else {
      const items = result.items
      if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) return 'error'
      if (!items.every((item) => typeof item === 'boolean')) return 'error'
      attempt = { correct: items.every(Boolean), exerciseId: result.exerciseId, grading: 'exact', items: [...items] }
    }

    await this.engineFor(actor).recordAttempt(actor.id, attempt, this.now())
    return 'kept'
  }

  async setDone(input: { done: boolean; slug: string }, actor: GrammarActor | null): Promise<SetDoneOutcome> {
    if (!actor) return 'visitor'

    const topicId = await this.findTopicId(input.slug)
    if (topicId === null) return 'error'

    await this.engineFor(actor).setDoneMark(actor.id, topicId, input.done)
    return input.done ? 'done' : 'not-done'
  }
}
