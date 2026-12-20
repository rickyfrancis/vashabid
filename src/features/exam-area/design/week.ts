import { dayNumber, type Day } from '../days'
import type { TodayView } from '../today-service'

/** The minutes of the entries ticked off: what the plan counts as practised today. */
export const minutesDone = ({ entries }: Pick<TodayView, 'entries'>) => entries.filter(({ ticked }) => ticked).reduce((sum, { minutes }) => sum + minutes, 0)

/** The minutes of all entries of the plan: what the old page calls the time of the plan. */
export const minutesPlanned = ({ entries }: Pick<TodayView, 'entries'>) => entries.reduce((sum, { minutes }) => sum + minutes, 0)

export interface WeekDay {
  day: Day
  minutes: number
}

const DAYS = 7

/** The minutes practised on each of the last seven days up to `today`, the oldest first; a day with none has 0. */
export function weekMinutes(practised: Record<Day, number>, today: Day): WeekDay[] {
  return Array.from({ length: DAYS }, (_, index) => {
    const day = new Date((dayNumber(today) - (DAYS - 1 - index)) * 86_400_000).toISOString().slice(0, 10)
    return { day, minutes: practised[day] ?? 0 }
  })
}
