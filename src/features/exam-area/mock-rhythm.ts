import { dayNumber, type Day } from './days'

/**
 * When a mock exam is suggested (#161), pure: in the last six weeks before the exam one a week, from twelve to six weeks
 * one every two weeks, earlier none, and none in the last two days. A mock begun, or a suggestion skipped, waits the same
 * time; so there are never two on one day. It is a suggestion: nothing in the plan depends on it.
 */
export function isMockSuggested({ examDate, lastMock, skipped, today }: { examDate: Day | null; lastMock: Day | null; skipped: Day | null; today: Day }): boolean {
  if (examDate === null) return false
  const left = dayNumber(examDate) - dayNumber(today)
  if (left <= 2 || left > 84) return false
  const every = left <= 42 ? 7 : 14
  return [lastMock, skipped].every((day) => day === null || dayNumber(today) - dayNumber(day) >= every)
}
