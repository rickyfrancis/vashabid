import { NextIntlClientProvider } from 'next-intl'
import type { ReactElement } from 'react'
import { describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { readiness, type Evidence } from '../readiness/readiness'
import { paperResult } from '../results/paper'
import { ResultsPageContent } from '../results/results-page-content'
import { TodayPageContent } from '../today-page-content'
import type { TodayView } from '../today-service'
import { ProgressScreen } from './progress-screen'
import { TodayScreen } from './today-screen'

/** The old page and the new one, drawn from the same data, say the same numbers (#174). */
vi.mock('../today-actions', () => ({ saveExamProfile: vi.fn(), setShortDay: vi.fn(), setWeeklyEmail: vi.fn(), skipMockExam: vi.fn(), tickPlanEntry: vi.fn() }))
vi.mock('../results/actions', () => ({ deletePaper: vi.fn(), savePaper: vi.fn() }))
vi.mock('@/features/design/actions', () => ({ saveDesignChoice: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exam',
}))

const textOf = (page: ReactElement) => {
  const { container, unmount } = render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">{page}</NextIntlClientProvider>)
  const text = container.textContent!.replace(/\s+/g, ' ')
  unmount()
  return text
}

const today: TodayView = {
  basis: { cards: 12, grammar: null, hoeren: null, lesen: null, readingBatch: null, shadowing: false, speaking: null, writing: { id: 4 } },
  day: '2026-06-01',
  daysLeft: 10,
  leftOut: [],
  entries: [
    { href: '/review', kind: 'review', minutes: 3, ticked: true },
    { href: '/exam/practise/writing/4', kind: 'writing', minutes: 30, ticked: false },
  ],
  minutes: 45,
  mock: false,
  nextCards: 'now',
  profile: { examDate: '2026-06-11', focus: true, minutesPerDay: 45 },
  shortDay: false,
  weeklyEmail: null,
}

const lesen = (day: string, points: number): Evidence => ({ area: 'lesen', day, first: true, kind: 'practice', max: 25, points })
const areas = readiness([lesen('2026-05-20', 20), lesen('2026-05-21', 18)], { areas: ['lesen', 'sprechen'], today: '2026-06-01' })
const points = { 'hoeren-lesen': 33, schreiben: 14, sprechen: 61 }
const unpractised = { answers: 0, isEnough: false, latest: null, speed: [] }
const results = {
  letters: [{ id: 30, isRetired: false, points: 13, pointsBy: 'person' as const, status: 'done' as const, topic: 'arbeit' as const }],
  listening: { 'hoeren-1': { isEnough: true, right: 7, total: 9 } },
  mocks: [{ attemptNumber: 1, day: '2026-05-30', form: { number: 1, title: 'Modelltest 1' }, id: 5, isWhole: true, points: { ...points, hoerenLesenMax: 45 }, result: paperResult(points) }],
  papers: [{ day: '2026-05-29', id: 1, name: null, points: { ...points, schreiben: 11 } }],
  reading: { 'lesen-1': { isEnough: true, right: 4, total: 6 } },
  speaking: { 'sprechen-1': unpractised, 'sprechen-2': unpractised, 'sprechen-3': unpractised },
  today: '2026-06-01',
}
const mistakes = { kinds: [], topics: [] }

describe('the same numbers on the old and the new page', () => {
  test('Today: the days left, each entry’s minutes, the minutes planned', () => {
    const before = textOf(<TodayPageContent today={today} />)
    const after = textOf(<TodayScreen continueTo={null} preferences={{ mode: 'system', textSize: 'normal', theme: 'coded' }} readiness={areas} today={today} week={[]} />)
    expect(before).toContain('10 days until the exam')
    expect(after).toMatch(/10 ?days until the exam/)
    for (const minutes of ['3 min', '30 min']) for (const text of [before, after]) expect(text).toContain(minutes)
    // The old page's "About 33 of 45 minutes": the new ring counts against the 33 planned.
    expect(before).toContain('About 33 of 45 minutes')
    render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC"><TodayScreen continueTo={null} preferences={{ mode: 'system', textSize: 'normal', theme: 'coded' }} readiness={areas} today={today} week={[]} /></NextIntlClientProvider>)
    expect(screen.getAllByRole('progressbar', { name: '3 of 33 minutes today' }).length).toBeGreaterThan(0)
  })

  test('Progress: readiness per area, first try, letter points, mock and paper points', () => {
    const before = textOf(<ResultsPageContent {...results} readiness={{ areas, mistakes }} />)
    const after = textOf(<ProgressScreen {...results} areas={areas} mistakes={mistakes} week={[]} />)
    for (const number of ['72 %', '2 percentage points to B1', '4 of 6 right', '7 of 9 right', '13 of 20', '14 of 20', '11 of 20', '61 of 100', '33 of 45']) {
      expect(before, `old: ${number}`).toContain(number)
      expect(after, `new: ${number}`).toContain(number)
    }
  })
})
