import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { ReadingScreen } from './reading-screen'
import type { ReadingAttemptView } from './types'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
/** The server behind `fetch`: what it does with answers, with handing in, and with a word. */
const save = vi.fn()
const finish = vi.fn()
const wordMeaning = vi.fn()
/** A request nobody ever answers. The page can only give it up. */
const hangs = () => new Promise<never>(() => {})
async function server(url: string, init: RequestInit = {}) {
  const word = /^\/(?:en|bn)\/exam\/practise\/reading\/words\/(.+)$/.exec(url)
  const attempt = /^\/(?:en|bn)\/exam\/practise\/reading\/attempt\/(\d+)\/answers$/.exec(url)
  if (!word && !attempt) throw new Error(`asked for ${url}`)
  const { answers, end } = word ? {} as Record<string, never> : JSON.parse(String(init.body))
  const work: Promise<unknown> = word ? wordMeaning(word[1]) : end ? finish(Number(attempt![1]), answers) : save(Number(attempt![1]), answers)
  const givenUp = new Promise<never>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('given up', 'AbortError'))))
  const reply = await Promise.race([work, givenUp])
  return reply instanceof Response ? reply : Response.json(reply)
}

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
  isWhole: true,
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

const resultOf = (attempt: Finished) => ({ kind: 'result', result: { attempt, nextTaskId: 9 } })
const noConnection = () => Promise.reject(new TypeError('Failed to fetch'))

/** A server that keeps what it is sent. */
function keeping(msLeft: null | number = null, kept: object = {}) {
  save.mockImplementation(async (_id: number, changes: object) => {
    kept = { ...kept, ...changes }
    return { answers: kept, kind: 'open', msLeft }
  })
}

beforeEach(() => {
  vi.useRealTimers()
  vi.stubGlobal('fetch', vi.fn(server))
  // jsdom lays nothing out.
  vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} })
  finish.mockReset().mockResolvedValue(resultOf(finishedLetter))
  refresh.mockReset()
  save.mockReset()
  wordMeaning.mockReset()
  keeping()
})

describe('answering a reading task (#139)', () => {
  test('each answer is saved as it is given, and checking sends the attempt', async () => {
    render(ui(letter))
    fireEvent.click(within(screen.getByRole('group', { name: /warmes Wasser/ })).getByRole('radio', { name: 'richtig' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 0: 'richtig' }))
    fireEvent.click(screen.getByRole('radio', { name: /Öffnen lassen/ }))
    await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 1: 'b' }))
    expect(screen.getByText('2 of 2 answered')).toBeVisible()
    expect(screen.queryByRole('timer')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    await waitFor(() => expect(finish).toHaveBeenCalledWith(11, {}))
  })

  test('with items left empty it asks before checking', async () => {
    render(ui(letter))
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    // The focus goes to the question, which a screen reader says then, and back.
    expect(screen.getByText('2 questions have no answer. Check anyway?')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'No, go on' }))
    expect(screen.getByRole('button', { name: 'Check answers' })).toHaveFocus()
    expect(finish).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, check' }))
    await waitFor(() => expect(finish).toHaveBeenCalledTimes(1))
  })

  test('a situation gets an ad from a list, with "no ad fits"', async () => {
    render(ui(ads))
    const list = screen.getByRole('combobox', { name: /Herr Sander singt gern/ })
    expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['Choose …', 'a: Chor Klangfarben', 'b: Umzug Blitz', 'x: no ad fits'])
    fireEvent.change(list, { target: { value: 'a' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 0: 'a' }))
    fireEvent.change(list, { target: { value: '' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 0: null }))
  })

  test('that one person has no ad is only said while everybody is asked for', () => {
    const { unmount } = render(ui(ads))
    expect(screen.getByText(/for one person there is none/)).toBeVisible()
    unmount()
    render(ui({ ...ads, isWhole: false, items: [ads.items[1]], repetition: true }))
    expect(screen.getByText('Which ad fits which person? No ad fits twice.')).toBeVisible()
    expect(screen.queryByText(/there is none/)).toBeNull()
  })

  test('a gap is a list in the middle of the letter', async () => {
    render(ui(gaps))
    const gap = screen.getByRole('combobox', { name: 'Gap 2' })
    expect(within(gap).getAllByRole('option').slice(1).map((option) => option.textContent)).toEqual(['weil', 'obwohl', 'damit'])
    fireEvent.change(gap, { target: { value: 'b' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 1: 'b' }))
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
    save.mockImplementation(noConnection)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText(/Not saved yet/)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'richtig' })).toBeChecked()

    keeping()
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(save).toHaveBeenLastCalledWith(11, { 0: 'richtig' })
    expect(screen.queryByText(/Not saved yet/)).toBeNull()
  })

  test.each([
    ['is told so', () => Promise.resolve({ kind: 'signed-out' })],
    ['a site for members only leads to the sign-in page', () => Promise.resolve(Object.defineProperty(new Response(null), 'type', { value: 'opaqueredirect' }))],
  ])('when the session has ended, it offers signing in, keeps the answers and then goes on by itself: %s', async (_how, refuse) => {
    vi.useFakeTimers()
    render(ui(letter))
    await act(() => vi.advanceTimersByTimeAsync(0))
    save.mockImplementation(refuse)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('alert')).toHaveTextContent(/Your answers stay on this page/)
    expect(screen.getByRole('radio', { name: 'richtig' })).toBeChecked()

    keeping()
    await act(() => vi.advanceTimersByTimeAsync(4000))
    expect(save).toHaveBeenLastCalledWith(11, { 0: 'richtig' })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Your answers are saved.')).toBeVisible()
  })

  test.each([
    ['switched-off', /switched off for your account/],
    ['gone', /is not there any more/],
  ])('when it is refused (%s), the page says so and keeps the answers, also when checking', async (kind, text) => {
    keeping(null, { 1: 'b' })
    render(ui({ ...letter, answers: { 1: 'b' } }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    save.mockResolvedValue({ kind })
    finish.mockResolvedValue({ kind })
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    expect(await screen.findByText(text)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    await waitFor(() => expect(finish).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Check answers' })).toBeEnabled()
    expect(screen.getByText(text)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'richtig' })).toBeChecked()
  })

  test('a request that hangs is given up after ten seconds, and sent again', async () => {
    vi.useFakeTimers()
    render(ui(letter))
    await act(() => vi.advanceTimersByTimeAsync(0))
    save.mockImplementation(hangs)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await act(() => vi.advanceTimersByTimeAsync(9000))
    expect(screen.getByText('Saving…')).toBeVisible()
    await act(() => vi.advanceTimersByTimeAsync(1500))
    expect(screen.getByText(/Not saved yet/)).toBeVisible()
    keeping()
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(save).toHaveBeenLastCalledWith(11, { 0: 'richtig' })
    expect(screen.getByText('Your answers are saved.')).toBeVisible()
  })

  test('back online, a request that hangs is given up at once', async () => {
    render(ui(letter))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    save.mockImplementationOnce(hangs)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3))
    expect(save).toHaveBeenLastCalledWith(11, { 0: 'richtig' })
    expect(await screen.findByText('Your answers are saved.')).toBeVisible()
  })

  test('checking does not wait for an answer that hangs, and takes it along', async () => {
    keeping(null, { 1: 'b' })
    render(ui({ ...letter, answers: { 1: 'b' } }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    save.mockImplementation(hangs)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
    expect(await screen.findByRole('heading', { name: '1 of 2 right' })).toHaveFocus()
    expect(finish).toHaveBeenCalledExactlyOnceWith(11, { 0: 'richtig' })
  })

  test('an older answer that arrives late does not replace the newer one', async () => {
    vi.useFakeTimers()
    render(ui(letter))
    await act(() => vi.advanceTimersByTimeAsync(0))
    save.mockImplementation(hangs)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await act(() => vi.advanceTimersByTimeAsync(10_500))
    keeping()
    fireEvent.click(screen.getByRole('radio', { name: 'falsch' }))
    await act(() => vi.advanceTimersByTimeAsync(3500))
    // The one that was given up gets to the server after all.
    await save(11, { 0: 'richtig' })
    fireEvent(window, new Event('online'))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(save).toHaveBeenLastCalledWith(11, { 0: 'falsch' })
    expect(screen.getByRole('radio', { name: 'falsch' })).toBeChecked()
  })

  test('a word of the text shows its meaning', async () => {
    wordMeaning.mockResolvedValue({ article: null, headword: 'kalt', slug: 'kalt', support: { bangla: null, english: 'cold' } })
    render(ui(letter))
    fireEvent.click(screen.getByRole('button', { name: 'kalt' }))
    const panel = await screen.findByRole('region', { name: 'Meaning' })
    expect(panel).toHaveFocus()
    expect(wordMeaning).toHaveBeenCalledWith('kalt')
    await waitFor(() => expect(within(panel).getByText('cold')).toBeVisible())
    expect(within(panel).getByRole('link', { name: /Word page/ })).toHaveAttribute('href', '/words/kalt')
    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region', { name: 'Meaning' })).toBeNull()
    expect(screen.getByRole('button', { name: 'kalt' })).toHaveFocus()
  })

  test('Escape closes the meaning and leads back to the word', async () => {
    wordMeaning.mockResolvedValue(null)
    render(ui(letter))
    const word = screen.getByRole('button', { name: 'kalt' })
    fireEvent.keyDown(word, { key: 'Enter' })
    expect(await screen.findByText(/could not be loaded/)).toBeVisible()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Meaning' })).toBeNull()
    expect(word).toHaveFocus()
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
    save.mockImplementation(noConnection)
    fireEvent.click(screen.getByRole('radio', { name: 'falsch' }))
    await act(() => vi.advanceTimersByTimeAsync(9500))
    expect(finish).toHaveBeenCalledTimes(1)
    expect(finish).toHaveBeenCalledWith(11, { 0: 'falsch' })
  })

  test('without a connection at the end it tries again until it is handed in', async () => {
    vi.useFakeTimers()
    keeping(2000)
    finish.mockImplementationOnce(noConnection)
    render(ui({ ...exam, msLeft: 2000 }))
    await act(() => vi.advanceTimersByTimeAsync(2500))
    expect(screen.getByRole('alert')).toHaveTextContent(/Time is up/)
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(finish).toHaveBeenCalledTimes(2)
  })

  const answered: Finished = { ...finishedLetter, answers: {}, checked: { ...finishedLetter.checked, 0: { ...finishedLetter.checked[0], given: null } }, mode: 'exam', timeUp: true }

  test('answers that did not arrive in time: nothing promises to send them, and the result says which do not count', async () => {
    vi.useFakeTimers()
    keeping(10_000)
    render(ui({ ...exam, msLeft: 10_000 }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    save.mockImplementation(noConnection)
    finish.mockImplementation(noConnection)
    fireEvent.click(screen.getByRole('radio', { name: 'falsch' }))
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(screen.getByRole('alert')).toHaveTextContent('Time is up. Your answers are being handed in…')
    await act(() => vi.advanceTimersByTimeAsync(6000))
    expect(screen.getByRole('alert')).toHaveTextContent('Time is up. 1 answer did not arrive in time and does not count. The result comes as soon as there is a connection.')
    expect(screen.queryByText(/Not saved yet|tries again/)).toBeNull()

    finish.mockResolvedValue(resultOf({ ...answered, answers: {} }))
    await act(() => vi.advanceTimersByTimeAsync(4000))
    expect(screen.getByText('1 of your answers did not arrive in time and does not count.')).toBeVisible()
    const [first, second] = screen.getAllByRole('article')
    expect(within(first).getByText(/Not counted/).parentElement).toHaveTextContent('falsch')
    expect(within(second).queryByText(/Not counted/)).toBeNull()
  })

  test('answers that arrived with the end count, and nothing is said', async () => {
    vi.useFakeTimers()
    keeping(2000)
    render(ui({ ...exam, msLeft: 2000 }))
    await act(() => vi.advanceTimersByTimeAsync(500))
    save.mockImplementation(hangs)
    fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
    await act(() => vi.advanceTimersByTimeAsync(2500))
    expect(screen.getByRole('heading', { name: '1 of 2 right' })).toBeVisible()
    expect(screen.queryByText(/not count/i)).toBeNull()
  })

  test('handed in from another window, the page gets the result', async () => {
    render(ui(exam))
    save.mockResolvedValue({ kind: 'finished' })
    fireEvent.click(screen.getByRole('radio', { name: 'falsch' }))
    expect(await screen.findByRole('heading', { name: '1 of 2 right' })).toBeVisible()
    // What was given here last is not in it.
    expect(screen.getByText(/1 of your answers did not arrive in time/)).toBeVisible()
  })

  test('begun under exam conditions in another window, the page follows', async () => {
    keeping(200_000)
    render(ui(letter))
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
