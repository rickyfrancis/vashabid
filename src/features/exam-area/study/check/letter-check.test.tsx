import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { Refused } from '../../ask-page'
import { fixtureStudySource } from '../fixture'
import { LetterReader } from '../letter-reader'
import type { AttemptView, CheckView } from './types'
import { studyGradeOf, type StudyVerdict } from './verdict'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))
vi.mock('../study-actions', () => ({ practisePhrase: vi.fn(), setStudied: vi.fn() }))
const requests = vi.hoisted(() => ({ checkAgain: vi.fn(), checkLetter: vi.fn(), readChecks: vi.fn() }))
vi.mock('./requests', () => requests)
const { agreeToAi } = vi.hoisted(() => ({ agreeToAi: vi.fn() }))
vi.mock('../../writing/requests', async (original) => ({ ...(await original<object>()), agreeToAi }))

/** The Write mode of a study letter with the check by AI (#264). */
const text = `Sehr geehrte Damen und Herren,

meine Heizung ist kaput seit eine Woche. Mein Sohn friert, weil es ist kalt. Bitte reparieren Sie die Heizung bis Freitag. Ich bin am Montag zu Hause.

Mit freundlichen Grüßen
Ada`
const why = (what: string) => ({ english: `${what} in English.`, german: `${what} auf Deutsch.` })
const judged = (level: string) => ({ level, quotes: ['meine Heizung ist'], reason: why('Reason') })
const verdict = (level: string, changes: object = {}) =>
  ({
    aboutTask: true,
    communication: judged(level),
    correctness: judged(level),
    corrections: [
      { better: 'weil es kalt ist', importance: 'high', quote: 'weil es ist kalt', why: why('Verb') },
      { better: 'seit einer Woche kaputt', importance: 'medium', quote: 'kaput seit eine Woche', why: why('Dative') },
    ],
    good: why('Good'),
    next: why('Next'),
    task: judged(level),
    vocabulary: judged(level),
    ...changes,
  }) as StudyVerdict
const attempt = (id: number, changes: Partial<AttemptView> = {}): AttemptView => ({ failure: null, grade: null, id, sentAt: Date.UTC(2026, 11, 30, 9, id), state: 'waiting', text, ...changes })
const done = (id: number, level = 'B1', changes: object = {}) => attempt(id, { grade: studyGradeOf(verdict(level, changes)), state: 'done' })
const agreed = { kind: 'agreed', provider: 'anthropic' } as const
const view = (attempts: AttemptView[], offer: CheckView['offer'] = agreed): CheckView => ({ attempts, offer })

const click = (element: HTMLElement) => act(async () => { fireEvent.click(element) })
const type = (value: string) => act(async () => { fireEvent.change(box(), { target: { value } }) })
const box = () => screen.getByRole('textbox', { name: /Your letter/ })
const button = (name: RegExp | string) => screen.getByRole('button', { name })
async function write(locale: 'bn' | 'en' = 'en') {
  const source = fixtureStudySource()
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <LetterReader account={7} letters={await source.letters()} studied={false} view={(await source.letterView('heizung'))!} />
    </NextIntlClientProvider>,
  )
  await click(screen.getByRole('radio', { name: locale === 'en' ? 'Write' : 'লিখুন' }))
}

beforeEach(() => {
  localStorage.clear()
  for (const mock of [...Object.values(requests), agreeToAi]) mock.mockReset()
  requests.readChecks.mockResolvedValue(view([]))
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => void vi.useRealTimers())

describe('having a letter checked', () => {
  test('a result that comes while the learner writes is announced, and leaves the focus in the box', async () => {
    vi.useFakeTimers()
    await write()
    await type(text)
    requests.checkLetter.mockResolvedValueOnce({ kind: 'busy', view: view([attempt(1)]) })
    await click(button('Check my letter'))
    expect(screen.getByText(/Another letter is still being checked/)).toBeVisible()
    act(() => box().focus())
    await type(`${text} Danke`)
    expect(screen.queryByText(/Another letter is still being checked/)).toBeNull()
    requests.readChecks.mockResolvedValueOnce(view([done(1)]))
    await act(() => vi.advanceTimersByTimeAsync(4_100))
    expect(screen.getByRole('heading', { name: 'Your letter reaches B1' })).toBeVisible()
    expect(box()).toHaveFocus()
    expect(screen.getByText('The check is finished. You find the result below.')).toBeVisible()
  })

  test('a study letter that is gone says that something went wrong, and does not load for ever', async () => {
    requests.readChecks.mockResolvedValue(null)
    await write()
    expect(screen.getByRole('alert')).toBeVisible()
    expect(button('Try again')).toBeVisible()
  })

  test('after an answer of the server the next press is another attempt', async () => {
    await write()
    await type(text)
    requests.checkLetter.mockResolvedValue({ kind: 'busy', view: view([]) })
    await click(button('Check my letter'))
    await click(button('Check my letter'))
    const [first, second] = requests.checkLetter.mock.calls
    expect(second[3]).not.toBe(first[3])
  })

  test('is offered from twenty words on, and sends the text under one name until it has arrived', async () => {
    await write()
    expect(requests.readChecks).toHaveBeenCalledWith(7, 'heizung')
    await type('Zu kurz.')
    expect(button('Check my letter')).toBeDisabled()
    expect(screen.getByText(/Write at least 20 words/)).toBeVisible()
    await type(text)
    requests.checkLetter.mockRejectedValueOnce(new Error('lost'))
    await click(button('Check my letter'))
    expect(screen.getByRole('alert')).toHaveTextContent(/Check your connection/)

    requests.checkLetter.mockResolvedValueOnce({ kind: 'sent', view: view([attempt(1)]) })
    await click(button('Check my letter'))
    const [first, second] = requests.checkLetter.mock.calls
    expect(first.slice(0, 3)).toEqual([7, 'heizung', text])
    expect(second[3]).toBe(first[3])
    expect(first[3]).toMatch(/^[0-9a-f]{16}$/)
    expect(screen.getByText('Your letter is being checked')).toBeVisible()
    expect(button('Check my letter')).toBeDisabled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('shows the result when it is there, and brings it into focus', async () => {
    vi.useFakeTimers()
    await write()
    await type(text)
    requests.checkLetter.mockResolvedValueOnce({ kind: 'sent', view: view([attempt(1)]) })
    await click(button('Check my letter'))
    requests.readChecks.mockResolvedValueOnce(view([attempt(1, { state: 'running' })])).mockResolvedValueOnce(view([done(1)]))
    await act(() => vi.advanceTimersByTimeAsync(4_100))
    expect(screen.queryByRole('heading', { name: 'Your letter reaches B1' })).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(4_100))
    expect(screen.getByRole('heading', { name: 'Your letter reaches B1' })).toHaveFocus()
    // And then it asks no more.
    const asked = requests.readChecks.mock.calls.length
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    expect(requests.readChecks).toHaveBeenCalledTimes(asked)
    expect(box()).toHaveValue(text)
  })

  test('asks for the agreement first, and sends nothing without it', async () => {
    requests.readChecks.mockResolvedValue(view([], { kind: 'ask', provider: 'anthropic' }))
    await write()
    await type(text)
    await click(button('Check my letter'))
    expect(requests.checkLetter).not.toHaveBeenCalled()
    await click(button('No, go on without AI'))
    expect(screen.queryByRole('button', { name: 'Yes, have it graded by AI' })).toBeNull()

    await click(button('Check my letter'))
    agreeToAi.mockResolvedValue({ kind: 'agreed' })
    requests.checkLetter.mockResolvedValueOnce({ kind: 'sent', view: view([attempt(1)]) })
    await click(button('Yes, have it graded by AI'))
    expect(agreeToAi).toHaveBeenCalledWith(7, 'anthropic')
    expect(requests.checkLetter).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Your letter is being checked')).toBeVisible()
  })

  test('says so where there is no AI for the account, and offers no button', async () => {
    requests.readChecks.mockResolvedValue(view([], { kind: 'unavailable' }))
    await write()
    expect(screen.getByText(/AI is not available for your account/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Check my letter' })).toBeNull()
  })

  test.each([
    ['unchanged', /has been checked already/],
    ['busy', /Another letter is still being checked/],
    ['too-short', /too short to check/],
    ['not-taken', /could not be sent as it is/],
  ])('says why nothing was sent: %s', async (kind, says) => {
    await write()
    await type(text)
    requests.checkLetter.mockResolvedValueOnce({ kind, view: view([]) })
    await click(button('Check my letter'))
    expect(screen.getByText(says)).toBeVisible()
  })

  test('an ended session is named, and a page that could not ask can ask again', async () => {
    requests.readChecks.mockRejectedValueOnce(new Refused('signed-out'))
    await write()
    expect(screen.getByRole('alert')).toHaveTextContent(/not signed in any more/)
    await click(button('Try again'))
    expect(button('Check my letter')).toBeInTheDocument()
  })

  test.each([
    ['account-limit', /all of today's AI requests/],
    ['interrupted', /Something went wrong with the check/],
    ['timeout', /too much to do/],
  ] as const)('a check that failed (%s) says why and can be tried again', async (failure, says) => {
    requests.readChecks.mockResolvedValue(view([attempt(3, { failure, state: 'failed' })]))
    await write()
    expect(screen.getByText(says)).toBeVisible()
    requests.checkAgain.mockResolvedValueOnce(view([attempt(3)]))
    await click(button('Try the check again'))
    expect(requests.checkAgain).toHaveBeenCalledWith(7, 'heizung', 3)
    expect(screen.getByText('Your letter is being checked')).toBeVisible()
  })
})

describe('the corrected letter', () => {
  test('marks the mistakes in the order of the text, numbers them, and explains each', async () => {
    requests.readChecks.mockResolvedValue(view([done(1, 'A2')]))
    await write()
    expect(screen.getByRole('heading', { name: 'Your letter does not reach B1 yet' })).not.toHaveFocus()
    expect(screen.getByText('8 of 20 points')).toBeVisible()
    expect(screen.getByText('Good in English.')).toBeVisible()
    expect(screen.getByText('Next auf Deutsch.')).toHaveAttribute('lang', 'de')
    const marks = [...document.querySelectorAll('mark')]
    expect(marks.map((mark) => mark.textContent)).toEqual(['kaput seit eine Woche1', 'weil es ist kalt2'])
    const list = screen.getByRole('list', { name: '2 mistakes, explained' })
    const items = within(list).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent(/kaput seit eine Woche.*seit einer Woche kaputt.*Dative in English/)
    expect(items[1]).toHaveTextContent('Important')
    // The number in the text leads to its explanation.
    expect(document.getElementById(within(marks[1]).getByRole('link', { name: 'Go to mistake 2' }).getAttribute('href')!.slice(1))).toBe(items[1])
  })

  test('can be read put right', async () => {
    requests.readChecks.mockResolvedValue(view([done(1)]))
    await write()
    await click(screen.getByRole('radio', { name: 'Corrected' }))
    expect(document.querySelector('mark')).toBeNull()
    expect(document.querySelector('.study-check .study-write-yours')).toHaveTextContent('meine Heizung ist seit einer Woche kaputt. Mein Sohn friert, weil es kalt ist. Bitte')
  })

  test('without a mistake says so; about another topic it has no criteria', async () => {
    requests.readChecks.mockResolvedValue(view([done(1, 'B1-good', { corrections: [] })]))
    await write()
    expect(screen.getByText('No mistakes to mark.')).toBeVisible()
    expect(screen.getByText('How the points come about')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Corrected' })).toBeNull()
  })

  test('another topic is named and has no criteria', async () => {
    requests.readChecks.mockResolvedValue(view([done(1, 'B1', { aboutTask: false })]))
    await write()
    expect(screen.getByRole('heading', { name: 'This letter is not about the task' })).toBeVisible()
    expect(screen.queryByText('How the points come about')).toBeNull()
  })

  test('is followed by writing again: from an empty box, which can be undone, or from the text', async () => {
    requests.readChecks.mockResolvedValue(view([done(1)]))
    await write()
    await type(text)
    await click(button('Improve this text'))
    expect(box()).toHaveFocus()
    expect(box()).toHaveValue(text)
    await click(button('Write it again from the start'))
    expect(box()).toHaveValue('')
    expect(box()).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'Your letter reaches B1' })).toBeVisible()
    await click(button('Undo'))
    expect(box()).toHaveValue(text)
  })

  test('a text that was not checked can be had back while the next one is written, and neither is lost', async () => {
    requests.readChecks.mockResolvedValue(view([done(1)]))
    await write()
    await type(`${text} Noch ein Satz.`)
    await click(button('Write it again from the start'))
    await type('Neu')
    // Also after a look at the letter, and for a page that was loaded again: it is on the device.
    await click(screen.getByRole('radio', { name: 'Read' }))
    await click(screen.getByRole('radio', { name: 'Write' }))
    expect(JSON.parse(localStorage.getItem('study-draft:7:heizung')!)).toMatchObject({ earlier: [{ text: `${text} Noch ein Satz.` }], text: 'Neu' })
    await click(button('Get my earlier text back'))
    expect(box()).toHaveValue(`${text} Noch ein Satz.`)
    await click(button('Get my earlier text back'))
    expect(box()).toHaveValue('Neu')
    // Clearing takes all of it off the device, and can be undone.
    await click(button('Clear my text'))
    expect(localStorage.getItem('study-draft:7:heizung')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Get my earlier text back' })).toBeNull()
    await click(button('Undo'))
    expect(box()).toHaveValue('Neu')
    expect(button('Get my earlier text back')).toBeVisible()
  })

  test('clearing an empty box takes the texts set aside with it, and that can be undone', async () => {
    requests.readChecks.mockResolvedValue(view([done(1)]))
    await write()
    await type(`${text} Noch ein Satz.`)
    await click(button('Write it again from the start'))
    await click(button('Clear my text'))
    expect(localStorage.getItem('study-draft:7:heizung')).toBeNull()
    await click(button('Undo'))
    await click(button('Get my earlier text back'))
    expect(box()).toHaveValue(`${text} Noch ein Satz.`)
  })

  test('a text cleared by hand can still be undone after the checked one was taken to improve', async () => {
    requests.readChecks.mockResolvedValue(view([done(1)]))
    await write()
    await type(`${text} Noch ein Satz.`)
    await click(button('Clear my text'))
    await click(button('Improve this text'))
    expect(box()).toHaveValue(text)
    await click(button('Undo'))
    expect(box()).toHaveValue(`${text} Noch ein Satz.`)
  })

  test('an empty box gets the checked text to improve', async () => {
    requests.readChecks.mockResolvedValue(view([done(1)]))
    await write()
    await click(button('Improve this text'))
    expect(box()).toHaveValue(text)
  })

  test('is compared with the one before, which stays to read; it stays itself while the next one is checked', async () => {
    requests.readChecks.mockResolvedValue(view([attempt(3), done(2, 'B1'), done(1, 'A2')]))
    await write()
    expect(screen.getByText('8 points more than the time before.')).toBeVisible()
    expect(screen.getByText('Your letter is being checked')).toBeVisible()
    const earlier = screen.getByRole('region', { name: 'Checked before' })
    expect(earlier).toHaveTextContent(/8 of 20 points/)
    expect(earlier.querySelectorAll('details')).toHaveLength(1)
  })

  test('speaks Bangla in the Bangla interface', async () => {
    requests.readChecks.mockResolvedValue(view([done(2), done(1)]))
    await write('bn')
    expect(screen.getByRole('heading', { name: 'আপনার চিঠি B1 মানের হয়েছে' })).toBeVisible()
    expect(screen.getAllByRole('list', { name: '২টি ভুল, ব্যাখ্যাসহ' })[0]).toBeVisible()
  })
})
