/** How the learner rates their recall of a review card. */
export const reviewRatings = ['again', 'hard', 'good', 'easy'] as const
export type ReviewRating = (typeof reviewRatings)[number]

/** Where a review card stands in its scheduler. */
export const schedulerCardStates = ['new', 'learning', 'review', 'relearning'] as const
export type SchedulerCardState = (typeof schedulerCardStates)[number]

/** A review card's scheduling state, as a `SchedulerProvider` computes it (FSRS's card state). */
export interface SchedulerState {
  difficulty: number
  due: Date
  /** Days between the previous review and the latest one. */
  elapsedDays: number
  lapses: number
  lastReview: Date | null
  /** The current (re)learning step. */
  learningStep: number
  reps: number
  /** Days from the latest review to the due date. */
  scheduledDays: number
  /** Days until recall drops to 90 %. */
  stability: number
  state: SchedulerCardState
}

/**
 * Schedules review cards (the planned `SchedulerProvider`): a new card's
 * first state, and its next state for a rating given at a time. Pure: the
 * same state, rating and time always give the same next state.
 */
export interface SchedulerProvider {
  readonly id: string
  initialState(now: Date): SchedulerState
  next(state: SchedulerState, rating: ReviewRating, now: Date): SchedulerState
}
