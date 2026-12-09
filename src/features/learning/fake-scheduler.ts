import type { ReviewRating, SchedulerProvider, SchedulerState } from './scheduler'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

/** Stability (days) after an answer that keeps the card in review: at least the floor, else a multiple. */
const growth: Record<Exclude<ReviewRating, 'again'>, { floor: number; factor: number }> = {
  easy: { factor: 4, floor: 4 },
  good: { factor: 2.5, floor: 2 },
  hard: { factor: 1.2, floor: 1 },
}

const difficultyStep: Record<ReviewRating, number> = { again: 1, easy: -0.5, good: 0, hard: 0.5 }

/**
 * A plain, predictable scheduler for the learning engine's tests: "again"
 * brings a card back in a minute (ten once it was in review, counting a
 * lapse); "hard", "good" and "easy" put it in review for its new stability in
 * days, from at least 1, 2 and 4 days and then ×1.2, ×2.5 and ×4. Good on
 * time: 2, 5, 12.5, 31.25 days. It passes the same contract as FSRS.
 */
export class FakeScheduler implements SchedulerProvider {
  readonly id = 'fake'

  initialState(now: Date): SchedulerState {
    return {
      difficulty: 5,
      due: new Date(now),
      elapsedDays: 0,
      lapses: 0,
      lastReview: null,
      learningStep: 0,
      reps: 0,
      scheduledDays: 0,
      stability: 0,
      state: 'new',
    }
  }

  next(state: SchedulerState, rating: ReviewRating, now: Date): SchedulerState {
    const common = {
      difficulty: Math.min(10, Math.max(1, state.difficulty + difficultyStep[rating])),
      elapsedDays: state.lastReview
        ? Math.max(0, Math.floor((now.getTime() - state.lastReview.getTime()) / DAY))
        : 0,
      lastReview: new Date(now),
      learningStep: 0,
      reps: state.reps + 1,
    }

    if (rating === 'again') {
      const lapsed = state.state === 'review'
      return {
        ...common,
        due: new Date(now.getTime() + (lapsed ? 10 : 1) * MINUTE),
        lapses: state.lapses + (lapsed ? 1 : 0),
        scheduledDays: 0,
        stability: lapsed ? Math.max(0.1, state.stability * 0.2) : 0.1,
        state: lapsed ? 'relearning' : 'learning',
      }
    }

    const { factor, floor } = growth[rating]
    const stability = Math.max(floor, state.stability * factor)
    return {
      ...common,
      due: new Date(now.getTime() + stability * DAY),
      lapses: state.lapses,
      scheduledDays: stability,
      stability,
      state: 'review',
    }
  }
}
