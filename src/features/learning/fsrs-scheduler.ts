import { DefaultScheduler, type Grade, Rating, State } from 'ts-fsrs'

import { oncePerProcess } from '@/lib/rate-limit/once-per-process'
import type {
  ReviewRating,
  SchedulerCardState,
  SchedulerProvider,
} from './scheduler'

const DAY = 24 * 60 * 60 * 1000

const grades: Record<ReviewRating, Grade> = {
  again: Rating.Again,
  easy: Rating.Easy,
  good: Rating.Good,
  hard: Rating.Hard,
}

const toState: Record<State, SchedulerCardState> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
}

const fromState: Record<SchedulerCardState, State> = {
  learning: State.Learning,
  new: State.New,
  relearning: State.Relearning,
  review: State.Review,
}

/** ts-fsrs's schedule status: relearning counts as learning. */
const scheduleStatusOf = (state: SchedulerCardState) =>
  state === 'new' ? 'new' : state === 'review' ? 'review' : 'learning'

/**
 * ts-fsrs keys a card by an id, used only to seed its fuzz (off here); our
 * cards are keyed by the review card itself, so every card gets the same one.
 */
const CARD_ID = 'review-card'

/** Whole 24-hour days between two times, as FSRS counts elapsed days. */
const wholeDaysBetween = (from: Date, to: Date) =>
  Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY))

/**
 * The FSRS scheduler provider, on ts-fsrs 6 with the FSRS-6 model and its
 * default parameters: 90 % desired retention, learning steps of 1 and 10
 * minutes, relearning of 10 minutes, no fuzz (so the same answer always gives
 * the same state).
 */
export async function createFsrsScheduler(): Promise<SchedulerProvider> {
  const scheduler = await DefaultScheduler({ enableFuzz: false, version: 'FSRS-6' })

  return {
    id: 'fsrs-6',

    initialState(now) {
      const card = scheduler.newCard({ cardId: CARD_ID, now })
      return {
        difficulty: card.difficulty,
        due: new Date(card.dueAt),
        elapsedDays: 0,
        lapses: card.lapses,
        lastReview: null,
        learningStep: card.learningStep,
        reps: card.reps,
        scheduledDays: card.scheduledDays,
        stability: card.stability,
        state: toState[card.state as State],
      }
    },

    next(state, rating, now) {
      const { card } = scheduler.review({
        card: {
          cardId: CARD_ID,
          difficulty: state.difficulty,
          dueAt: new Date(state.due),
          lapses: state.lapses,
          lastReviewAt: state.lastReview ? new Date(state.lastReview) : null,
          learningStep: state.learningStep,
          reps: state.reps,
          scheduleStatus: scheduleStatusOf(state.state),
          scheduledDays: state.scheduledDays,
          stability: state.stability,
          state: fromState[state.state],
        },
        grade: grades[rating],
        now: new Date(now),
      })
      return {
        difficulty: card.difficulty,
        due: new Date(card.dueAt),
        elapsedDays: state.lastReview ? wholeDaysBetween(new Date(state.lastReview), now) : 0,
        lapses: card.lapses,
        lastReview: new Date(now),
        learningStep: card.learningStep,
        reps: card.reps,
        scheduledDays: card.scheduledDays,
        stability: card.stability,
        state: toState[card.state as State],
      }
    },
  }
}

/** The FSRS provider, made once per server process. */
export const fsrs = (): Promise<SchedulerProvider> => oncePerProcess('fsrs-scheduler', createFsrsScheduler)
