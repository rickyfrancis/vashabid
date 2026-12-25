import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { LidOverviewContent } from './overview-page-content'
import type { LidOverview } from './service'

vi.mock('./actions', () => ({ beginLidTest: vi.fn(), saveLidSettings: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const overview: LidOverview = {
  known: 2,
  openTest: null,
  questions: 8,
  settings: { date: null, state: null },
  tests: [{ finishedAt: '2026-12-18T10:00:00.000Z', id: 4, score: { naturalisation: false, passed: true, right: 5, total: 9 } }],
  topics: { gesellschaft: 5, staat: 2 },
}

const { query } = vi.hoisted(() => ({ query: { current: '' } }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query.current) }))

const show = (shown: LidOverview, takesDtz = true) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <LidOverviewContent locale="en" overview={shown} takesDtz={takesDtz} />
    </NextIntlClientProvider>,
  )

describe('the tab "Leben in Deutschland" (#152)', () => {
  test('readiness, the last tests with both lines, and a quiz for each topic with questions', () => {
    show(overview)
    expect(screen.getByText('You know 2 of 8 questions.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /5 of 9 right/ })).toHaveAttribute('href', '/exams/lid/test/4')
    expect(screen.getByRole('link', { name: 'Mensch und Gesellschaft' })).toHaveAttribute('href', '/exams/lid/quiz/gesellschaft')
    expect(screen.queryByRole('link', { name: 'Das Bundesland' })).toBeNull()
  })

  test.each([true, false])('says what the date does to the day’s plan only to an account with the DTZ (#213): %s', (takesDtz) => {
    show(overview, takesDtz)

    expect(screen.queryByText(/your German test/) !== null).toBe(takesDtz)
  })

  test.each(['from=today', 'from=exam'])('opened from Today (%s), leads back there and keeps the way on its pages (#216)', (from) => {
    query.current = from
    show(overview)
    query.current = ''

    expect(screen.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/exams/dtz-b1')
    expect(screen.getByRole('link', { name: /Question cards/ })).toHaveAttribute('href', `/exams/lid/cards?${from}`)
    expect(screen.getByRole('link', { name: 'Mensch und Gesellschaft' })).toHaveAttribute('href', `/exams/lid/quiz/gesellschaft?${from}`)
    expect(screen.getByRole('link', { name: /5 of 9 right/ })).toHaveAttribute('href', `/exams/lid/test/4?${from}`)
  })

  test.each([['', true], ['from=elsewhere', true], ['from=today', false]])('has no way back to Today with "%s" (DTZ: %s) (#216)', (from, takesDtz) => {
    query.current = from
    show(overview, takesDtz)
    query.current = ''

    expect(screen.queryByRole('link', { name: 'Back to Today' })).toBeNull()
  })

  test('has the places the tabs "Quiz" and "Test" lead to (#216)', () => {
    show(overview)
    expect(document.getElementById('quiz')).toHaveTextContent('Quizzes by topic')
    expect(document.getElementById('test')).toHaveTextContent('Test as the real one')
  })

  test('a running test goes on without a state; a new one is offered otherwise (fix 4)', () => {
    show({ ...overview, openTest: 7 })
    expect(screen.getByRole('button', { name: 'Go on with your test' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Begin a test' })).toBeNull()
  })
})
