import { describe, expect, test } from 'vitest'

import { readiness } from '../readiness/readiness'
import { weekOf, weeklyEmail, type WeekFacts } from './summary'

const letter = (day: string, points: number) => ({ area: 'schreiben' as const, day, first: true, kind: 'letter' as const, max: 20, points })
const facts: WeekFacts = {
  areas: readiness([letter('2026-06-01', 10), letter('2026-06-02', 12), letter('2026-06-12', 14), letter('2026-06-13', 16)], { areas: ['hoeren', 'schreiben'], today: '2026-06-15' }),
  done: { letters: 2, lidTests: 0, mocks: 1, practice: 5, reviews: 140, spoken: 3 },
  minutes: 245,
  nextMock: '2026-06-18',
}
const links = { exam: 'https://www.example.com/en/exams/dtz-b1', unsubscribe: 'https://www.example.com/en/weekly-email?account=7&token=abc' }

describe('the weekly email (#161)', () => {
  test('says the minutes, what was done, readiness per area with its change, the next mock and the links', () => {
    const { html, subject, text } = weeklyEmail('en', facts, links)
    expect(subject).toBe('Your week of exam practice')
    expect(text).toContain('245 minutes practised (from the ticked entries of your daily plan)')
    expect(text).toContain('5 practice tasks, 1 mock exam, 2 letters, 3 spoken parts, 140 cards reviewed')
    expect(text).toContain('Listening (Hören): not enough data yet')
    expect(text).toContain('Writing (Schreiben): 15 of 20, B1, +4 since last week')
    expect(text).toContain('Next mock exam suggested: 18 June 2026')
    expect(text).toContain(links.exam)
    expect(text).toContain(links.unsubscribe)
    expect(html).toContain(`href="${links.exam}"`)
    expect(html).toContain('href="https://www.example.com/en/weekly-email?account=7&amp;token=abc"')
    expect(html).toContain('<span lang="de">Schreiben</span>')
  })

  test('a quiet week and no mock to suggest', () => {
    const { text } = weeklyEmail('en', { ...facts, done: { letters: 0, lidTests: 0, mocks: 0, practice: 0, reviews: 0, spoken: 0 }, minutes: 0, nextMock: null }, links)
    expect(text).toContain('0 minutes practised')
    expect(text).toContain('Nothing done this week.')
    expect(text).not.toContain('Next mock exam')
  })

  test('in Bangla, the German exam terms kept', () => {
    const { subject, text } = weeklyEmail('bn', facts, links)
    expect(subject).toBe('আপনার পরীক্ষা অনুশীলনের সপ্তাহ')
    expect(text).toContain('লেখা (Schreiben)')
  })

  test('a week is named by its ISO week, from Monday', () => {
    expect(weekOf('2026-12-14')).toBe('2026-W51')
    expect(weekOf('2026-12-20')).toBe('2026-W51')
    expect(weekOf('2026-12-21')).toBe('2026-W52')
    expect(weekOf('2027-01-01')).toBe('2026-W53')
  })
})
