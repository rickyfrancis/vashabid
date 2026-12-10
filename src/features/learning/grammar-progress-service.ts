import { gradeExercise, parseGivenAnswer, type GradableExercise } from '@/features/grammar/exercises/grading'
import type { GrammarPathEngine } from './grammar-path'
import type { ExerciseAttempt } from './grammar-path-types'

/** The signed-in learner, as the session gives them. */
export interface GrammarActor {
  id: number | string
}

/**
 * What the topic page sends, as the browser sent it (checked here): the
 * exercise, the answer given and the attempt id the player gave that answer.
 * Anything else (a time, a verdict) is ignored.
 */
export interface ReportedResult {
  attemptId?: unknown
  exerciseId: number
  given: unknown
}

/** An attempt id as the player makes them: a UUID. */
const ATTEMPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * `invalid`: refused for good (an answer of the wrong shape or too long, an
 * exercise no longer published); saving it again would not help. `error`:
 * it did not save this time.
 */
export type RecordResultOutcome = 'error' | 'invalid' | 'kept' | 'visitor'
export type SetDoneOutcome = 'done' | 'error' | 'not-done' | 'visitor'

/**
 * Keeps a learner's exercise results and done marks (the grammar path). The
 * learner comes from the session. The answer given is graded here, against
 * the stored exercise, with the player's own grading (`gradeExercise`): the
 * browser's verdict is never kept. Visitors' results are not kept.
 */
export class GrammarProgressService {
  constructor(
    private readonly engineFor: (actor: GrammarActor) => GrammarPathEngine,
    /** A published, active, playable exercise, or null. */
    private readonly findExercise: (id: number) => Promise<GradableExercise | null>,
    /** A published, active topic's id by its page's slug, or null. */
    private readonly findTopicId: (slug: string) => Promise<number | null>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async recordResult(result: ReportedResult, actor: GrammarActor | null): Promise<RecordResultOutcome> {
    if (!actor) return 'visitor'
    if (!Number.isInteger(result.exerciseId)) return 'invalid'
    if (typeof result.attemptId !== 'string' || !ATTEMPT_ID.test(result.attemptId)) return 'invalid'
    const attemptId = result.attemptId

    const given = parseGivenAnswer(result.given)
    if (!given) return 'invalid'
    const exercise = await this.findExercise(result.exerciseId)
    if (!exercise) return 'invalid'

    const graded = gradeExercise(exercise, given)
    if (!graded) return 'invalid'
    const attempt: ExerciseAttempt =
      graded.grading === 'model-answer'
        ? { attemptId, exerciseId: exercise.id, grading: 'model-answer' }
        : { attemptId, correct: graded.correct, exerciseId: exercise.id, grading: 'exact', items: graded.items }

    // Attempts are ordered by when the server first received them, never by the browser's clock.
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
