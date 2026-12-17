import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { SESSION_ENDED } from '@/lib/private-installation/session-ended'
import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { SavedAnswers } from '../item-tasks/types'
import { ReadingScreen } from './reading-screen'
import type { ReadingAttemptView } from './types'

const { finishReading, refresh, saveReadingAnswers, wordMeaning } = vi.hoisted(() => ({
  finishReading: vi.fn(),
  refresh: vi.fn(),
  saveReadingAnswers: vi.fn(),
  wordMeaning: vi.fn(),
}))
vi.mock('./actions', () => ({ finishReading, saveReadingAnswers, wordMeaning }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))
vi.mock('@/features/i18n/support-mode-provider', () => ({ useSupportMode: () => ({ supportMode: 'en' }) }))

type Open = Extract<ReadingAttemptView, { kind: 'open' }>
type Finished = Extract<ReadingAttemptView, { kind: 'finished' }>

const letter: Open = {
  answers: {},
  id: 11,
  items: [
    { index: 0, number: 1, options: [], prompt: 'Es gibt kein warmes Wasser.', type: 'true-false' },
    { index: 1, number: 2, options: ['Anrufen.', 'Öffnen lassen.', 'Bezahlen.'], prompt: 'Was sollen die Mieter machen?', type: 'choice' },
  ],
  kind: 'open',
  mode: 'practice',
  msLeft: null,
  part: 'lesen-3',
  repetition: false,
  situation: null,
  task: 5,
  texts: [{ heading: 'Heizung', pieces: [{ text: 'Die Wohnung ist ' }, { text: 'kalt', word: { headword: 'kalt', slug: 'kalt' } }, { text: ', ' }, { text: 'warmes', word: { headword: 'warm', slug: 'warm' } }, { text: ' Wasser gibt es.' }] }],
}
const ads: Open = {
  ...letter,
  items: [{ index: 0, number: 1, options: [], prompt: 'Herr Sander singt gern.', type: 'match' }, { index: 1, number: 2, options: [], prompt: 'Frau Yilmaz sucht eine Werkstatt.', type: 'match' }],
  part: 'lesen-2',
  texts: [{ heading: 'Chor Klangfarben', pieces: [{ text: 'Wir singen.' }] }, { heading: 'Umzug Blitz', pieces: [{ text: 'Wir tragen.' }] }],
}
const gaps: Open = {
  ...letter,
  items: [{ index: 0, number: 1, options: ['geehrte', 'liebe', 'geehrten'], prompt: null, type: 'choice' }, { index: 1, number: 2, options: ['weil', 'obwohl', 'damit'], prompt: null, type: 'choice' }],
  part: 'lesen-5',
  texts: [{ heading: 'Reklamation', pieces: [{ text: 'Sehr ' }, { gap: 1, text: '' }, { text: ' Damen, sie geht nicht, ' }, { gap: 2, text: '' }, { text: ' sie neu ist.' }] }],
}
const finishedLetter: Finished = {
  ...letter,
  answers: { 0: 'richtig', 1: 'b' },
  checked: {
    0: { explanation: { english: 'Only the heating is off.', german: 'Nur die Heizung geht nicht.' }, given: 'richtig', isRight: false, right: 'falsch' },
    1: { explanation: { english: 'They must get in.', german: 'Sie müssen hinein.' }, given: 'b', isRight: true, right: 'b' },
  },
  kind: 'finished',
  texts: [{ heading: 'Heizung', pieces: [{ text: 'Kalt, ' }, { proves: [1], text: 'warmes Wasser gibt es' }, { text: '.' }] }],
  timeUp: false,
}

const ui = (attempt: ReadingAttemptView, locale: 'bn' | 'en' = 'en') => (
  <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
    <ReadingScreen attempt={attempt} nextTaskId={9} />
  </NextIntlClientProvider>
)

/** A server that keeps what it is sent. */
function keeping(msLeft: null | number = null) {
  let kept = {}
  saveReadingAnswers.mockImplementation(async (_id: number, changes: object): Promise<SavedAnswers> => {
    kept = { ...kept, ...changes }
    return { answers: kept, kind: 'open', msLeft }
  })
}

beforeEach(() => {
  vi.useRealTimers()
  finishReading.mockReset().mockResolvedValue(true)
  refresh.mockReset()
  saveReadingAnswers.mockReset()
  wordMeaning.mockReset()
  keeping()
})

describe('answering a reading task (#139)', () => {
  test('each answer is saved as it is given, and checking sends the attempt', async () => {
    render(ui(letter))
    fireEvent.click(within(screen.getByRole('group', { name: /warmes Wasser/ })).getByRole('radio', { name: 'richtig' }))
    await waitFor(() => expect(saveReadingAnswers).toHaveBeenCalledWith(11, { 0: 'richtig' }))
    fireEvent.click(screen.getByRole('radio', { name: /Öffnen lassen/ }))
    await waitFor(() => expect(saveReadingAnswers).toHaveBeenCalledWith(11, { 1: 'b' }))
    expect(screen.getByText('2 of 2 answered')).toBeVisible()
    expect(screen.queryByRole('timer')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    await waitFor(() => expect(finishReading).toHaveBeenCalledWith(11, {}))
  })

  test('with items left empty it asks before checking', async () => {
    render(ui(letter))
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    expect(screen.getByText('2 questions have no answer. Check anyway?')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'No, go on' }))
    expect(finishReading).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, check' }))
    await waitFor(() => expect(finishReading).toHaveBeenCalledTimes(1))
  })

  test('a situation gets an ad from a list, with "no ad fits"', async () => {
    render(ui(ads))
    const list = screen.getByRole('combobox', { name: /Herr Sander singt gern/ })
    expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['Choose …', 'a: Chor Klangfarben', 'b: Umzug Blitz', 'x: no ad fits'])
    fireEvent.change(list, { target: { value: 'a' } })
    await waitFor(() => expect(saveReadingAnswers).toHaveBeenCalledWith(11, { 0: 'a' }))
    fireEvent.change(list, { target: { value: '' } })
    await waitFor(() => expect(saveReadingAnswers).toHaveBeenCalledWith(11, { 0: null }))
  })

  test('a gap is a list in the middle of the letter', async () => {
    render(ui(gaps))
    const gap = screen.getByRole('combobox', { name: 'Gap 2' })
    expect(within(gap).getAllByRole('option').slice(1).map((option) => option.textContent)).toEqual(['weil', 'obwohl', 'damit'])
    fireEvent.change(gap, { target: { value: 'b' } })
    await waitFor(() => expect(saveReadingAnswers).toHaveBeenCalledWith(11, { 1: 'b' }))
  })

  test('a gap that is not asked again stays open in the letter, without its word', () => {
    render(ui({ ...gaps, items: [gaps.items[1]], repetition: true }))
    expect(screen.queryByRole('combobox', { name: 'Gap 1' })).toBeNull()
    expect(screen.getByText('(1) …')).toBeVisible()
  })

  test('what was answered before is there again', () => {
    render(ui({ ...letter, answers: { 0: 'falsch' } }))
    expect(screen.getByRole('radio', { name: 'falsch' })).toBeChecked()
    expect(screen.getByText('1 of 2 answered')).toBeVisible()
  })

  test('without a connection the answer stays on the page and is sent later', async () => {
    vi.useFakeTimers()
    render(ui(letter))
    await act(() => vi.advanceTimersByTimeAsync(0))
    saveReadingAnswers.mockRejectedValue(new TypeError('Failed to fetch'))
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText(/Not saved yet/)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'richtig' })).toBeChecked()

    keeping()
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(saveReadingAnswers).toHaveBeenLastCalledWith(11, { 0: 'richtig' })
    expect(screen.queryByText(/Not saved yet/)).toBeNull()
  })

  test('when the session has ended, it offers signing in and keeps the answers', async () => {
    render(ui(letter))
    saveReadingAnswers.mockRejectedValue(new Error(SESSION_ENDED))
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    expect(await screen.findByRole('link', { name: /sign in/i })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('radio', { name: 'richtig' })).toBeChecked()
  })

  test('a word of the text shows its meaning', async () => {
    wordMeaning.mockResolvedValue({ article: null, headword: 'kalt', slug: 'kalt', support: { bangla: null, english: 'cold' } })
    render(ui(letter))
    fireEvent.click(screen.getByRole('button', { name: 'kalt' }))
    const panel = await screen.findByRole('region', { name: 'Meaning' })
    await waitFor(() => expect(within(panel).getByText('cold')).toBeVisible())
    expect(within(panel).getByRole('link', { name: /Word page/ })).toHaveAttribute('href', '/words/kalt')
    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region', { name: 'Meaning' })).toBeNull()
    expect(screen.getByRole('button', { name: 'kalt' })).toHaveFocus()
  })

  test('the words of a text are one tab stop, and the arrow keys go from word to word', () => {
    render(ui(letter))
    const [cold, warm] = [screen.getByRole('button', { name: 'kalt' }), screen.getByRole('button', { name: 'warmes' })]
    expect([cold.tabIndex, warm.tabIndex]).toEqual([0, -1])
    cold.focus()
    fireEvent.keyDown(cold, { key: 'ArrowRight' })
    expect(warm).toHaveFocus()
    expect([cold.tabIndex, warm.tabIndex]).toEqual([-1, 0])
  })
})

describe('under exam conditions', () => {
  const exam: Open = { ...letter, mode: 'exam', msLeft: 240_000 }

  test('the clock runs from the time the server says is left', async () => {
    vi.useFakeTimers()
    keeping(200_000)
    render(ui(exam))
    expect(screen.getByRole('timer')).toHaveTextContent('4:00')
    // The page may come from the browser's memory: the server knows better.
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(screen.getByRole('timer')).toHaveTextContent('3:19')
    expect(screen.getByRole('button', { name: 'Hand in' })).toBeVisible()
  })

  test('at the end it is handed in by itself, with an answer that is not saved yet', async () => {
    vi.useFakeTimers()
    keeping(10_000)
    render(ui({ ...exam, msLeft: 10_000 }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    saveReadingAnswers.mockRejectedValue(new TypeError('Failed to fetch'))
    fireEvent.click(screen.getByRole('radio', { name: 'falsch' }))
    await act(() => vi.advanceTimersByTimeAsync(9500))
    expect(finishReading).toHaveBeenCalledTimes(1)
    expect(finishReading).toHaveBeenCalledWith(11, { 0: 'falsch' })
  })

  test('without a connection at the end it tries again until it is handed in', async () => {
    vi.useFakeTimers()
    keeping(2000)
    finishReading.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(ui({ ...exam, msLeft: 2000 }))
    await act(() => vi.advanceTimersByTimeAsync(2500))
    expect(screen.getByRole('alert')).toHaveTextContent(/Time is up/)
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(finishReading).toHaveBeenCalledTimes(2)
  })

  test('handed in from another window, the page gets the result', async () => {
    render(ui(exam))
    saveReadingAnswers.mockResolvedValue({ kind: 'finished' })
    fireEvent.click(screen.getByRole('radio', { name: 'falsch' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})

describe('after checking', () => {
  test('each item says whether it is right, with the right answer and the explanation in both languages', () => {
    render(ui(finishedLetter))
    expect(screen.getByRole('heading', { name: '1 of 2 right' })).toBeVisible()
    const [first, second] = screen.getAllByRole('article')
    expect(within(first).getByText('Not right')).toBeVisible()
    expect(within(first).getByText(/Your answer/).parentElement).toHaveTextContent('richtig')
    expect(within(first).getByText(/Right answer/).parentElement).toHaveTextContent('falsch')
    expect(within(first).getByText('Nur die Heizung geht nicht.')).toHaveAttribute('lang', 'de')
    expect(within(first).getByText('Only the heating is off.')).toHaveAttribute('lang', 'en')
    expect(within(second).getByText('Right')).toBeVisible()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByRole('link', { name: 'Next task' })).toHaveAttribute('href', '/exam/practise/reading/9')
  })

  test('it says when the wrong ones come back, if there are any', () => {
    const { unmount } = render(ui(finishedLetter))
    expect(screen.getByText(/comes back under Practise in a few days/)).toBeVisible()
    unmount()
    render(ui({ ...finishedLetter, checked: { 0: { ...finishedLetter.checked[0], isRight: true }, 1: finishedLetter.checked[1] } }))
    expect(screen.queryByText(/comes back/)).toBeNull()
  })

  test('the passage that proves an answer is marked, and an item leads to it', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    render(ui(finishedLetter))
    const [first, second] = screen.getAllByRole('article')
    expect(within(second).queryByRole('button', { name: /Show in the text/ })).toBeNull()
    fireEvent.click(within(first).getByRole('button', { name: /Show in the text/ }))
    const passage = screen.getByText('warmes Wasser gibt es')
    expect(passage.closest('mark')).toHaveFocus()
    expect(scrollIntoView).toHaveBeenCalled()
  })

  test('the result is announced when it comes, but not when an old one is opened', () => {
    const { rerender } = render(ui(letter))
    rerender(ui(finishedLetter))
    expect(screen.getByRole('heading', { name: '1 of 2 right' })).toHaveFocus()
  })

  test('a letter with gaps shows the right words in their places', () => {
    const explanation = { english: 'So.', german: 'So.' }
    render(
      ui({
        ...gaps,
        checked: { 0: { explanation, given: 'b', isRight: false, right: 'a' }, 1: { explanation, given: 'b', isRight: true, right: 'b' } },
        kind: 'finished',
        timeUp: true,
      }),
    )
    expect(screen.getByText('Time was up, so your answers were handed in.')).toBeVisible()
    expect(screen.getByText(/Sehr/).closest('div')).toHaveTextContent('Sehr (1) geehrte Damen, sie geht nicht, (2) obwohl sie neu ist.')
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

test('the screen is there in Bangla, the task stays German', () => {
  render(ui(ads, 'bn'))
  expect(screen.getByRole('button', { name: 'উত্তর যাচাই করুন' })).toBeVisible()
  expect(screen.getByRole('combobox', { name: /Herr Sander singt gern/ })).toBeVisible()
})
