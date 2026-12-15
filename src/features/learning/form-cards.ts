import { gradeBlanks } from '@/features/grammar/exercises/grading'
import type { NewReviewCard, ReviewCard } from './review-types'
import type { SchedulerProvider } from './scheduler'
import type { WordId } from './types'

/**
 * What a present-forms card asks (#93): the du and the er/sie/es form of a
 * verb Wörter gives a present change (fahren → du fährst, er fährt). Each is
 * every form that is right, the usual one first (wächst / wachst).
 */
export interface PresentForms {
  /** In the card's order: du, er/sie/es. */
  accepted: [du: string[], erSieEs: string[]]
  wordId: WordId
}

/** The present forms Wörter gives a present change. */
export interface PresentFormsPort {
  /** Those of these words that are verbs with a present change and both its forms; the others are left out. */
  findPresentForms(wordIds: readonly WordId[]): Promise<PresentForms[]>
}

/**
 * Every form a conjugation cell lists, the usual one first: the alternatives
 * Wörter separates by " / " (wächst / wachst; bespricht / bespricht sich),
 * and one written inside a form (kommst/kömmst hierher) spelt out.
 */
export function formAlternatives(cell: null | string | undefined): string[] {
  const forms = (cell ?? '').split(' / ').flatMap((form) =>
    form
      .trim()
      .split(/\s+/)
      .map((word) => word.split('/').filter(Boolean))
      .reduce<string[]>(
        (spelt, words) => spelt.flatMap((start) => words.map((word) => (start ? `${start} ${word}` : word))),
        [''],
      ),
  )
  return [...new Set(forms.filter(Boolean))]
}

/** The next new present-forms cards: the verbs with a present change among `wordIds`, in that order, without a card yet; at most `slots`. */
export function newPresentFormsCards(
  wordIds: readonly WordId[],
  verbs: readonly PresentForms[],
  existing: readonly Pick<ReviewCard, 'wordId'>[],
  slots: number,
  scheduler: SchedulerProvider,
  now: Date,
): NewReviewCard[] {
  const asked = new Set(verbs.map((verb) => String(verb.wordId)))
  const has = new Set(existing.map((card) => String(card.wordId)))
  return wordIds
    .filter((wordId) => asked.has(String(wordId)) && !has.has(String(wordId)))
    .slice(0, Math.max(0, slots))
    .map((wordId) => ({
      cardType: 'present-forms' as const,
      createdAt: now,
      scheduling: scheduler.initialState(now),
      wordId,
    }))
}

/** What the learner typed in a form card's fields, in the card's order. */
export type TypedForms = readonly string[]

/** One field of a form card as graded: the forms that are right, the usual one first, and whether the typed one is. */
export interface CheckedForm {
  accepted: string[]
  right: boolean
}

/**
 * Grades the typed forms with the grammar exercises' exact grading (trimmed,
 * then exactly as written; an empty field is wrong). Null when their number
 * doesn't fit the card.
 */
export function gradeForms(typed: TypedForms, accepted: readonly string[][]): CheckedForm[] | null {
  if (typed.length !== accepted.length) return null
  const right = gradeBlanks(typed, accepted.map((forms) => ({ accepted: forms })))
  return accepted.map((forms, index) => ({ accepted: forms, right: right[index] }))
}
