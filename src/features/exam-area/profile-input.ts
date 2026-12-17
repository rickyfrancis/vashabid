import type { Day } from './days'
import { latinDigits } from './latin-digits'
import { MAX_MINUTES_PER_DAY, MIN_MINUTES_PER_DAY } from './minutes'

/** What a learner sets for their exam; null for what they leave empty. */
export interface ExamProfileInput {
  examDate: Day | null
  focus: boolean
  minutesPerDay: null | number
}

export type ExamProfileErrors = Partial<Record<'examDate' | 'minutesPerDay', true>>

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** A day of the calendar (not 30 February), in this century. */
export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

export function parseExamProfile(form: FormData): { errors: ExamProfileErrors } | { profile: ExamProfileInput } {
  const examDate = text(form, 'examDate')
  const minutes = latinDigits(text(form, 'minutesPerDay'))
  const minutesPerDay = /^\d{1,4}$/.test(minutes) ? Number(minutes) : null

  const errors: ExamProfileErrors = {}
  if (examDate !== '' && !isDay(examDate)) errors.examDate = true
  if (minutes !== '' && (minutesPerDay === null || minutesPerDay < MIN_MINUTES_PER_DAY || minutesPerDay > MAX_MINUTES_PER_DAY)) errors.minutesPerDay = true
  if (Object.keys(errors).length > 0) return { errors }

  return { profile: { examDate: examDate || null, focus: form.get('focus') !== null, minutesPerDay } }
}
