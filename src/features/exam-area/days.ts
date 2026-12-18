/** A calendar day as `YYYY-MM-DD`. */
export type Day = string

/**
 * The site's time zone for everything about the exam (#136): the exam takes place in Germany, and a day's plan ends at
 * midnight there. The review and the progress keep their UTC days.
 */
export const SITE_TIME_ZONE = 'Europe/Berlin'

const dayFormat = new Intl.DateTimeFormat('en-CA', { day: '2-digit', month: '2-digit', timeZone: SITE_TIME_ZONE, year: 'numeric' })

/** The day it is now in the site's time zone. */
export function siteDay(now: Date): Day {
  const part = Object.fromEntries(dayFormat.formatToParts(now).map(({ type, value }) => [type, value]))
  return `${part.year}-${part.month}-${part.day}`
}

const midnight = (day: Day) => Date.parse(`${day}T00:00:00.000Z`)

/** How a day is stored: its midnight in UTC, as the progress snapshots do. */
export const storedDay = (day: Day): string => new Date(midnight(day)).toISOString()
export const dayOfStored = (stored: string): Day => stored.slice(0, 10)

const HOUR = 3_600_000

/** The last moment of a day in the site's time zone, which is one hour behind UTC's in winter and two in summer. */
export function endOfSiteDay(day: Day): Date {
  const inWinter = new Date(midnight(day) + 23 * HOUR - 1)
  return siteDay(inWinter) === day ? inWinter : new Date(inWinter.getTime() - HOUR)
}

/** Calendar days, counted without hours, so a day with 23 or 25 of them is one day. */
export const dayNumber = (day: Day): number => midnight(day) / 86_400_000

/** How many days there are until the exam: 0 on the day itself, less than 0 after it. */
export const daysLeft = (exam: Day, now: Date): number => dayNumber(exam) - dayNumber(siteDay(now))

/** The first moment of a day in the site's time zone. */
export const startOfSiteDay = (day: Day): Date => new Date(endOfSiteDay(new Date(midnight(day) - 86_400_000).toISOString().slice(0, 10)).getTime() + 1)
