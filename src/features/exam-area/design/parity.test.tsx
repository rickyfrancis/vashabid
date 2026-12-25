import { NextIntlClientProvider } from 'next-intl'
import type { ReactElement } from 'react'
import { describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { PractisePageContent } from '../practise-page-content'
import { readiness, readinessAreas, type Evidence } from '../readiness/readiness'
import { paperResult } from '../results/paper'
import { ResultsPageContent } from '../results/results-page-content'
import { TodayPageContent } from '../today-page-content'
import type { TodayView } from '../today-service'
import { PractiseScreen } from './practise-screen'
import { ProgressScreen } from './progress-screen'
import { TodayScreen } from './today-screen'

/** The old page and the new one, drawn from the same data, say the same numbers (#174). */
vi.mock('@/features/exams/start-page-actions', () => ({ saveStartPage: vi.fn() }))
vi.mock('../today-actions', () => ({ saveExamProfile: vi.fn(), setShortDay: vi.fn(), setWeeklyEmail: vi.fn(), skipMockExam: vi.fn(), tickPlanEntry: vi.fn() }))
vi.mock('../results/actions', () => ({ deletePaper: vi.fn(), savePaper: vi.fn() }))
vi.mock('@/features/design/actions', () => ({ saveDesignChoice: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exams/dtz-b1',
}))

const shown = <T,>(page: ReactElement, read: (container: HTMLElement) => T): T => {
  const { container, unmount } = render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">{page}</NextIntlClientProvider>)
  const found = read(container)
  unmount()
  return found
}
/** What an element says, with a space between what stands apart: `textContent` would run one element's figure into the next. */
const wordsOf = (element: Element) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const words: string[] = []
  while (walker.nextNode()) words.push(walker.currentNode.textContent!)
  return words.join(' ').replace(/\s+/g, ' ')
}
const textOf = (page: ReactElement) => shown(page, wordsOf)

/** The figures a text holds by a pattern, each once and in order: taken from both pages alike, never written down here. */
const figures = (text: string, pattern: RegExp) => [...new Set([...text.matchAll(pattern)].map((match) => match.slice(1).join(' ') || match[0]))].sort()

/** The same pattern finds the same on the old page and the new, and finds something. */
function same(before: string, after: string, pattern: RegExp) {
  expect(figures(before, pattern), `nothing on the old page: ${pattern}`).not.toEqual([])
  expect(figures(after, pattern), String(pattern)).toEqual(figures(before, pattern))
}

const today: TodayView = {
  basis: { cards: 12, grammar: null, hoeren: null, lesen: null, readingBatch: null, shadowing: false, speaking: null, writing: { id: 4 } },
  day: '2026-06-01',
  daysLeft: 10,
  leftOut: [],
  entries: [
    { href: '/review', kind: 'review', minutes: 3, ticked: true },
    { href: '/exams/dtz-b1/practise/writing/4', kind: 'writing', minutes: 30, ticked: false },
  ],
  minutes: 45,
  mock: false,
  nextCards: 'now',
  profile: { examDate: '2026-06-11', minutesPerDay: 45 },
  shortDay: false,
  weeklyEmail: null,
}

const lesen = (day: string, points: number): Evidence => ({ area: 'lesen', day, first: true, kind: 'practice', max: 25, points })
const found = (area: Evidence['area'], kind: Evidence['kind'], day: string, points: number, max: number): Evidence => ({ area, day, first: true, kind, max, points })
// Something for every area, enough for a level in some and not in others.
const areas = readiness(
  [
    lesen('2026-05-20', 20), lesen('2026-05-21', 18),
    found('hoeren', 'practice', '2026-05-18', 12, 20), found('hoeren', 'practice', '2026-05-22', 17, 25),
    found('schreiben', 'letter', '2026-05-19', 14, 20), found('schreiben', 'letter', '2026-05-27', 17, 20),
    found('sprechen', 'speaking', '2026-05-23', 55, 100), found('sprechen', 'speaking', '2026-05-25', 76, 100),
    found('lid', 'lid-test', '2026-05-24', 21, 33),
  ],
  { areas: ['hoeren', 'lesen', 'schreiben', 'sprechen', 'lid'], today: '2026-06-01' },
)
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
const task = (id: number, part: string, timesDone: number) => ({ id, part, timesDone, topic: 'arbeit' as const })

describe('the same numbers on the old and the new page', () => {
  test('Today: the days left, each entry’s minutes, readiness in every area', () => {
    const before = textOf(<TodayPageContent today={today} startPage={{ chosen: 'home', granted: ['dtz-b1'] }} />)
    const after = textOf(<TodayScreen continueTo={null} preferences={{ mode: 'system', textSize: 'normal', theme: 'coded' }} readiness={areas} startPage={{ chosen: 'home', granted: ['dtz-b1'] }} today={today} week={[]} />)
    same(before, after, /(\d+) ?days? until the exam/g)
    // Each entry's minutes: the new plan says each in its row, the old one too.
    for (const { minutes } of today.entries) same(before, after, new RegExp(`(?<!\\d)(${minutes}) min(?!utes)`, 'g'))
    // The old page's "About 33 of 45 minutes": the new ring counts against the 33 planned.
    same(before, after, /(?:About |of )(33)(?!\d)/g)
    render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC"><TodayScreen continueTo={null} preferences={{ mode: 'system', textSize: 'normal', theme: 'coded' }} readiness={areas} startPage={{ chosen: 'home', granted: ['dtz-b1'] }} today={today} week={[]} /></NextIntlClientProvider>)
    expect(screen.getAllByRole('progressbar', { name: '3 of 33 minutes today' }).length).toBeGreaterThan(0)
  })

  test.each(readinessAreas)('Progress: every figure of the readiness in %s', (area) => {
    const name = enMessages.ExamArea.readiness.areaLabel.replace('{area}', enMessages.ExamArea.readiness.areas[area])
    const card = (page: ReactElement) => shown(page, () => wordsOf(screen.getByRole('region', { name })))
    same(
      card(<ResultsPageContent {...results} readiness={{ areas, mistakes }} />),
      card(<ProgressScreen {...results} areas={areas} mistakes={mistakes} week={[]} />),
      /\d+/g,
    )
  })

  test('Progress: first try, letter points, mock and paper points', () => {
    const before = textOf(<ResultsPageContent {...results} readiness={{ areas, mistakes }} />)
    const after = textOf(<ProgressScreen {...results} areas={areas} mistakes={mistakes} week={[]} />)
    same(before, after, /\d+ of \d+ right/g)
    same(before, after, /\d+ of (?:20|45|100)(?!\d)/g)
    same(before, after, /\d+ percentage points? to B1/g)
  })

  test('Practise: tasks done, tasks to choose from, items to do again, letter points', () => {
    const props = {
      letters: results.letters,
      listening: { again: [{ id: 6, items: 2, part: 'hoeren-2' as const, topic: 'arbeit' as const }], doneToday: [], firstTry: {}, open: [], tasks: [task(5, 'hoeren-1', 3)] },
      mock: null,
      reading: { again: [], doneToday: [], firstTry: {}, open: [], tasks: [task(1, 'lesen-1', 1), task(2, 'lesen-1', 0), task(3, 'lesen-2', 0)] },
      tasks: [task(10, 'sprechen-1', 4)],
    }
    const before = textOf(<PractisePageContent {...(props as unknown as React.ComponentProps<typeof PractisePageContent>)} />)
    const after = textOf(<PractiseScreen {...(props as unknown as React.ComponentProps<typeof PractiseScreen>)} />)
    same(before, after, /(?:Done on \d+ days?|Done once|Not done yet)/g)
    same(before, after, /All \d+ tasks|All tasks \(\d+\)/g)
    same(before, after, /(?<!\d)\d+ questions?/g)
    same(before, after, /\d+ of 20/g)
  })
})
