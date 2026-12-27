import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { ReadingScreen } from './reading-screen'
import { ReadingPlayer } from './reading-player'
import type { ReadingAttemptView } from './types'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
/**
 * The server behind `fetch`. What it has is in `kept`: for each item the answer given last, however late others arrive.
 * `save` and `finish` see the answers and can answer something else, or not at all.
 */
const save = vi.fn()
const finish = vi.fn()
const wordMeaning = vi.fn()
let kept: { answeredAt: Record<string, number>; answers: Record<string, null | string>; msLeft: null | number }
/** How far the server's clock is ahead of this device's. */
let ahead = 0
type Sent = Record<string, { answer: null | string; at: number }>
/** What was sent with each request, as it was sent. */
let sent: Sent[]

function arrive(changes: Sent) {
  for (const [item, { answer, at }] of Object.entries(changes)) {
    if (at < (kept.answeredAt[item] ?? 0)) continue
    kept.answers[item] = answer
    kept.answeredAt[item] = at
  }
}
/** Somebody answers on another device, now. */
const elsewhere = (answers: Record<string, null | string>) => arrive(changed(answers, Date.now() + ahead))
const changed = (answers: Record<string, null | string>, at: number): Sent => Object.fromEntries(Object.entries(answers).map(([item, answer]) => [item, { answer, at }]))

/** A request nobody ever answers. The page can only give it up. */
const hangs = () => new Promise<never>(() => {})
async function server(url: string, init: RequestInit = {}) {
  const word = /^\/(?:en|bn)\/exams\/dtz-b1\/practise\/reading\/words\/(.+)$/.exec(url)
  const attempt = /^\/(?:en|bn)\/exams\/dtz-b1\/practise\/reading\/attempt\/(\d+)\/answers$/.exec(url)
  if (!word && !attempt) throw new Error(`asked for ${url}`)
  const work = async (): Promise<unknown> => {
    if (word) return wordMeaning(word[1])
    const { answers, end } = JSON.parse(String(init.body)) as { answers: Sent; end: boolean }
    sent.push(answers)
    const plain = Object.fromEntries(Object.entries(answers).map(([item, { answer }]) => [item, answer]))
    if (end) return finish(Number(attempt![1]), plain)
    const other: unknown = await save(Number(attempt![1]), plain)
    if (other !== undefined) return other
    arrive(answers)
    return { ...structuredClone(kept), kind: 'open', now: Date.now() + ahead }
  }
  const givenUp = new Promise<never>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('given up', 'AbortError'))))
  const reply = await Promise.race([work(), givenUp])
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
  answeredAt: {},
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
    0: { explanation: { english: 'Only the heating is off.', german: 'Nur die Heizung geht nicht.' }, given: 'richtig', isRight: false, right: 'falsch', topic: { name: 'Nebensätze', slug: 'nebensaetze' } },
    1: { explanation: { english: 'They must get in.', german: 'Sie müssen hinein.' }, given: 'b', isRight: true, right: 'b', topic: null },
  },
  kind: 'finished',
  texts: [{ heading: 'Heizung', pieces: [{ text: 'Kalt, ' }, { proves: [1], text: 'warmes Wasser gibt es' }, { text: '.' }] }],
  timeUp: false,
}

const ui = (attempt: ReadingAttemptView, locale: 'bn' | 'en' = 'en') => (
  <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
    <Screen attempt={attempt} nextTaskId={9} />
  </NextIntlClientProvider>
)

const resultOf = (attempt: Finished) => ({ kind: 'result', result: { attempt, nextTaskId: 9 } })
const noConnection = () => Promise.reject(new TypeError('Failed to fetch'))

/** A server that keeps what it is sent, and has these answers already. */
function keeping(msLeft: null | number = null, answers: Record<string, null | string> = kept.answers) {
  kept = { answeredAt: { ...Object.fromEntries(Object.keys(answers).map((item) => [item, 1])), ...kept.answeredAt }, answers: { ...answers }, msLeft }
  save.mockReset().mockResolvedValue(undefined)
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const choose = (name: RegExp | string) => fireEvent.click(screen.getByRole('radio', { name }))

// A match item is a list in today's design, and letter keys in the new one.
const matchField = (prompt: RegExp) => (isNew ? screen.getByRole('group', { name: prompt }) : screen.getByRole('combobox', { name: prompt }))
function give(prompt: RegExp, letter: string) {
  const field = matchField(prompt)
  if (!isNew) return fireEvent.change(field, { target: { value: letter } })
  if (letter) return fireEvent.click(within(field).getByRole('radio', { name: new RegExp(`^${letter} `) }))
  return fireEvent.click(within(field).getByRole('button', { name: 'Clear answer' }))
}
function expectEmpty(prompt: RegExp) {
  if (!isNew) return expect(matchField(prompt)).toHaveValue('')
  for (const radio of within(matchField(prompt)).getAllByRole('radio')) expect(radio).not.toBeChecked()
}
/** The answer keys, without the switch between text and questions of the new design. */
const answerKeys = () => screen.queryAllByRole('radio').filter((radio) => !radio.closest('.ds-pl-switch'))
const SAVED = /^(Your answers are saved\.|Saved)$/
const SAVING = /^Saving…?$/
/** What is on the screen, not what is only read out. */
const SEEN = { ignore: '.ds-sr-only, script, style' }

beforeEach(() => {
  vi.useRealTimers()
  vi.stubGlobal('fetch', vi.fn(server))
  // jsdom lays nothing out.
  vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} })
  finish.mockReset().mockResolvedValue(resultOf(finishedLetter))
  refresh.mockReset()
  wordMeaning.mockReset()
  ahead = 0
  sent = []
  kept = { answeredAt: {}, answers: {}, msLeft: null }
  keeping()
})

/** The same attempt, in today's design and in the new one (#177): the same answers, saves, timing and results. */
let Screen = ReadingScreen
let isNew = false
describe.each([['today', ReadingScreen], ['the new design', ReadingPlayer]] as const)('%s', (design, screenOfDesign) => {
  beforeEach(() => {
    Screen = screenOfDesign
    isNew = design === 'the new design'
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

    test('answering the missing item while it asks leaves the focus there, and the question goes', async () => {
      keeping(null, { 1: 'b' })
      render(ui({ ...letter, answers: { 1: 'b' } }))
      fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
      expect(screen.getByText('1 question has no answer. Check anyway?')).toHaveFocus()
      const radio = screen.getByRole('radio', { name: 'richtig' })
      radio.focus()
      fireEvent.click(radio)
      expect(screen.getByRole('button', { name: 'Check answers' })).toBeVisible()
      expect(radio).toHaveFocus()
      await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 0: 'richtig' }))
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
      const list = matchField(/Herr Sander singt gern/)
      if (isNew) expect(within(list).getAllByRole('radio').map((key) => key.getAttribute('aria-label'))).toEqual(['a Chor Klangfarben', 'b Umzug Blitz', 'x no ad fits'])
      else expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['Choose …', 'a: Chor Klangfarben', 'b: Umzug Blitz', 'x: no ad fits'])
      give(/Herr Sander singt gern/, 'a')
      await waitFor(() => expect(save).toHaveBeenCalledWith(11, { 0: 'a' }))
      give(/Herr Sander singt gern/, '')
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
      expect(screen.getByText(SAVED, SEEN)).toBeVisible()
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
      expect(screen.getByText(SAVING, SEEN)).toBeVisible()
      await act(() => vi.advanceTimersByTimeAsync(1500))
      expect(screen.getByText(/Not saved yet/)).toBeVisible()
      keeping()
      await act(() => vi.advanceTimersByTimeAsync(3000))
      expect(save).toHaveBeenLastCalledWith(11, { 0: 'richtig' })
      expect(screen.getByText(SAVED, SEEN)).toBeVisible()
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
      expect(await screen.findByText(SAVED, SEEN)).toBeVisible()
    })

    test('checking does not wait for an answer that hangs, and takes it along', async () => {
      keeping(null, { 1: 'b' })
      render(ui({ ...letter, answers: { 1: 'b' } }))
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      save.mockImplementation(hangs)
      fireEvent.click(screen.getByRole('radio', { name: 'richtig' }))
      fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
      const heading = await screen.findByRole('heading', { name: '1 of 2 right' })
      // It takes the focus just after it appears.
      await waitFor(() => expect(heading).toHaveFocus())
      expect(finish).toHaveBeenCalledExactlyOnceWith(11, { 0: 'richtig' })
    })

    test('an older answer that arrives late does not replace the newer one, and the page knows', async () => {
      vi.useFakeTimers()
      render(ui(letter))
      await pass(0)
      save.mockImplementation(hangs)
      choose('richtig')
      await pass(10_500)
      const late = sent.at(-1)!
      keeping()
      choose('falsch')
      await pass(3500)
      const requests = save.mock.calls.length
      arrive(late)
      expect(kept.answers).toEqual({ 0: 'falsch' })
      fireEvent(window, new Event('online'))
      await pass(10_000)
      expect(screen.getByRole('radio', { name: 'falsch' })).toBeChecked()
      expect(save.mock.calls.slice(requests)).toEqual([[11, {}]])
    })

    test('emptied while the answer still hangs: it is empty in the end, whatever arrives when', async () => {
      vi.useFakeTimers()
      render(ui(ads))
      await pass(0)
      save.mockImplementation(hangs)
      give(/Herr Sander/, 'a')
      await pass(1000)
      const late = sent.at(-1)!
      give(/Herr Sander/, '')
      await pass(9500)
      // The one that was given up arrives, and after that the empty one.
      arrive(late)
      keeping()
      await pass(3500)
      expect(kept.answers).toEqual({ 0: null })
      arrive(late)
      fireEvent(window, new Event('online'))
      await pass(100)
      expect(kept.answers).toEqual({ 0: null })
      expectEmpty(/Herr Sander/)
      expect(screen.getByText(SAVED, SEEN)).toBeVisible()
    })

    test('when a save hangs and then checking fails, the answer is still sent, without another tap', async () => {
      vi.useFakeTimers()
      keeping(null, { 1: 'b' })
      render(ui({ ...letter, answers: { 1: 'b' } }))
      await pass(0)
      save.mockImplementation(hangs)
      finish.mockImplementation(noConnection)
      choose('richtig')
      await pass(1000)
      fireEvent.click(screen.getByRole('button', { name: 'Check answers' }))
      await pass(100)
      expect(screen.getByText('That did not work. Please try again.')).toBeVisible()
      expect(screen.getByText(/Not saved yet/)).toBeVisible()
      expect(screen.queryByText(SAVING, SEEN)).toBeNull()
      keeping()
      await pass(3000)
      expect(kept.answers).toEqual({ 0: 'richtig', 1: 'b' })
      expect(screen.getByText(SAVED, SEEN)).toBeVisible()
      expect(finish).toHaveBeenCalledTimes(1)
    })

    test('phone and laptop: what was given last stays, and an old window never sends again what is confirmed', async () => {
      vi.useFakeTimers()
      render(ui(letter))
      await pass(0)
      choose('richtig')
      await pass(1000)
      elsewhere({ 0: 'falsch', 1: 'c' })
      fireEvent(document, new Event('visibilitychange'))
      await pass(100)
      expect(save).toHaveBeenLastCalledWith(11, {})
      expect(screen.getByRole('radio', { name: 'falsch' })).toBeChecked()
      expect(screen.getByRole('radio', { name: /^c / })).toBeChecked()
      // Here nobody knew of the next one; but what is chosen here now is the newest.
      elsewhere({ 1: 'a' })
      await pass(1000)
      choose(/^b /)
      await pass(100)
      expect(save).toHaveBeenLastCalledWith(11, { 1: 'b' })
      expect(kept.answers).toEqual({ 0: 'falsch', 1: 'b' })
    })

    test('an answer from before a newer one on the other device is not sent for ever', async () => {
      vi.useFakeTimers()
      render(ui(letter))
      await pass(0)
      save.mockImplementation(noConnection)
      choose('richtig')
      await pass(1000)
      elsewhere({ 0: 'falsch' })
      keeping()
      await pass(3000)
      expect(kept.answers).toEqual({ 0: 'falsch' })
      expect(screen.getByRole('radio', { name: 'falsch' })).toBeChecked()
      expect(screen.getByText(SAVED, SEEN)).toBeVisible()
      const requests = save.mock.calls.length
      await pass(20_000)
      expect(save).toHaveBeenCalledTimes(requests)
    })

    test.each([['slow', 3_600_000], ['fast', -3_600_000]])('a device whose clock is an hour %s gives its answers the time of the server', async (_how, hour) => {
      vi.useFakeTimers()
      ahead = hour
      render(ui(letter))
      await pass(100)
      elsewhere({ 0: 'falsch' })
      await pass(1000)
      choose('richtig')
      await pass(100)
      expect(kept.answers).toEqual({ 0: 'richtig' })
      expect(Math.abs(sent.at(-1)![0].at - Date.now() - hour)).toBeLessThan(1000)
    })

    test('an answer the server drops is not called saved, and sent again with a pause', async () => {
      vi.useFakeTimers()
      render(ui(letter))
      await pass(0)
      save.mockImplementation(async () => ({ ...structuredClone(kept), kind: 'open', now: Date.now() }))
      choose('richtig')
      await pass(100)
      expect(screen.getByText(/Not saved yet/)).toBeVisible()
      expect(screen.getByRole('radio', { name: 'richtig' })).toBeChecked()
      await pass(9000)
      expect(save.mock.calls.length).toBeLessThanOrEqual(5)
      keeping()
      await pass(3000)
      expect(screen.getByText(SAVED, SEEN)).toBeVisible()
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
      for (const radio of answerKeys()) expect(radio).toBeDisabled()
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
      // Nobody knows yet.
      expect(screen.getByRole('alert')).toHaveTextContent('Time is up. The result comes as soon as there is a connection.1 answer may not have arrived in time.')
      expect(screen.queryByText(/Not saved yet|tries again|not count/)).toBeNull()

      finish.mockResolvedValue(resultOf({ ...answered, answers: {} }))
      await act(() => vi.advanceTimersByTimeAsync(4000))
      expect(screen.getByText('1 of your answers did not arrive in time and does not count.')).toBeVisible()
      const [first, second] = screen.getAllByRole('article')
      expect(within(first).getByText(/Not counted/).parentElement).toHaveTextContent('falsch')
      expect(within(second).queryByText(/Not counted/)).toBeNull()
    })

    test.each([
      ['signed-out', 'Time is up, and you are not signed in any more. Sign in again in another tab, then the result comes here.'],
      ['switched-off', 'Time is up, and exam practice is switched off for your account. The result comes once it is switched on again.'],
      ['gone', 'Time is up, and this task is not there any more for the account you are signed in with.'],
    ])('after the end nothing promises to send, also when it is refused: %s', async (kind, text) => {
      vi.useFakeTimers()
      keeping(10_000)
      render(ui({ ...exam, msLeft: 10_000 }))
      await pass(1000)
      save.mockResolvedValue({ kind })
      finish.mockResolvedValue({ kind })
      choose('falsch')
      await pass(100)
      expect(screen.getByRole('alert')).toHaveTextContent(/Your answers stay on this page/)
      await pass(17_000)
      expect(screen.getByRole('alert')).toHaveTextContent(`${text}1 answer may not have arrived in time.`)
      expect(screen.queryByText(/are sent|go on here|stay on this page|handed in/)).toBeNull()
      expect(screen.queryAllByRole('link', { name: /sign in/i })).toHaveLength(kind === 'signed-out' ? 1 : 0)

      finish.mockResolvedValue(resultOf({ ...answered, answers: {} }))
      await pass(4000)
      expect(screen.getByText('1 of your answers did not arrive in time and does not count.')).toBeVisible()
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
      // What was given here last is not in it; the time had nothing to do with that.
      expect(screen.getByText('1 of your answers did not arrive before the task was finished and does not count.')).toBeVisible()
    })

    test('an answer that a newer one from another device replaced is not called late', async () => {
      render(ui(exam))
      await waitFor(() => expect(save).toHaveBeenCalled())
      save.mockResolvedValue({ kind: 'finished' })
      finish.mockResolvedValue(resultOf({ ...finishedLetter, answeredAt: { 0: Date.now() + 60_000 } }))
      choose('falsch')
      expect(await screen.findByRole('heading', { name: '1 of 2 right' })).toBeVisible()
      expect(screen.queryByText(/not count/i)).toBeNull()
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
      // The grammar topic of an item, with its exercises (#147).
      expect(within(first).getByRole('link', { name: 'Grammar: Nebensätze' })).toHaveAttribute('href', '/grammar/nebensaetze#exercises')
      expect(within(first).getByText('Nebensätze')).toHaveAttribute('lang', 'de')
      expect(within(second).getByText('Right')).toBeVisible()
      expect(within(second).queryByRole('link')).toBeNull()
      // The new design keeps the keys as they were marked; none of them takes anything.
      for (const radio of answerKeys()) expect(radio).toBeDisabled()
      expect(screen.getByRole('link', { name: 'Next task' })).toHaveAttribute('href', '/exams/dtz-b1/practise/reading/9')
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
          checked: { 0: { explanation, given: 'b', isRight: false, right: 'a', topic: null }, 1: { explanation, given: 'b', isRight: true, right: 'b', topic: null } },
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
    expect(matchField(/Herr Sander singt gern/)).toBeVisible()
  })
})
