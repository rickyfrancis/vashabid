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
 * Who goes first on a new day: the first kind, unless it got more than the
 * second on the last day either was made. So with an odd number of slots the
 * spare one changes hands, and with one slot a day the kinds take the days in
 * turn.
 */
function secondStarts(first: Side, second: Side, today: number): boolean {
  const earlier = [...first.cards, ...second.cards]
    .map((card) => card.createdAt.getTime())
    .filter((at) => at < today)
  if (earlier.length === 0) return false
  const lastDay = utcDayStart(new Date(earlier.reduce((latest, at) => Math.max(latest, at))))
  return madeSince(first.cards, lastDay, today) > madeSince(second.cards, lastDay, today)
}

/**
 * Shares the day's `slots` between two kinds of new cards: collocation cards
 * (#88) and form cards (#93), and within those the verbs' cards and pattern
 * cards (#94). The kind that got fewer today goes next, so they take turns
 * over the whole day and neither starves the other; a kind with nothing left
 * leaves its turns to the other.
 */
export function shareSlots(first: Side, second: Side, slots: number, now: Date): NewReviewCard[] {
  const today = utcDayStart(now)
  const secondFirst = secondStarts(first, second, today)
  let firstToday = madeSince(first.cards, today)
  let secondToday = madeSince(second.cards, today)
  const [firsts, seconds] = [[...first.next], [...second.next]]
  const chosen: NewReviewCard[] = []
  while (chosen.length < slots && firsts.length + seconds.length > 0) {
    const secondsTurn = secondToday < firstToday || (secondToday === firstToday && secondFirst)
    if (seconds.length > 0 && (secondsTurn || firsts.length === 0)) {
      chosen.push(seconds.shift()!)
      secondToday += 1
    } else {
      chosen.push(firsts.shift()!)
      firstToday += 1
    }
  }
  return chosen
}
