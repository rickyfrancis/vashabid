import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { LidTestView } from './service'
import { LidTestScreen } from './test-screen'
import type { QuestionView } from './types'
import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ refresh }),
}))
HTMLElement.prototype.scrollIntoView = () => {}

const question = (id: number): QuestionView => ({
  id,
  number: id,
  options: [`A${id}`, `B${id}`, `C${id}`, `D${id}`],
  picture: null,
  question: `Frage ${id}?`,
  state: id === 3 ? 'bayern' : null,
  topic: id === 3 ? 'bundesland' : 'staat',
})
const questions = [question(1), question(2), question(3)]
type Open = Extract<LidTestView, { kind: 'open' }>
type Finished = Extract<LidTestView, { kind: 'finished' }>
const open: Open = { answeredAt: {}, answers: {}, id: 5, kind: 'open', msLeft: 60 * 60_000, questions }
const finished: Finished = {
  checked: [
    { explanation: null, given: 'a', isRight: true, question: questions[0], right: 'a' },
    { explanation: { english: 'Said so.', german: 'So ist es.' }, given: 'b', isRight: false, question: questions[1], right: 'd' },
    { explanation: null, given: null, isRight: false, question: questions[2], right: 'c' },
  ],
  finishedAt: '2026-12-18T10:00:00.000Z',
  id: 5,
  kind: 'finished',
  score: { naturalisation: false, passed: false, right: 1, total: 3 },
  timeUp: false,
}

const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

const show = (test: LidTestView, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<LidTestScreen test={test} />)}
    </NextIntlClientProvider>,
  )

describeBothDesigns('the test "Leben in Deutschland" as the real one (#152)', () => {
  test('all questions, numbered and German, under a clock; nothing tells the right answers', () => {
    show(open)
    expect(screen.getByRole('timer', { name: 'Time left' })).toHaveTextContent('60:00')
    const groups = screen.getAllByRole('radiogroup')
    expect(groups.map((group) => group.getAttribute('lang'))).toEqual(['de', 'de', 'de'])
    // The number stands before the question: as its own mark in the player, in the group's name on today's page.
    if (isPlayer()) expect(groups[2].closest('fieldset')!.querySelector('.ds-pl-number')).toHaveTextContent(/^3\.$/)
    else expect(groups[2]).toHaveAccessibleName('3.Frage 3?')
    expect(screen.getByText('0 of 3 answered')).toBeInTheDocument()
    expect(screen.queryByText(/Right answer/)).toBeNull()
  })

  test('answers go to the server by place, and handing in shows the result', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      const { end } = JSON.parse(String(init.body)) as { end: boolean }
      expect(url).toBe('/en/exams/lid/test/5/answers')
      return Response.json(end ? { kind: 'result', result: finished } : { answeredAt: { 0: 1 }, answers: { 0: 'a' }, kind: 'open', msLeft: 59 * 60_000, now: Date.now() })
    })
    show(open)
    await act(async () => fireEvent.click(within(screen.getAllByRole('radiogroup')[0]).getByRole('radio', { name: /A1/ })))
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)))).toContainEqual({ answers: { 0: { answer: 'a', at: expect.any(Number) } }, end: false })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Hand in' })))
    // The player asks once, with the same word on the button; today's page asks about the missing answers.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: isPlayer() ? 'Hand in' : 'Yes, hand in' })))
    expect(await screen.findByRole('heading', { name: '1 of 3 right' })).toBeInTheDocument()
  })

  test('the result: both lines, and every wrong answer with the right one and why', () => {
    show(finished)
    expect(screen.getByRole('heading', { name: '1 of 3 right' })).toBeInTheDocument()
    // Lines of a test of three questions: 2 (15 of 33) and 2 (17 of 33).
    expect(screen.getByText('Not passed: 2 right answers are needed.')).toBeInTheDocument()
    expect(screen.getByText('Not enough for naturalisation: 2 right answers are needed.')).toBeInTheDocument()
    const wrong = within(screen.getByRole('region', { name: 'Your wrong answers' }))
    expect(wrong.getAllByRole('radiogroup')).toHaveLength(2)
    expect(wrong.getByText('So ist es.')).toBeInTheDocument()
    expect(wrong.getAllByText(/Right answer/).map((label) => label.closest('p')?.textContent)).toEqual(['Right answer: d D2', 'Right answer: c C3'])
    expect(wrong.getByText('none')).toBeInTheDocument()
    expect(wrong.queryByText('Frage 1?')).toBeNull()
  })

  test('a picture of a question in the test comes from its own address, with its text alternative (fix 5)', () => {
    const pictured = { ...question(2), picture: { alt: 'Ein gelber Kasten an der Straße.', credit: null } }
    show({ ...open, questions: [questions[0], pictured, questions[2]] })
    expect(screen.getByRole('img', { name: 'Ein gelber Kasten an der Straße.' })).toHaveAttribute('src', '/en/exams/lid/picture/2')
  })

  test('a full score of the real test passes and counts for naturalisation; in Bangla too', () => {
    const all: Finished = { ...finished, checked: finished.checked.slice(0, 1), score: { naturalisation: true, passed: true, right: 33, total: 33 } }
    show(all, 'bn')
    expect(screen.getByText(bnMessages.ExamLid.resultPassed.replace('{pass, number}', '১৫'))).toBeInTheDocument()
    expect(screen.getByText(bnMessages.ExamLid.allRight)).toBeInTheDocument()
  })
})

describeBothDesigns('the player around the test', () => {
  test('in the player the clock and the save state are in the bar, and the score heads the result', () => {
    const { container, unmount } = show(open)
    const bar = container.querySelector('.ds-pl-bar')
    expect(bar !== null).toBe(isPlayer())
    if (bar) {
      expect(bar).toContainElement(screen.getByRole('timer', { name: 'Time left' }))
      expect(screen.getByRole('progressbar', { name: '0 of 3 answered' })).toBeInTheDocument()
    }
    unmount()
    const result = show(finished).container
    expect(result.querySelectorAll('.ds-pl-result')).toHaveLength(bar ? 1 : 0)
  })
})

describeBothDesigns('the test as its time runs out (#178)', () => {
  test.each([false, true])('it is handed in without the question, also while the question is open (%s)', async (isAsking) => {
    vi.useFakeTimers()
    // The page asks what the server has as it loads; only the last request hands in.
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
      Response.json(JSON.parse(String(init.body)).end ? { kind: 'result', result: { ...finished, timeUp: true } } : { answeredAt: {}, answers: {}, kind: 'open', msLeft: 5_000, now: Date.now() }))
    const ends = () => fetchMock.mock.calls.filter(([, init]) => JSON.parse(String(init.body)).end).length
    await act(async () => void show({ ...open, msLeft: 5_000 }))
    if (isAsking) await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Hand in' })))
    expect(ends()).toBe(0)
    await act(() => vi.advanceTimersByTimeAsync(6_000))
    expect(ends()).toBe(1)
    expect(screen.getByRole('heading', { name: '1 of 3 right' })).toBeInTheDocument()
    vi.useRealTimers()
  })
})

describeBothDesigns('an answer of the test that is not kept (#178)', () => {
  const spoken = () => screen.queryAllByRole('status').map(({ textContent }) => textContent).filter(Boolean)

  test('is announced once', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    show(open)
    await act(async () => fireEvent.click(within(screen.getAllByRole('radiogroup')[0]).getByRole('radio', { name: /A1/ })))
    expect(spoken()).toEqual([isPlayer() ? 'Not sent yet' : expect.stringMatching(/Not saved/)])
  })
})
