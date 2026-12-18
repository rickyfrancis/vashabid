import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { SpeakingTaskView } from '../speaking/types'
import { MockSpeaking } from './mock-speaking'

const { actions } = vi.hoisted(() => ({ actions: { rateMockSprechen: vi.fn() } }))
vi.mock('./actions', () => actions)
vi.mock('../speaking/actions', () => ({ finishSpeakingTask: vi.fn(), showPossibleAnswers: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const examiner = { '1A': ['Stellen Sie sich bitte vor.'], '1B': ['Was gefällt Ihnen daran?'], '2A': ['Was sehen Sie?'], '2B': ['Wo kaufen Sie ein?'], '3': ['Machen Sie einen Plan.'] }
const tasks: SpeakingTaskView[] = [
  { examiner, id: 11, part: 'sprechen-1', photo: null, points: ['Name', 'Wohnort'], situation: null, topic: 'person' },
  { examiner, id: 12, part: 'sprechen-2', photo: null, points: [], situation: 'Ein Markt.', topic: 'einkaufen' },
  { examiner, id: 14, part: 'sprechen-2', photo: null, points: [], situation: 'Ein Bahnhof.', topic: 'verkehr' },
  { examiner, id: 13, part: 'sprechen-3', photo: null, points: ['Wann?', 'Wer hilft?'], situation: 'Sie planen ein Fest.', topic: 'wohnen' },
] as SpeakingTaskView[]

const show = (locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <MockSpeaking mock={7} tasks={tasks} />
    </NextIntlClientProvider>,
  )
const press = (name: string) => {
  act(() => void vi.advanceTimersByTime(500))
  fireEvent.click(screen.getByRole('button', { name }))
}
/** Through every step of a part, as two people would. */
const through = (steps: number, { begin, finish, next } = enMessages.ExamSpeaking) => {
  press(begin)
  for (let step = 1; step < steps; step += 1) press(next)
  press(finish)
}

beforeEach(() => {
  Element.prototype.scrollIntoView = function () {}
  vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z') })
  actions.rateMockSprechen.mockReset().mockResolvedValue({ status: 'invalid', values: { '1A': '4', '1B': '9' } })
})
afterEach(() => void vi.useRealTimers())

describe('Sprechen of a mock exam with a partner (#151)', () => {
  test('parts 1, 2 and 3 in order, part 2 with B on their own task, and no possible answers', () => {
    show()
    expect(screen.getByText(/^Part 1 of 3:/)).toHaveTextContent('Sprechen Teil 1')
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of A' }), { target: { value: 'Ana' } })
    through(4)

    expect(screen.getByText(/^Part 2 of 3:/)).toHaveTextContent('Sprechen Teil 2')
    // The names stay from part 1.
    expect(screen.getByRole('textbox', { name: 'Name of A' })).toHaveValue('Ana')
    press('Begin')
    expect(screen.getByText('Ein Markt.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show possible answers' })).toBeNull()
    press('Next')
    press('Next')
    expect(screen.getByText('Ein Bahnhof.')).toBeInTheDocument()
    expect(screen.queryByText('Ein Markt.')).toBeNull()
    press('Next')
    press('Finish')

    expect(screen.getByText(/^Part 3 of 3:/)).toBeInTheDocument()
    through(1)
    expect(screen.getByRole('heading', { level: 1, name: 'The points of Sprechen' })).toBeInTheDocument()
    expect(screen.getAllByRole('textbox')).toHaveLength(9)
  })

  test('a sheet that is refused keeps what was typed and says why', async () => {
    show()
    through(4)
    through(4)
    through(1)
    fireEvent.change(screen.getByRole('textbox', { name: /1B/ }), { target: { value: '9' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save the points' }))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(actions.rateMockSprechen).toHaveBeenCalledWith(7, 'en', { status: 'idle' }, expect.any(FormData))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter points for every line')
    expect(screen.getByRole('textbox', { name: /1B/ })).toHaveValue('9')
    expect(screen.getByRole('textbox', { name: /1A/ })).toHaveValue('4')
  })

  test('in Bangla, with the German names of the criteria', () => {
    show('bn')
    through(4, bnMessages.ExamSpeaking)
    through(4, bnMessages.ExamSpeaking)
    through(1, bnMessages.ExamSpeaking)
    expect(screen.getByRole('textbox', { name: /Aussprache/ })).toBeInTheDocument()
  })
})
