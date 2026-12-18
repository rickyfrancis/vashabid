import { examPhrasePurposes, type ExamPhrasePurpose } from '@/features/exam/phrases'
import type { NewReviewCard, ReviewCard } from './review-types'
import type { SchedulerProvider } from './scheduler'

/** An exam phrase as review needs it (#147): which it is, and its purpose. */
export interface ListedExamPhrase {
  id: number
  purpose: ExamPhrasePurpose
}

/** The exam phrases learners are given: published and not retired, in the order of the bundle. */
export interface ExamPhrasesPort {
  findPhrases(): Promise<ListedExamPhrase[]>
  /** One of them, for an answer; null when it is not given (any more). */
  findPhrase(id: number): Promise<ListedExamPhrase | null>
}

/**
 * The next new phrase cards: the phrases of the purposes that are on and without a card yet, each from the purpose with
 * the fewest phrase cards so far (then in the order of the purposes), so the purposes take turns across days; each
 * purpose's in the order of the bundle; at most `slots`.
 */
export function newPhraseCards(
  phrases: readonly ListedExamPhrase[],
  existing: readonly Pick<ReviewCard, 'wordId'>[],
  purposesOff: readonly ExamPhrasePurpose[],
  slots: number,
  scheduler: SchedulerProvider,
  now: Date,
): NewReviewCard[] {
  const has = new Set(existing.map((card) => String(card.wordId)))
  const waiting = examPhrasePurposes
    .filter((purpose) => !purposesOff.includes(purpose))
    .map((purpose) => ({
      cards: phrases.filter((phrase) => phrase.purpose === purpose && has.has(String(phrase.id))).length,
      next: phrases.filter((phrase) => phrase.purpose === purpose && !has.has(String(phrase.id))),
    }))
  const chosen: ListedExamPhrase[] = []
  while (chosen.length < slots) {
    // The first of the fewest: a stable choice in the order of the purposes.
    const turn = waiting.reduce<(typeof waiting)[number] | null>(
      (best, purpose) => (purpose.next.length > 0 && (!best || purpose.cards < best.cards) ? purpose : best),
      null,
    )
    if (!turn) break
    chosen.push(turn.next.shift()!)
    turn.cards += 1
  }
  return chosen.map((phrase) => ({ cardType: 'phrase' as const, createdAt: now, scheduling: scheduler.initialState(now), wordId: phrase.id }))
}
