import { utcDayStart } from './collocation-cards'
import type { NewReviewCard, ReviewCard } from './review-types'

/** One kind's side of the daily slots: its next new cards, best first, and the cards it has so far. */
export interface Side {
  cards: readonly Pick<ReviewCard, 'createdAt'>[]
  next: readonly NewReviewCard[]
}

const madeSince = (cards: Side['cards'], from: number, to = Infinity) =>
  cards.filter((card) => card.createdAt.getTime() >= from && card.createdAt.getTime() < to).length

/**
 * Who goes first on a new day: collocation cards, unless they got more than
 * form cards on the last day either was made. So with an odd number of slots
 * the spare one changes hands, and with one slot a day the kinds take the
 * days in turn.
 */
function formCardsFirst(collocation: Side, form: Side, today: number): boolean {
  const earlier = [...collocation.cards, ...form.cards]
    .map((card) => card.createdAt.getTime())
    .filter((at) => at < today)
  if (earlier.length === 0) return false
  const lastDay = utcDayStart(new Date(earlier.reduce((latest, at) => Math.max(latest, at))))
  return madeSince(collocation.cards, lastDay, today) > madeSince(form.cards, lastDay, today)
}

/**
 * Shares the day's `slots` between new collocation cards (#88) and new form
 * cards (#93): the kind that got fewer today goes next, so they take turns
 * over the whole day and neither starves the other; a kind with nothing left
 * leaves its turns to the other.
 */
export function shareSlots(collocation: Side, form: Side, slots: number, now: Date): NewReviewCard[] {
  const today = utcDayStart(now)
  const formFirst = formCardsFirst(collocation, form, today)
  let collocationToday = madeSince(collocation.cards, today)
  let formToday = madeSince(form.cards, today)
  const [collocations, forms] = [[...collocation.next], [...form.next]]
  const chosen: NewReviewCard[] = []
  while (chosen.length < slots && collocations.length + forms.length > 0) {
    const formTurn = formToday < collocationToday || (formToday === collocationToday && formFirst)
    if (forms.length > 0 && (formTurn || collocations.length === 0)) {
      chosen.push(forms.shift()!)
      formToday += 1
    } else {
      chosen.push(collocations.shift()!)
      collocationToday += 1
    }
  }
  return chosen
}
