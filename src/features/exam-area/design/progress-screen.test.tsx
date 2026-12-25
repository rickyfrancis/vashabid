import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'
import { render, screen, within } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { readiness, type Evidence } from '../readiness/readiness'
import { paperResult } from '../results/paper'
import { ProgressScreen } from './progress-screen'

vi.mock('../results/actions', () => ({ deletePaper: vi.fn(), savePaper: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exams/dtz-b1/results',
}))
const lesen = (day: string, points: number): Evidence => ({ area: 'lesen', day, first: true, kind: 'practice', max: 25, points })
const areas = readiness([lesen('2026-05-20', 20), lesen('2026-05-21', 18)], { areas: ['lesen', 'sprechen'], today: '2026-06-01' })
const week = ['2026-05-26','2026-05-27','2026-05-28','2026-05-29','2026-05-30','2026-05-31','2026-06-01'].map((day, i) => ({ day, minutes: i === 3 ? 25 : 0 }))
const unpractised = { answers: 0, isEnough: false, latest: null, speed: [] }
const speaking = { 'sprechen-1': unpractised, 'sprechen-2': unpractised, 'sprechen-3': unpractised }
const mistakes = { kinds: [{ area: 'sprechen' as const, criterion: 'fluency', times: 3 }], topics: [] }
const base = { mistakes, speaking, areas, letters: [], listening: {}, mocks: [], papers: [], reading: {}, today: '2026-06-01', week }
const show = (change: Record<string, unknown> = {}) => render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC"><ProgressScreen {...base} {...change} /></NextIntlClientProvider>)

describe('ProgressScreen', () => {
  test('shows the readiness chart per area and a hint for areas without results', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Progress' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'How ready you are, over time' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Reading: results over time' })).toBeTruthy()
    expect(screen.getByText('Not enough data yet.')).toBeTruthy()
  })

  test('announces the minutes of the current week', () => {
    show()
    expect(screen.getByRole('heading', { name: 'This week' })).toBeTruthy()
    expect(screen.getByText(/25 minutes/)).toBeTruthy()
  })

  test('asks for the first mock exam or practice exam points', () => {
    show()
    expect(
      screen.getByText('You have not done a mock exam or entered the points of a practice exam yet.'),
    ).toBeTruthy()
  })

  test('lists mock exams with a link to the result and answers', () => {
    show({
      mocks: [
        {
          id: 5,
          day: '2026-05-30',
          attemptNumber: 1,
          isWhole: false,
          form: { title: 'Modelltest 1' },
          points: { 'hoeren-lesen': 30, hoerenLesenMax: 45 },
          result: null,
        },
      ],
    })
    const title = screen.getByText('Modelltest 1')
    expect(title.getAttribute('lang')).toBe('de')
    const link = screen.getByRole('link', { name: /Result and answers/ })
    expect(link.getAttribute('href')).toBe('/exams/dtz-b1/mock/5')
    expect(
      screen.queryByText('You have not done a mock exam or entered the points of a practice exam yet.'),
    ).toBeNull()
  })

  test('keeps the mistakes that come back and the speaking practice of the Results page', () => {
    show()
    expect(screen.getByRole('region', { name: 'Mistakes that come back' })).toHaveTextContent('Flüssigkeit')
    expect(screen.getByRole('heading', { name: 'Your speaking practice' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Sprechen Teil 1' })).toHaveTextContent('not enough yet')
  })

  test('keeps the gap to B1, or that it is reached (G4)', () => {
    show()
    expect(screen.getByRole('region', { name: 'Readiness: Reading' })).toHaveTextContent('2 percentage points to B1')
  })

  test('says what an area needs before it can tell, and the lines of A2 and B1 in words (G4)', () => {
    show()
    expect(screen.getByRole('region', { name: 'Readiness: Speaking' })).toHaveTextContent('Readiness needs at least 3 results')
    expect(screen.getByRole('region', { name: 'Readiness: Reading' })).toHaveTextContent('A2 from 44.4 %, B1 from 73.3 %.')
    expect(screen.getByRole('region', { name: 'Readiness: Speaking' })).toHaveTextContent(/A2 from 35, B1 from 75\./)
  })

  test('keeps the level of each area of a whole mock (G4)', () => {
    const points = { 'hoeren-lesen': 30, schreiben: 12, sprechen: 70 }
    show({ mocks: [{ id: 5, day: '2026-05-30', attemptNumber: 1, isWhole: true, form: { title: 'Modelltest 1' }, points: { ...points, hoerenLesenMax: 45 }, result: paperResult(points) }] })
    const mock = screen.getByRole('article', { name: 'Modelltest 1' })
    expect(within(mock).getByRole('row', { name: /Writing.*12 of 20/ })).toBeTruthy()
  })

  test('keeps the points over time with their table (G4)', () => {
    const paper = (id: number, day: string, schreiben: number) => ({ id, day, name: null, points: { 'hoeren-lesen': null, schreiben, sprechen: null } })
    show({ papers: [paper(2, '2026-05-30', 14), paper(1, '2026-05-20', 12)] })
    const over = screen.getByRole('region', { name: 'Points over time' })
    expect(over).toHaveTextContent('Each dot is a practice exam')
    expect(within(over).getByRole('table', { hidden: true })).toHaveTextContent('14 of 20')
  })

  test('says that no letter has points, and keeps the intros of the Results page (G4)', () => {
    show()
    expect(screen.getByText('No letter has points yet.')).toBeTruthy()
    const results = enMessages.ExamArea.results
    for (const text of [results.intro, results.writingIntro, enMessages.ExamArea.readiness.intro]) expect(screen.getByText(text)).toBeTruthy()
    expect(screen.getAllByText(results.firstTryIntro)).toHaveLength(2)
  })
})
