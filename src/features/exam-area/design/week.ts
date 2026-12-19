import { dayNumber, type Day } from '../days'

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
