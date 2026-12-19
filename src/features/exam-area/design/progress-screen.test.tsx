import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'
import { render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { readiness, type Evidence } from '../readiness/readiness'
import { ProgressScreen } from './progress-screen'

vi.mock('../results/actions', () => ({ deletePaper: vi.fn(), savePaper: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exam/results',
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
    expect(link.getAttribute('href')).toBe('/exam/mock/5')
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
})
