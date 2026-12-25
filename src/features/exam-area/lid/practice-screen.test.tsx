import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { LidPractice } from './practice-screen'
import type { QuestionView } from './types'
import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))
// jsdom scrolls nowhere.
HTMLElement.prototype.scrollIntoView = () => {}

const question = (id: number, picture = false): QuestionView => ({
  id,
  number: id,
  options: ['Option eins', 'Option zwei', 'Option drei', 'Option vier'],
  picture: picture ? { alt: 'Ein gelber Kasten an der Straße.', credit: 'Vashabid' } : null,
  question: `Frage Nummer ${id}?`,
  state: null,
  topic: 'gesellschaft',
})
const cards = [
  { card: 11, question: question(1, true), reps: 0 },
  { card: 12, question: question(2), reps: 3 },
]

const fetchMock = vi.fn()
const replies: unknown[] = []
beforeEach(() => {
  fetchMock.mockReset()
  replies.length = 0
  fetchMock.mockImplementation(async () => {
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    return new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
})
const sent = () => fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse((init as RequestInit).body as string)])

const right = { checked: { explanation: { english: 'Because it is so.', german: 'Weil es so ist.' }, given: 'b', isRight: true, right: 'b' }, kind: 'checked' }
const wrong = { checked: { explanation: null, given: 'a', isRight: false, right: 'c' }, kind: 'checked' }

const show = (props: React.ComponentProps<typeof LidPractice>, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<LidPractice {...props} />)}
    </NextIntlClientProvider>,
  )

describeBothDesigns('question cards "Leben in Deutschland" (#152)', () => {
  test('a question stays German, with its picture and its text alternative, and the options as radio buttons', () => {
    show({ cards, kind: 'cards' })
    const options = screen.getByRole('radiogroup', { name: /Frage Nummer 1\?/ })
    expect(options.closest('[lang="de"]')).not.toBeNull()
    expect(within(options).getAllByRole('radio')).toHaveLength(4)
    const picture = screen.getByRole('img', { name: 'Ein gelber Kasten an der Straße.' })
    expect(picture).toHaveAttribute('src', '/en/exams/lid/picture/1')
    expect(screen.getByText(/Vashabid/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
  })

  test('a right answer at the first time can be "I know this"; the next card comes, with the focus on its question', async () => {
    replies.push(right, { kind: 'rated', result: 'recorded' })
    show({ cards, kind: 'cards' })
    fireEvent.click(screen.getByRole('radio', { name: /Option zwei/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check' })))
    expect(screen.getByRole('status')).toHaveTextContent('Right')
    expect(screen.getByText('Weil es so ist.')).toBeInTheDocument()
    expect(screen.getByText('Because it is so.')).toBeInTheDocument()
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'I know this' })))
    expect(sent()).toEqual([
      ['/en/exams/lid/answer', { card: 11, given: 'b' }],
      ['/en/exams/lid/answer', { card: 11, given: 'b', rating: 'known', reps: 0 }],
    ])
    expect(screen.getByRole('heading', { name: /Card 2 of 2/ })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'I know this' })).toBeNull()
  })

  test('a wrong answer shows the right one and is rated "again"; a rating that was not kept is sent again before the next card', async () => {
    replies.push(wrong, new Error('offline'), { kind: 'rated', result: 'recorded' })
    show({ cards: cards.slice(1), kind: 'cards' })
    fireEvent.click(screen.getByRole('radio', { name: /Option eins/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check' })))
    expect(screen.getByRole('status')).toHaveTextContent('Not right')
    expect(screen.getByText(/Right answer/).closest('p')).toHaveTextContent('c Option drei')
    expect(screen.queryByRole('button', { name: 'I know this' })).toBeNull()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next' })))
    expect(screen.getByRole('alert')).toHaveTextContent('not saved')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next' })))
    expect(sent().slice(1).map(([, body]) => body)).toEqual([
      { card: 12, given: 'a', rating: 'again', reps: 3 },
      { card: 12, given: 'a', rating: 'again', reps: 3 },
    ])
    expect(screen.getByRole('heading', { name: 'That is all for now' })).toHaveFocus()
  })

  test('while a test runs nothing is checked: the page says why, keeps the answer and leads back (fix 1)', async () => {
    replies.push({ kind: 'during-test' })
    show({ cards, kind: 'cards' })
    fireEvent.click(screen.getByRole('radio', { name: /Option zwei/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check' })))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('You have a test running. Nothing is checked until you hand it in or its time is up')
    expect(within(alert).getByRole('link', { name: 'Back to the overview' })).toHaveAttribute('href', '/exams/lid')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.queryByText(/Right answer/)).toBeNull()
    expect(screen.getByRole('radio', { name: /Option zwei/ })).toBeChecked()
  })

  test('in Bangla the interface changes and the question does not', async () => {
    replies.push(right)
    show({ cards, kind: 'cards' }, 'bn')
    expect(screen.getByRole('radiogroup', { name: /Frage Nummer 1\?/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Option zwei/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: bnMessages.ExamLid.check })))
    expect(screen.getByRole('button', { name: bnMessages.ExamLid.known })).toBeInTheDocument()
  })
})

describeBothDesigns('a quiz by topic (#152)', () => {
  test('no clock; after each question the right answer and why, and at the end how many were right', async () => {
    replies.push(wrong, right)
    show({ kind: 'quiz', questions: [question(1), question(2)] })
    expect(screen.queryByRole('timer')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /Option eins/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check' })))
    expect(screen.getByText(/Right answer/).closest('p')).toHaveTextContent('c Option drei')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: /Question 2 of 2/ })).toHaveFocus()
    fireEvent.click(screen.getByRole('radio', { name: /Option zwei/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check' })))
    fireEvent.click(screen.getByRole('button', { name: 'See the result' }))
    expect(screen.getByRole('heading', { name: '1 of 2 right' })).toHaveFocus()
    expect(sent()).toEqual([
      ['/en/exams/lid/answer', { given: 'a', question: 1 }],
      ['/en/exams/lid/answer', { given: 'b', question: 2 }],
    ])
  })
})

describeBothDesigns('the player around the cards', () => {
  test('in the player only: how far one is, in the bar, and the actions in the answer bar', async () => {
    replies.push(right)
    const { container } = show({ cards, kind: 'cards' })
    const bar = container.querySelector('.ds-pl-bar')
    expect(bar !== null).toBe(isPlayer())
    if (!bar) {
      expect(screen.queryByRole('progressbar')).toBeNull()
      return
    }
    expect(screen.getByRole('progressbar', { name: 'Card 1 of 2' })).toHaveAttribute('aria-valuenow', '1')
    expect(container.querySelector('.ds-pl-answerbar')).toContainElement(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(screen.getByRole('radio', { name: /Option zwei/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check' })))
    const marked = screen.getByRole('radio', { name: /Option zwei/ })
    expect(marked).toBeDisabled()
    expect(marked.closest('[data-state]')).toHaveAttribute('data-state', 'given-correct')
  })
})
