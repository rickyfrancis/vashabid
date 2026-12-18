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
}

/**
 * The next new phrase cards: the phrases of the purposes that are on and without a card yet, one of each purpose in
 * turn (in the order of the purposes), each purpose's in the order of the bundle; at most `slots`.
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
    .map((purpose) => phrases.filter((phrase) => phrase.purpose === purpose && !has.has(String(phrase.id))))
  const chosen: ListedExamPhrase[] = []
  for (let round = 0; chosen.length < slots && waiting.some((list) => list.length > round); round += 1) {
    for (const list of waiting) if (list[round] && chosen.length < slots) chosen.push(list[round])
  }
  return chosen.map((phrase) => ({ cardType: 'phrase' as const, createdAt: now, scheduling: scheduler.initialState(now), wordId: phrase.id }))
}
