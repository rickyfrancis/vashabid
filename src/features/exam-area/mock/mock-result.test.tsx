import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { paperResult } from '../results/paper'
import { MockResult } from './mock-result'
import type { MockResultView } from './types'

vi.mock('./actions', () => ({ typeMockPoints: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const points = { 'hoeren-lesen': 33, schreiben: null, sprechen: null, hoerenLesenMax: 45 }
const result: MockResultView = {
  attemptNumber: 1,
  day: '2026-06-01',
  form: { number: 99, title: 'Übungssatz 99' },
  hasSprechen: true,
  id: 7,
  isWhole: true,
  items: [
    {
      explanation: { english: 'The rules say: in the yard.', german: 'Die Hausordnung sagt: im Hof.' },
      given: 'a',
      isRight: false,
      item: { index: 0, number: 21, options: ['Im Keller.', 'Im Hof.', 'Im Flur.'], prompt: 'Wo stehen die Fahrräder?', type: 'choice' },
      number: 21,
      part: 'lesen-3',
      prompt: 'Wo stehen die Fahrräder?',
      proof: 'Fahrräder stehen im Hof.',
      right: 'b',
      targets: [],
      topic: null,
    },
  ],
  letter: null,
  points,
  result: paperResult(points),
  schreiben: { kind: 'open', why: 'no-ai' },
  sprechen: null,
}

const show = (view: MockResultView, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <MockResult result={view} />
    </NextIntlClientProvider>,
  )

/** The result of a mock exam (#151), in the official form. */
describe('the result of a mock exam', () => {
  test('points and level of each area, and no overall result made up from missing parts', () => {
    show(result)
    const table = screen.getByRole('table')
    expect(within(table).getByRole('row', { name: /Listening and reading/ })).toHaveTextContent('33 of 45B1')
    expect(within(table).getByRole('row', { name: /Writing/ })).toHaveTextContent('enter the points a person gave your letter')
    expect(within(table).getByRole('row', { name: /Speaking/ })).toHaveTextContent('not done yet: enter the points of Sprechen')
    expect(screen.getByText('No overall result, because a part is missing.')).toBeInTheDocument()
  })

  test('the overall result once every area has points', () => {
    const whole = { ...points, 'hoeren-lesen': 32, schreiben: 14, sprechen: 75 }
    show({ ...result, points: whole, result: paperResult(whole), schreiben: { kind: 'typed', points: 14 }, sprechen: 75 })
    expect(screen.getByText('Overall result: A2')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Points for Speaking/ })).toHaveValue('75')
  })

  test('every item: the answer given, the right one, why, and the sentence that proves it', () => {
    show(result)
    const item = screen.getByRole('article', { name: /21\. Wo stehen die Fahrräder/ })
    expect(item).toHaveTextContent('Not right')
    expect(item).toHaveTextContent('Die Hausordnung sagt: im Hof.')
    expect(within(item).getByText('Fahrräder stehen im Hof.')).toHaveAttribute('lang', 'de')
  })

  test('a shortened form gives points but no levels; a repetition says so', () => {
    show({ ...result, attemptNumber: 2, isWhole: false, points: { ...points, 'hoeren-lesen': 4, hoerenLesenMax: 6 }, result: null })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText('Hören and Lesen: 4 of 6 points')).toBeInTheDocument()
    expect(screen.getByText(/this is a repetition/)).toBeInTheDocument()
  })

  test('in Bangla, with the German names of the areas', () => {
    show(result, 'bn')
    expect(screen.getByRole('heading', { level: 1, name: 'মক পরীক্ষার ফলাফল' })).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('Hören')
  })
})
