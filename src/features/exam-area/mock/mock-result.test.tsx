import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi, beforeEach } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { paperResult } from '../results/paper'
import { MockResult } from './mock-result'
import { MockResultPlayer } from './mock-result-player'
import type { MockResultView } from './types'

vi.mock('./actions', () => ({ gradeMockLetterAgain: vi.fn(), typeMockPoints: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

// jsdom does not scroll: the result in the player brings itself into view as it arrives.
Element.prototype.scrollIntoView = () => {}

const points = { 'hoeren-lesen': 33, schreiben: null, sprechen: null, hoerenLesenMax: 45 }
const result: MockResultView = {
  alone: { parts: [{ part: 'sprechen-1', points: null, state: 'not-begun', task: 3 }, { part: 'sprechen-2', points: null, state: 'not-begun', task: 4 }], points: null },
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
  withheld: false,
}

const show = (view: MockResultView, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <Screen result={view} />
    </NextIntlClientProvider>,
  )

/** The result of a mock exam (#151), in the official form. */
/** The same attempt, in today's design and in the new one (#177): the same answers, saves, timing and results. */
let Screen = MockResult
describe.each([['today', MockResult], ['the new design', MockResultPlayer]] as const)('%s', (_design, screenOfDesign) => {
  beforeEach(() => {
    Screen = screenOfDesign
  })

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
      // Sprechen's points come from the sheet of its criteria only, which can be filled in again.
      expect(screen.queryByRole('textbox', { name: /Points for Speaking/ })).toBeNull()
      expect(screen.getByRole('link', { name: 'Give the points of Sprechen again' })).toHaveAttribute('href', '/exams/dtz-b1/mock/7/speaking')
    })

    test('no points to type in over a letter never written, nor for Sprechen of a form without it', () => {
      show({ ...result, hasSprechen: false, schreiben: { kind: 'not-written' } })
      expect(screen.queryByRole('textbox')).toBeNull()
      expect(screen.queryByRole('link', { name: 'Do Sprechen' })).toBeNull()
    })

    test('while another mock of the form is open: no answers, no why, no letter, and when they come back', () => {
      show({ ...result, items: [], letter: null, withheld: true })
      expect(screen.getByText('Another mock exam of this practice exam is going on. The right answers, why they are right, and your letter with its task come back here when it closes.')).toBeInTheDocument()
      expect(screen.queryByRole('article')).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Your letter' })).toBeNull()
    })

    test('a letter whose grading failed can be sent to be graded again', () => {
      show({ ...result, schreiben: { kind: 'open', why: 'failed' } })
      expect(screen.getByRole('button', { name: 'Grade again by AI' })).toHaveAttribute('type', 'submit')
      show({ ...result, schreiben: { kind: 'open', why: 'no-ai' } })
      expect(screen.getAllByRole('button', { name: 'Grade again by AI' })).toHaveLength(1)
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

    test('Sprechen alone: how far parts 1 and 2 are, their points by AI, and what Sprechen still needs (#151)', () => {
      show(result)
      expect(screen.queryByRole('region', { name: 'Sprechen alone: parts 1 and 2' })).toBeNull()
      expect(screen.getByRole('link', { name: 'Do Sprechen' })).toHaveAttribute('href', '/exams/dtz-b1/mock/7/speaking')

      const begun = { parts: [{ part: 'sprechen-1', points: 38.5, state: 'done', task: 3 }, { part: 'sprechen-2', points: null, state: 'failed', task: 4 }], points: null } as const
      show({ ...result, alone: { ...begun, parts: [...begun.parts] } })
      const alone = screen.getByRole('region', { name: 'Sprechen alone: parts 1 and 2' })
      expect(alone).toHaveTextContent('Sprechen Teil 1: graded: 38.5 of 50 points')
      expect(alone).toHaveTextContent('Sprechen Teil 2: no grade')
      expect(alone).toHaveTextContent('Missing for the points of Sprechen: part 3 and pronunciation')
      expect(alone).not.toHaveTextContent('Parts 1 and 2 by AI')
    })

    test('both parts graded alone: their points together, of the 70 an AI can give (#151)', () => {
      const graded = { parts: [{ part: 'sprechen-1', points: 38.5, state: 'done', task: 3 }, { part: 'sprechen-2', points: 44, state: 'done', task: 4 }], points: 54.5 } as const
      show({ ...result, alone: { ...graded, parts: [...graded.parts] } })
      expect(screen.getByRole('region', { name: 'Sprechen alone: parts 1 and 2' })).toHaveTextContent('Parts 1 and 2 by AI: 54.5 of 70 points')
    })
  })
})
