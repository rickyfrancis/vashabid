/** A UTC day as `YYYY-MM-DD`. */
export type Day = string

/** How many review cards a learner answered on one day. */
export interface ReviewDay {
  day: Day
  reviews: number
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The day a time falls on: a UTC day, the boundary the learning engine's
 * daily new-word limit uses (`todaysNewWords`), so "today" means the same
 * everywhere.
 */
export function utcDay(at: Date): Day {
  return at.toISOString().slice(0, 10)
}

/** The day `count` days before (or after, when negative) the given one. */
export function daysBefore(day: Day, count: number): Day {
  return utcDay(new Date(Date.parse(`${day}T00:00:00.000Z`) - count * DAY_MS))
}

/** The `count` days up to and including today, oldest first. */
export function lastDays(now: Date, count: number): Day[] {
  const today = utcDay(now)
  return Array.from({ length: count }, (_, index) => daysBefore(today, count - 1 - index))
}

/** Reviews on each of the last `count` days (30 by default), oldest first; a day without reviews has 0. */
export function reviewsPerDay(days: readonly ReviewDay[], now: Date, count = 30): ReviewDay[] {
  const reviews = new Map(days.map(({ day, reviews }) => [day, reviews]))
  return lastDays(now, count).map((day) => ({ day, reviews: reviews.get(day) ?? 0 }))
}

/**
 * The streak: consecutive days with at least one review, ending today, or
 * yesterday while today has none yet (today is not over). 0 otherwise.
 */
export function streakOf(days: readonly ReviewDay[], now: Date): number {
  const reviewed = new Set(days.filter((day) => day.reviews > 0).map((day) => day.day))
  let day = utcDay(now)
  if (!reviewed.has(day)) day = daysBefore(day, 1)
  let streak = 0
  while (reviewed.has(day)) {
    streak += 1
    day = daysBefore(day, 1)
  }
  return streak
}
