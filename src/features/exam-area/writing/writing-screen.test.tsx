import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { asksBeforeLeaving, describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { act, fireEvent, render, screen, within } from '@/test/render'
import { cleanup } from '@testing-library/react'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { ConnectionContext } from '@/features/installable-app/connection'
import { memoryStore, Outbox } from '@/features/installable-app/outbox/outbox'
import { OutboxContext } from '@/features/installable-app/outbox-context'
import { gradeOf, tooShortVerdict, type Verdict } from './grade'
import { letterBackup } from './letter-backup'
import { Refused } from './requests'
import type { GradingOffer, LetterView, WritingView } from './types'
import { WritingScreen } from './writing-screen'

const { actions } = vi.hoisted(() => ({
  actions: {
    agreeToAi: vi.fn(), beginSecondVersion: vi.fn(), beginWriting: vi.fn(), gradeLetterAgain: vi.fn(), handInLetter: vi.fn(), practiseCorrection: vi.fn(), readWriting: vi.fn(), saveLetter: vi.fn(),
    takeBackCorrection: vi.fn(),
  },
}))
vi.mock('./requests', async (load) => ({ ...(await load<typeof import('./requests')>()), ...actions }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const text = 'Sehr geehrte Frau Lorenz, ich komme nicht, weil ich bin krank.'
const letter = (changes: Partial<LetterView> = {}): LetterView => ({
  failure: null, grade: null, handwriting: null, id: 3, personPoints: null, plan: { closing: '', greeting: '', points: ['', '', '', ''] }, practice: [], revision: 'r0', savedAt: Date.UTC(2027, 0, 10, 9), state: 'draft', text: '', version: 1, ...changes,
})
const empty: WritingView = {
  comparison: null, earlier: [], first: null, isRetired: false, mode: null, model: null, second: null, secondsLeft: null,
  task: { id: 9, points: ['Grund', 'Dauer', 'Übung', 'Material'], situation: 'Schreiben Sie an Frau Lorenz.', topic: 'unterricht' },
  topics: [],
}
const model = { explanation: { english: 'All four points are there.', german: 'Alle vier Punkte kommen vor.' }, text: 'Sehr geehrte Frau Lorenz, das Muster.' }
const judged = (level: string) => ({ level, quotes: ['weil ich bin krank'], reason: { english: `Why ${level}.`, german: `Warum ${level}.` } })
const correction = (number: number) => ({ better: `besser ${number}`, importance: 'high', quote: `falsch ${number}`, why: { english: `Because ${number}.`, german: `Darum ${number}.` } })
const grade = (changes = {}) =>
  gradeOf({ aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [1, 2, 3, 4, 5, 6, 7].map(correction), task: judged('B1-good'), vocabulary: judged('A2-good'), ...changes } as Verdict)

/** The page of account 5. The server has the same as the page unless a test says something else. */
async function show(view: Partial<WritingView> = {}, offer: GradingOffer = { kind: 'agreed', provider: 'anthropic' }, locale: 'bn' | 'en' = 'en') {
  if (!actions.readWriting.getMockImplementation()) actions.readWriting.mockImplementation(async () => ({ ...empty, ...view }))
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<WritingScreen account={5} offer={offer} view={{ ...empty, ...view }} />)}
    </NextIntlClientProvider>,
  )
  await pass()
}
const pass = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const press = async (name: RegExp | string) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await pass()
}
const write = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Your letter' }), { target: { value } })

// jsdom has no layout.
HTMLElement.prototype.scrollIntoView = () => {}
const copied = vi.fn(async () => {})
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2027, 0, 10, 10) })
  copied.mockClear()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } })
  localStorage.clear()
  for (const action of Object.values(actions)) action.mockReset()
  actions.saveLetter.mockResolvedValue({ kind: 'saved' })
  actions.agreeToAi.mockResolvedValue({ kind: 'agreed' })
})
afterEach(() => void vi.useRealTimers())

describeBothDesigns('writing a letter (#140)', () => {
  test('shows where the idea for the topic came from by the heading, and nothing without it (#282)', async () => {
    await show({ task: { ...empty.task, topicIdea: 'Beispiel-Verlag' } })
    expect(screen.getByText('Topic idea: Beispiel-Verlag')).toBeVisible()
    cleanup()
    actions.readWriting.mockReset()
    await show()
    expect(screen.queryByText(/Topic idea/)).toBeNull()
  })

  test('begins with the task, as practice or as in the exam', async () => {
    actions.beginWriting.mockResolvedValue({ ...empty, first: letter(), mode: 'practice' })
    await show()
    expect(screen.getByText('Schreiben Sie an Frau Lorenz.')).toBeVisible()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(empty.task.points)
    expect(screen.getByText(/30 minutes, without help/)).toBeVisible()
    actions.readWriting.mockResolvedValue({ ...empty, first: letter(), mode: 'practice' })
    await press('Plan and write')
    expect(actions.beginWriting).toHaveBeenCalledWith(5, 9, 'practice')
    expect(screen.getByRole('heading', { name: '1. Plan' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()
  })

  test('as practice has a plan, phrases and a word count, and is saved', async () => {
    await show({ first: letter(), mode: 'practice' })
    for (const name of ['Greeting', 'Grund', 'Dauer', 'Übung', 'Material', 'Closing']) expect(screen.getByRole('textbox', { name })).toBeVisible()
    // Nobody else? Admins can (fix 1a).
    expect(screen.getByText(/no AI reads them\. Admins can read them/)).toBeVisible()
    expect(screen.getByText('Phrases to look up')).toBeVisible()
    fireEvent.change(screen.getByRole('textbox', { name: 'Grund' }), { target: { value: 'krank' } })
    write('Sehr geehrte Frau Lorenz')
    expect(screen.getByText('4 words')).toBeVisible()
    await pass(2_000)
    expect(actions.saveLetter).toHaveBeenCalledWith(5, expect.objectContaining({ id: 3, letter: { plan: { closing: '', greeting: '', points: ['krank', '', '', ''] }, text: 'Sehr geehrte Frau Lorenz' } }))
    expect(screen.getByText('Saved.')).toBeVisible()
  })

  test('as in the exam has only the task and the clock, and ends when the time is up', async () => {
    await show({ first: letter({ text }), mode: 'exam', secondsLeft: 90 })
    expect(screen.getByRole('timer')).toHaveTextContent('1:30')
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(screen.queryByText('Phrases to look up')).not.toBeInTheDocument()
    expect(screen.queryByText(/\d words/)).not.toBeInTheDocument()
    await pass(30_000)
    expect(screen.getByRole('timer')).toHaveTextContent('1:00')
    await pass(61_000)
    expect(screen.getByRole('timer')).toHaveTextContent('0:00')
    expect(screen.getByText('Time is up. Hand in what you have.')).toBeVisible()
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Hand in' })).toBeEnabled()
  })

  test('without a connection says that the text stays here', async () => {
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter(), mode: 'practice' })
    write('x')
    await pass(2_000)
    expect(screen.getByText(/^Your text can't be saved right now. You can keep writing/)).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('x')
  })
})

describe('without a connection, in the installable app (#169)', () => {
  test('hand-in is off and says why; the letter can still be written', async () => {
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ text }), mode: 'practice' })
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <ConnectionContext.Provider value={false}>
          <WritingScreen account={5} offer={{ kind: 'agreed', provider: 'anthropic' }} view={{ ...empty, first: letter({ text }), mode: 'practice' }} />
        </ConnectionContext.Provider>
      </NextIntlClientProvider>,
    )
    await pass()

    expect(screen.getByRole('button', { name: 'Hand in' })).toBeDisabled()
    expect(screen.getByText('This needs an internet connection.')).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).not.toHaveAttribute('readonly')
  })
})

describeBothDesigns('a page that can not read its letter at first', () => {
  test('shows it only to read, says why, and reads it when the learner asks', async () => {
    actions.readWriting.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter({ text }), mode: 'practice' })
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: 'Hand in' })).toBeDisabled()
    expect(screen.getByText(/^This page can't reach the site right now/)).toBeVisible()
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ text }), mode: 'practice' })
    await press('Try again')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).not.toHaveAttribute('readonly')
    expect(screen.queryByText(/^This page can't reach the site/)).not.toBeInTheDocument()
  })

  test('that is refused says what to do, and can be tried again', async () => {
    actions.readWriting.mockRejectedValue(new Refused('signed-out'))
    await show({ first: letter({ text }), mode: 'practice' })
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveAttribute('readonly')
    expect(screen.getByText(/^You are not signed in any more/)).toBeVisible()
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ text }), mode: 'practice' })
    await press('Try again')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).not.toHaveAttribute('readonly')
  })

  test('when the time is up says that it can not hand it in yet, not to hand it in', async () => {
    actions.readWriting.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter({ text }), mode: 'exam', secondsLeft: 10 })
    await pass(12_000)
    expect(screen.getByRole('alert')).toHaveTextContent(/^Time is up. This page can hand in your letter only once it has loaded it/)
    expect(screen.getByRole('button', { name: 'Hand in' })).toBeDisabled()
  })

  test('that comes back out of the history with a text typed here says that the text stays in this browser', async () => {
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter(), mode: 'practice' })
    write('Hier getippt.')
    await pass(2_000)
    actions.readWriting.mockRejectedValue(new TypeError('Failed to fetch'))
    act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })))
    await pass(1_000)
    expect(screen.getByText(/^This page can't reach the site right now/)).toBeVisible()
    expect(screen.getByText('Until then your text stays in this browser.')).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Hier getippt.')
  })
})

describeBothDesigns('a text that another page left in this browser', () => {
  const keptHere = (base: string, words: string) =>
    letterBackup.keep({ account: 5, id: 3, window: 'b'.repeat(16) }, { base, builtOn: {}, letter: { plan: letter().plan, text: words }, revision: `${'b'.repeat(16)}-1`, task: 9 })

  test('that goes on from the saved one is taken over, and called what it is', async () => {
    keptHere('r0', 'Aus dem anderen Tab.')
    actions.saveLetter.mockResolvedValueOnce({ kind: 'other-copy' })
    actions.readWriting.mockResolvedValueOnce({ ...empty, first: letter(), mode: 'practice' }).mockResolvedValue({ ...empty, first: letter({ revision: 'r5', text: 'Woanders.' }), mode: 'practice' })
    await show({ first: letter(), mode: 'practice' })
    await pass(2_000)
    expect(within(screen.getByRole('region', { name: 'A text from this browser that was not saved yet' })).getByText('Aus dem anderen Tab.')).toBeVisible()
    expect(screen.queryByRole('region', { name: 'The text on this page' })).not.toBeInTheDocument()
  })

  test('that does not waits beside the editor, without taking the focus', async () => {
    keptHere('r-older', 'Aus dem anderen Tab.')
    await show({ first: letter({ text }), mode: 'practice' })
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(document.body).toHaveFocus()
    const offered = within(screen.getByRole('region', { name: 'Another text from this browser, not saved yet' }))
    expect(offered.getByText('Aus dem anderen Tab.')).toBeVisible()
    write(`${text} Weiter.`)
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(`${text} Weiter.`)
    fireEvent.click(offered.getByRole('button', { name: 'Go on with this text' }))
    await pass()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Aus dem anderen Tab.')
    expect(within(screen.getByRole('region', { name: 'The other text' })).getByText(`${text} Weiter.`)).toBeVisible()
  })

  test('that is not needed can be deleted', async () => {
    keptHere('r-older', 'Aus dem anderen Tab.')
    await show({ first: letter({ text }), mode: 'practice' })
    fireEvent.click(screen.getByRole('button', { name: "I don't need it any more" }))
    expect(screen.queryByText('Aus dem anderen Tab.')).not.toBeInTheDocument()
    expect(localStorage).toHaveLength(0)
  })
})

describeBothDesigns('a text that did not arrive', () => {
  test('when the time is up stays in view, and the page says so and goes on trying', async () => {
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter({ text }), mode: 'exam', secondsLeft: 10 })
    write(`${text} Ende.`)
    await pass(12_000)
    expect(screen.getByRole('textbox')).toHaveValue(`${text} Ende.`)
    expect(screen.getByRole('alert')).toHaveTextContent(/^Time is up. Your last changes have not arrived yet/)
    actions.saveLetter.mockResolvedValue({ kind: 'saved' })
    await pass(10_000)
    expect(screen.getByRole('alert')).toHaveTextContent('Time is up. Hand in what you have.')
  })

  test.each(['signed-out', 'switched-off'] as const)('when the time is up says what to do: %s', async (why) => {
    await show({ first: letter({ text }), mode: 'exam', secondsLeft: 10 })
    actions.saveLetter.mockRejectedValue(new Refused(why))
    write(`${text} Ende.`)
    await pass(12_000)
    expect(screen.getByRole('alert')).toHaveTextContent(/^Time is up. Your last changes have not arrived yet. Do what it says above. Until then they are still here/)
    expect(screen.getByRole('alert')).not.toHaveTextContent(/goes on trying/)
  })

  test('that the site does not take says so, once', async () => {
    actions.saveLetter.mockResolvedValue({ kind: 'not-taken' })
    await show({ first: letter(), mode: 'practice' })
    write('x')
    await pass(30_000)
    expect(screen.getByText(/^The site can't save this text as it is/)).toBeVisible()
    expect(actions.saveLetter).toHaveBeenCalledOnce()
  })

  test.each([
    ['signed-out', /^You are not signed in any more/],
    ['switched-off', /^The exam area is switched off/],
  ] as const)('stays in view when handing in is refused: %s', async (why, said) => {
    actions.handInLetter.mockRejectedValue(new Refused(why))
    await show({ first: letter({ text }), mode: 'practice' })
    await press('Hand in')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByText(said)).toBeVisible()
    expect(screen.queryByText(/Check your connection/)).not.toBeInTheDocument()
  })

  test('of a newer letter than this page knows is not said to be one that was handed in', async () => {
    letterBackup.keep({ account: 5, id: 99, window: 'b'.repeat(16) }, { base: 'r0', builtOn: {}, letter: { plan: letter().plan, text }, revision: 'r1', task: 9 })
    await show({ first: letter({ grade: grade(), state: 'done', text: 'before' }), mode: 'practice' })
    expect(screen.queryByText(text)).not.toBeInTheDocument()
    expect(letterBackup.find(5, { id: 99 })).toHaveLength(1)
  })

  test('stays in view also where this page had taken it over from the one before, and typed nothing itself (#260 review 2)', async () => {
    letterBackup.keep({ account: 5, id: 3, window: 'b'.repeat(16) }, { base: 'r0', builtOn: {}, letter: { plan: letter().plan, text }, revision: `${'b'.repeat(16)}-1`, task: 9 })
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter({ text: 'before' }), mode: 'practice' })
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    actions.saveLetter.mockResolvedValue({ kind: 'closed' })
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ grade: grade(), state: 'done', text: 'elsewhere' }), mode: 'practice' })
    await pass(6_000)
    expect(within(screen.getByRole('region', { name: 'A text that was not handed in' })).getByText(text)).toBeVisible()
  })

  test('stays in view when the letter was handed in elsewhere, to be copied, until the learner is done with it', async () => {
    const other = { ...empty, first: letter({ grade: grade(), state: 'done', text: 'elsewhere' }), mode: 'practice' as const }
    await show({ first: letter({ text: 'before' }), mode: 'practice' })
    write(text)
    actions.handInLetter.mockResolvedValue({ kind: 'closed', view: other })
    actions.readWriting.mockResolvedValue(other)
    await press('Hand in')
    expect(screen.getByRole('heading', { name: 'Your grade' })).toBeVisible()
    const kept = within(screen.getByRole('region', { name: 'A text that was not handed in' }))
    expect(kept.getByText(text)).toBeVisible()
    expect(kept.getByText(/when you open this site more than 30 days after you last changed it/)).toBeVisible()
    expect(kept.getByText(/11 words/)).toBeVisible()
    fireEvent.click(kept.getByRole('button', { name: 'Copy' }))
    await pass()
    expect(copied).toHaveBeenCalledWith(text)
    expect(kept.getByText('Copied.')).toBeVisible()
    fireEvent.click(kept.getByRole('button', { name: 'Delete this text here' }))
    expect(screen.queryByRole('region', { name: 'A text that was not handed in' })).not.toBeInTheDocument()
    expect(localStorage).toHaveLength(0)
  })

  test('is not shown to another account, and is back when its own is signed in again', async () => {
    await show({ first: letter(), mode: 'practice' })
    actions.saveLetter.mockRejectedValueOnce(new Refused('other-account'))
    write('meins')
    await pass(2_000)
    expect(screen.getByText(/^Another account is signed in/)).toBeVisible()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText('meins')).not.toBeInTheDocument()
    expect(localStorage).toHaveLength(1)
    act(() => void window.dispatchEvent(new Event('focus')))
    await pass()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('meins')
    expect(screen.getByText('Saved.')).toBeVisible()
  })

  test('is promised to stay in this browser only if it does', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await show({ first: letter(), mode: 'practice' })
    actions.saveLetter.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    write('x')
    await pass(2_000)
    expect(screen.getByText(/This browser can't keep it either: leave this page open/)).toBeVisible()
    expect(screen.queryByText(/stays in this browser/)).not.toBeInTheDocument()
    await pass(6_000)
    expect(screen.getByText('Saved.')).toBeVisible()
    full.mockRestore()
  })

  describe('because another window has changed the letter', () => {
    const theirs = letter({ revision: 'r9', savedAt: Date.UTC(2027, 0, 10, 9, 30), text: 'Der Text aus dem anderen Fenster.' })
    async function conflict() {
      await show({ first: letter(), mode: 'practice' })
      actions.saveLetter.mockResolvedValueOnce({ kind: 'other-copy' })
      actions.readWriting.mockResolvedValue({ ...empty, first: theirs, mode: 'practice' })
      write('Mein Text.')
      await pass(2_000)
      expect(screen.getByRole('heading', { name: 'There are two texts of this letter' })).toHaveFocus()
      return [screen.getByRole('region', { name: 'The text on this page' }), screen.getByRole('region', { name: 'The text from another window' })]
    }

    test('is shown beside the other one, with time and words, before the learner chooses', async () => {
      const [mine, other] = await conflict()
      expect(within(mine).getByText('Mein Text.')).toBeVisible()
      expect(within(mine).getByText(/2 words/)).toBeVisible()
      expect(within(other).getByText(theirs.text)).toBeVisible()
      expect(within(other).getByText(/10:30.* · 6 words/)).toBeVisible()
      expect(screen.queryByRole('textbox', { name: 'Your letter' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Hand in' })).not.toBeInTheDocument()
    })

    test('can still be copied when the other one was chosen', async () => {
      const [, other] = await conflict()
      fireEvent.click(within(other).getByRole('button', { name: 'Go on with this text' }))
      await pass()
      expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(theirs.text)
      expect(screen.getByRole('heading', { name: '1. Plan' })).toHaveFocus()
      const notChosen = within(screen.getByRole('region', { name: 'The other text' }))
      expect(notChosen.getByText('Mein Text.')).toBeVisible()
      fireEvent.click(notChosen.getByRole('button', { name: "I don't need it any more" }))
      expect(screen.queryByText('Mein Text.')).not.toBeInTheDocument()
    })

    test('says before the choice when there is no connection', async () => {
      await conflict()
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      act(() => void window.dispatchEvent(new Event('offline')))
      // The other text is saved already.
      const [mine, other] = ['The text on this page', 'The text from another window'].map((name) => within(screen.getByRole('region', { name })))
      expect(mine.getByRole('button', { name: 'Go on with this text (it is saved once you are online)' })).toBeVisible()
      expect(other.getByRole('button', { name: 'Go on with this text' })).toBeVisible()
      online.mockRestore()
    })

    test('is chosen without a connection too, and the page says that it has not arrived', async () => {
      const [mine] = await conflict()
      actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
      fireEvent.click(within(mine).getByRole('button', { name: 'Go on with this text' }))
      await pass()
      expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('Mein Text.')
      expect(screen.getByText(/^Your text can't be saved right now/)).toBeVisible()
    })
  })

  test.each(['signed-out', 'switched-off'] as const)('also stays when agreeing is refused: %s', async (why) => {
    actions.agreeToAi.mockRejectedValue(new Refused(why))
    await show({ first: letter({ text }), mode: 'practice' }, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    await press('Yes, have it graded by AI')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByRole('alert')).toHaveTextContent(why === 'signed-out' ? /^You are not signed in/ : /^The exam area is switched off/)
  })
})

describeBothDesigns('asking before the AI is used', () => {
  const draft = { first: letter({ text }), mode: 'practice' as const }

  test('says what is sent, to whom, what for and for how long, and sends nothing before the answer', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ state: 'waiting', text }) } })
    await show(draft, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    expect(actions.handInLetter).not.toHaveBeenCalled()
    const question = within(screen.getByRole('region', { name: 'May an AI grade your letter?' }))
    for (const said of [/^What is sent: your letter and the task/, /^To whom: Anthropic/, /^What for:/, /^How long: .*30 days.*USA/, /in the settings at any time/]) expect(question.getByText(said)).toBeVisible()
    expect(question.getByRole('link', { name: /privacy policy/ })).toHaveAttribute('href', '/privacy')

    await press('Yes, have it graded by AI')
    expect(actions.agreeToAi).toHaveBeenCalledWith(5, 'anthropic')
    expect(actions.handInLetter).toHaveBeenCalledWith(5, 9, expect.objectContaining({ id: 3 }))
    expect(screen.getByRole('heading', { name: 'Your letter is being graded' })).toBeVisible()
  })

  test('goes on without AI for whoever says no', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ failure: 'no-consent', state: 'failed', text }), model } })
    await show(draft, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    await press('No, go on without AI')
    expect(actions.agreeToAi).not.toHaveBeenCalled()
    expect(screen.getByText(/^You have not agreed/)).toBeVisible()
  })

  test('hands nothing in when agreeing failed', async () => {
    actions.agreeToAi.mockResolvedValue({ kind: 'failed' })
    await show(draft, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    await press('Yes, have it graded by AI')
    expect(actions.handInLetter).not.toHaveBeenCalled()
    expect(screen.getByText(/^That did not work. Nothing was sent/)).toBeVisible()
  })

  test('does not ask where there is no AI', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ failure: 'not-available', state: 'failed', text }), model } })
    await show(draft, { kind: 'unavailable' })
    await press('Hand in')
    expect(screen.getByText(/^There is no AI here/)).toBeVisible()
  })
})

describeBothDesigns('a letter that was handed in', () => {
  test('may be left alone while it is graded, and the page finds the grade by itself', async () => {
    actions.readWriting.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ ...empty, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' })
    await show({ first: letter({ state: 'running', text }), mode: 'practice' })
    expect(screen.getByText(/You can leave this page/)).toBeVisible()
    await pass(5_000)
    expect(screen.getByText(/can't ask for the grade right now/)).toBeVisible()
    await pass(5_000)
    expect(screen.getByRole('heading', { name: 'Your grade' })).toBeVisible()
    await pass(60_000)
    expect(actions.readWriting).toHaveBeenCalledTimes(2)
  })

  test('while it is graded, asking for the grade keeps what the page shows of the earlier letters (#147)', async () => {
    const before = letter({ grade: grade({ corrections: [correction(1)] }), id: 2, practice: [{ card: false, choosable: true, topic: null }], state: 'done', text: 'früher', version: 2 })
    const waiting = { earlier: [before], first: letter({ state: 'running', text }), mode: 'practice' as const, topics: [{ id: 9, name: 'Satzstellung' }] }
    // The server reads no cards while the grade is on its way.
    actions.readWriting.mockResolvedValueOnce({ ...empty, ...waiting, earlier: [{ ...before, practice: [] }], topics: [] })
      .mockResolvedValue({ ...empty, ...waiting, earlier: [{ ...before, practice: [] }], first: letter({ grade: grade(), state: 'done', text }), topics: [] })
    await show(waiting)
    const earlier = within(screen.getByRole('region', { name: 'What you wrote before' }))
    expect(earlier.getByRole('button', { name: 'Practise this' })).toBeInTheDocument()

    await pass(5_000)
    expect(actions.readWriting).toHaveBeenCalledTimes(1)
    expect(earlier.getByRole('button', { name: 'Practise this' })).toBeInTheDocument()
    expect(earlier.getByRole('combobox', { name: 'Grammar topic (optional)' })).toBeInTheDocument()

    // The grade is there: now the page shows what the server sent.
    await pass(5_000)
    expect(screen.queryByText(/You can leave this page/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: 'Your grade' })).toHaveLength(2)
  })

  test('shows points and level of each criterion with its reasons, as an estimate, and five corrections at first', async () => {
    await show({ first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' })
    expect(screen.getByText('14 of 20 points')).toBeVisible()
    expect(screen.getByText(/^Practice estimate/)).toBeVisible()
    const correctness = within(screen.getByRole('region', { name: /Grammar and spelling/ }))
    expect(correctness.getByText('2 of 5 points')).toBeVisible()
    expect(correctness.getByText('Why A2.')).toBeVisible()
    expect(correctness.getByText('Warum A2.').closest('[lang=de]')).not.toBeNull()
    expect(correctness.getByText(/weil ich bin krank/)).toBeVisible()

    expect(screen.getAllByText(/^besser/)).toHaveLength(5)
    await press('Show all 7 corrections')
    expect(screen.getAllByText(/^besser/)).toHaveLength(7)
    expect(screen.queryByText(/Model letter/)).not.toBeInTheDocument()

    const both = { ...empty, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice', second: letter({ id: 4, text, version: 2 }) }
    actions.beginSecondVersion.mockResolvedValue(both)
    actions.readWriting.mockResolvedValue(both)
    await press('Write the second version')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByRole('heading', { name: 'Your second version' })).toBeVisible()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    // What to change is at hand while writing.
    expect(screen.getAllByText(/^besser/).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Your second version' })).toHaveFocus()
    const help = screen.getByText('Your first version and its grade').closest('details')!
    expect(within(help).getByText('Why A2.')).toBeInTheDocument()
    expect(within(help).getByText(text)).toBeInTheDocument()
  })

  test('that is not about the task says why it has 0 points', async () => {
    await show({ first: letter({ grade: grade({ aboutTask: false }), state: 'done', text }), mode: 'practice' })
    expect(screen.getByText('0 of 20 points')).toBeVisible()
    expect(screen.getByText(/is not about the task/)).toBeVisible()
  })

  test('with too few words says so in our own words, as no AI has seen it, with the checklist and the model letter', async () => {
    await show({ first: letter({ grade: gradeOf(tooShortVerdict), state: 'done', text: 'Hallo.' }), mode: 'practice', model })
    expect(screen.getByRole('heading', { name: 'This letter is too short' })).toBeVisible()
    expect(screen.getByText(/at least 20 words/)).toBeVisible()
    expect(screen.queryByText(/Practice estimate|\bAI\b|\d+ points/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(5)
    expect(screen.getByText(model.text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write the second version' })).toBeVisible()
  })

  test('is compared with the second version, and then the model letter comes', async () => {
    const second = grade({ correctness: judged('B1') })
    const comparison = { change: 2, criteria: [{ change: 2, criterion: 'correctness' as const, first: 2, second: 4 }] }
    await show({ comparison, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice', model, second: letter({ grade: second, id: 4, state: 'done', text: 'zweite' }) })
    const compared = within(screen.getByRole('region', { name: 'Compared with your first version' }))
    expect(compared.getByText('2 points more than before')).toBeVisible()
    expect(compared.getByText('2 before, 4 now')).toBeVisible()
    expect(screen.getByText(model.text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write this letter from the beginning again' })).toBeVisible()
  })

  const reasons = Object.entries(enMessages.ExamWriting.failure.reasons)
  test.each(reasons)('without a grade says why and what to do, with a checklist and the model letter: %s', async (failure, said) => {
    await show({ first: letter({ failure: failure as never, state: 'failed', text }), mode: 'practice', model }, { kind: 'ask', provider: 'anthropic' })
    expect(screen.getByText(said)).toBeVisible()
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(5)
    expect(screen.getByText(model.text)).toBeInTheDocument()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write the second version' })).toBeVisible()
  })

  test('each reason has words of its own in both languages', () => {
    for (const messages of [enMessages, bnMessages]) expect(new Set(Object.values(messages.ExamWriting.failure.reasons)).size).toBe(reasons.length)
  })

  test('can be graded again after an error', async () => {
    actions.gradeLetterAgain.mockResolvedValue({ ...empty, first: letter({ state: 'waiting', text }) })
    await show({ first: letter({ failure: 'busy', state: 'failed', text }), mode: 'practice', model })
    await press('Ask for the grade again')
    expect(actions.gradeLetterAgain).toHaveBeenCalledWith(5, 9, 3)
    expect(screen.getByRole('heading', { name: 'Your letter is being graded' })).toBeVisible()
  })

  test('can be graded after all by whoever agrees later', async () => {
    actions.gradeLetterAgain.mockResolvedValue({ ...empty, first: letter({ state: 'waiting', text }) })
    await show({ first: letter({ failure: 'no-consent', state: 'failed', text }), mode: 'practice', model }, { kind: 'ask', provider: 'anthropic' })
    await press('Yes, have it graded by AI')
    expect(actions.agreeToAi).toHaveBeenCalledWith(5, 'anthropic')
    expect(actions.gradeLetterAgain).toHaveBeenCalledWith(5, 9, 3)
  })

  test('is there in Bangla too, with the German in German', async () => {
    await show({ first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' }, undefined, 'bn')
    expect(screen.getByRole('heading', { name: 'আপনার ফলাফল' })).toBeVisible()
    expect(screen.getAllByText(/^besser/)[0].closest('[lang=de]')).not.toBeNull()
  })
})

describeBothDesigns('a correction to practise (#147)', () => {
  const nebensaetze = { id: 4, name: 'Nebensätze', slug: 'subordinate-clauses' }
  const topics = [{ id: 4, name: 'Nebensätze' }, { id: 9, name: 'Satzstellung' }]
  const graded = (practice: LetterView['practice']) => ({
    first: letter({ grade: grade({ corrections: [correction(1), correction(2)] }), practice, state: 'done', text }),
    mode: 'practice' as const,
    topics,
  })
  const item = (number: number) => screen.getByText(`besser ${number}`).closest('li')!

  test('becomes a card on the tap, which can be taken back, without the focus going elsewhere', async () => {
    await show(graded([{ card: false, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]))
    const first = within(item(1))
    expect(first.getByRole('link', { name: 'Grammar: Nebensätze' })).toHaveAttribute('href', '/grammar/subordinate-clauses#exercises')
    expect(first.getByText('Nebensätze').closest('[lang=de]')).not.toBeNull()
    // The AI named its topic, so there is nothing to choose.
    expect(first.queryByRole('combobox')).not.toBeInTheDocument()

    actions.practiseCorrection.mockResolvedValue({ ...empty, ...graded([{ card: true, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]) })
    const button = first.getByRole('button', { name: 'Practise this' })
    button.focus()
    fireEvent.click(button)
    await pass()
    expect(actions.practiseCorrection).toHaveBeenCalledWith(5, 9, 3, 0, null)
    expect(first.getByText('In your review')).toBeVisible()
    expect(first.getByRole('button', { name: 'Take back' })).toHaveFocus()

    actions.takeBackCorrection.mockResolvedValue({ ...empty, ...graded([{ card: false, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]) })
    fireEvent.click(first.getByRole('button', { name: 'Take back' }))
    await pass()
    expect(actions.takeBackCorrection).toHaveBeenCalledWith(5, 9, 3, 0)
    expect(first.getByRole('button', { name: 'Practise this' })).toHaveFocus()
  })

  test('each button and topic choice is described by the passage of its own correction', async () => {
    await show(graded([{ card: false, choosable: false, topic: nebensaetze }, { card: true, choosable: true, topic: null }]))
    expect(within(item(1)).getByRole('button', { name: 'Practise this' })).toHaveAccessibleDescription('falsch 1')
    expect(within(item(2)).getByRole('button', { name: 'Take back' })).toHaveAccessibleDescription('falsch 2')
    expect(within(item(2)).getByRole('combobox', { name: 'Grammar topic (optional)' })).toHaveAccessibleDescription('falsch 2')
  })

  test('keeps its focus while the tap is on its way: a browser takes it from a disabled button', async () => {
    await show(graded([{ card: false, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]))
    let answer: (view: WritingView) => void = () => {}
    actions.practiseCorrection.mockReturnValue(new Promise<WritingView>((resolve) => (answer = resolve)))
    const button = within(item(1)).getByRole('button', { name: 'Practise this' })
    button.focus()
    fireEvent.click(button)
    await pass()
    expect(button).not.toBeDisabled()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    // A second tap meanwhile sends nothing more.
    fireEvent.click(button)
    expect(actions.practiseCorrection).toHaveBeenCalledTimes(1)
    await act(async () => answer({ ...empty, ...graded([{ card: true, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]) }))
    expect(within(item(1)).getByRole('button', { name: 'Take back' })).toHaveFocus()
  })

  test('without a topic from the AI, the learner may choose one from the list, or none', async () => {
    await show(graded([{ card: false, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]))
    const second = within(item(2))
    expect(second.queryByRole('link')).not.toBeInTheDocument()
    const choice = second.getByRole('combobox', { name: 'Grammar topic (optional)' })
    expect(within(choice).getAllByRole('option').map((option) => option.textContent)).toEqual(['None', 'Nebensätze', 'Satzstellung'])
    expect(choice).toHaveValue('')

    fireEvent.change(choice, { target: { value: '9' } })
    actions.practiseCorrection.mockResolvedValue({
      ...empty,
      ...graded([{ card: false, choosable: false, topic: nebensaetze }, { card: true, choosable: true, topic: { id: 9, name: 'Satzstellung', slug: 'word-order' } }]),
    })
    fireEvent.click(second.getByRole('button', { name: 'Practise this' }))
    await pass()
    expect(actions.practiseCorrection).toHaveBeenCalledWith(5, 9, 3, 1, 9)
    expect(second.getByRole('link', { name: 'Grammar: Satzstellung' })).toHaveAttribute('href', '/grammar/word-order#exercises')
    // The card's topic can still be changed: it is sent at once.
    expect(second.getByRole('combobox', { name: 'Grammar topic (optional)' })).toHaveValue('9')
    fireEvent.change(second.getByRole('combobox', { name: 'Grammar topic (optional)' }), { target: { value: '' } })
    await pass()
    expect(actions.practiseCorrection).toHaveBeenLastCalledWith(5, 9, 3, 1, null)
  })

  test('can be practised beside the second version, whose text stays as it is typed', async () => {
    const first = letter({ grade: grade({ corrections: [correction(1)] }), practice: [{ card: false, choosable: false, topic: nebensaetze }], state: 'done', text })
    const second = letter({ id: 4, text, version: 2 })
    await show({ first, mode: 'practice', second, topics })
    fireEvent.change(screen.getByRole('textbox', { name: 'Your letter' }), { target: { value: `${text} Neu.` } })
    actions.practiseCorrection.mockResolvedValue({ ...empty, first: { ...first, practice: [{ card: true, choosable: false, topic: nebensaetze }] }, mode: 'practice', second, topics })
    fireEvent.click(within(item(1)).getByRole('button', { name: 'Practise this' }))
    await pass()
    expect(actions.practiseCorrection).toHaveBeenCalledWith(5, 9, 3, 0, null)
    expect(within(item(1)).getByText('In your review')).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(`${text} Neu.`)
  })

  test('is there in Bangla too', async () => {
    await show(graded([{ card: true, choosable: false, topic: nebensaetze }, { card: false, choosable: true, topic: null }]), undefined, 'bn')
    expect(within(item(1)).getByRole('button', { name: 'ফিরিয়ে নিন' })).toBeVisible()
    expect(within(item(1)).getByRole('link', { name: 'ব্যাকরণ: Nebensätze' })).toBeVisible()
    expect(within(item(2)).getByRole('button', { name: 'এটি অনুশীলন করুন' })).toBeVisible()
  })
})

describeBothDesigns('a page that the browser or the site brings back', () => {
  test('shows the letter that was begun meanwhile, without moving the focus', async () => {
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ text }), mode: 'practice' })
    await show()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(document.body).toHaveFocus()
  })

  test('also when the browser kept all of it', async () => {
    await show()
    expect(screen.getByRole('button', { name: 'Plan and write' })).toBeVisible()
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ text }), mode: 'practice' })
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await pass()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
  })

  test('does not go back to what was asked for before the learner went on', async () => {
    let answer: (view: WritingView) => void = () => {}
    const begun = { ...empty, first: letter(), mode: 'practice' as const }
    actions.readWriting.mockResolvedValue(begun).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    await show()
    actions.beginWriting.mockResolvedValue(begun)
    await press('Plan and write')
    await act(async () => answer(empty))
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()
  })
})

describeBothDesigns('finding the way', () => {
  test('the focus goes to what is new, and stays where it is on a page that has just been opened', async () => {
    const waiting = { ...empty, first: letter({ state: 'waiting', text }), mode: 'practice' as const }
    const done = { ...empty, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' as const }
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: waiting })
    await show({ first: letter({ text }), mode: 'practice' }, { kind: 'ask', provider: 'anthropic' })
    expect(document.body).toHaveFocus()
    actions.readWriting.mockResolvedValue(done)
    await press('Hand in')
    expect(screen.getByRole('heading', { name: 'May an AI grade your letter?' })).toHaveFocus()
    await press('Yes, have it graded by AI')
    expect(screen.getByRole('heading', { name: 'Your letter is being graded' })).toHaveFocus()
    await pass(5_000)
    expect(screen.getByRole('heading', { name: 'Your grade' })).toHaveFocus()
    expect(screen.getAllByRole('status').map(({ textContent }) => textContent)).toContain('Your grade is here: 14 of 20 points.')
  })

  test('the same without a grade', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ failure: 'not-available', state: 'failed', text }), model } })
    await show({ first: letter({ text }), mode: 'practice' }, { kind: 'unavailable' })
    await press('Hand in')
    expect(screen.getByRole('heading', { name: 'There is no grade' })).toHaveFocus()
  })

  test('saving is seen but not read out, a problem is', async () => {
    await show({ first: letter(), mode: 'practice' })
    write('x')
    expect(screen.getByText('Saving…').closest('[role=status], [aria-live]')).toBeNull()
    await pass(2_000)
    expect(screen.getByText('Saved.').closest('[role=status], [aria-live]')).toBeNull()
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    write('xy')
    await pass(2_000)
    // In the player the bar above reads it out instead (#178).
    const problem = screen.getByText(/^Your text can't be saved right now/)
    if (isPlayer()) expect(screen.getByText('Not sent yet', { selector: '[role=status]' })).toBeInTheDocument()
    else expect(problem.closest('[role=status]')).not.toBeNull()
  })

  test('the clock says when 10, 5 and 1 minute are left', async () => {
    await show({ first: letter({ text }), mode: 'exam', secondsLeft: 11 * 60 })
    const said = () => screen.getAllByRole('status').map(({ textContent }) => textContent).filter((text) => text?.includes('left'))
    expect(said()).toEqual([])
    await pass(61_000)
    expect(said()).toEqual(['10 minutes left'])
    await pass(60_000)
    expect(said()).toEqual([])
    await pass(4 * 60_000)
    expect(said()).toEqual(['5 minutes left'])
    await pass(4 * 60_000)
    expect(said()).toEqual(['1 minute left'])
  })

  test('the clock goes by the server when the page is an old one', async () => {
    actions.readWriting.mockResolvedValue({ ...empty, first: letter({ text }), mode: 'exam', secondsLeft: 300 })
    await show({ first: letter({ text }), mode: 'exam', secondsLeft: 1_800 })
    await pass(600)
    expect(screen.getByRole('timer')).toHaveTextContent('5:00')
  })
})

describeBothDesigns('writing a letter again', () => {
  const finished = { first: letter({ failure: 'not-available', state: 'failed', text }), mode: 'practice' as const, model, second: letter({ failure: 'not-available', id: 4, state: 'failed', text: 'zweite', version: 2 }) }

  test('may be as in the exam this time', async () => {
    await show(finished)
    await press('Write this letter from the beginning again')
    expect(screen.getByRole('button', { name: 'Plan and write' })).toBeVisible()
    const anew = { ...empty, first: letter({ id: 5 }), mode: 'exam' as const, secondsLeft: 1_800 }
    actions.beginWriting.mockResolvedValue(anew)
    actions.readWriting.mockResolvedValue(anew)
    await press('Write as in the exam')
    expect(actions.beginWriting).toHaveBeenCalledWith(5, 9, 'exam')
    expect(screen.getByRole('timer')).toBeVisible()
  })

  test('leaves the earlier letters readable, with their grades', async () => {
    const earlier = [letter({ grade: grade(), id: 2, state: 'done', text: 'ganz früher geschrieben', version: 2 }), letter({ failure: 'busy', id: 1, state: 'failed', text: 'am Anfang' })]
    await show({ earlier, first: letter(), mode: 'practice' })
    const list = within(screen.getByRole('region', { name: 'What you wrote before' }))
    expect(list.getByText(/Jan 10, 2027.*Second version.*14 of 20 points/)).toBeVisible()
    expect(list.getByText(/First version.*no grade/)).toBeVisible()
    expect(list.getByText('ganz früher geschrieben')).toBeInTheDocument()
    expect(list.getAllByText('Why A2.')[0]).toBeInTheDocument()
  })

  test('is not offered for a task that is given no more', async () => {
    await show({ ...finished, isRetired: true })
    expect(screen.queryByRole('button', { name: 'Write this letter from the beginning again' })).not.toBeInTheDocument()
    expect(screen.getByText(/^This task is no longer given/)).toBeVisible()
  })

  test('without a grade of the first version has the checklist at hand', async () => {
    await show({ first: letter({ failure: 'busy', state: 'failed', text }), mode: 'practice', second: letter({ id: 4, text, version: 2 }) })
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(5)
    expect(screen.getByText('Your first version')).toBeVisible()
  })

  test('and have it graded after all, once an admin has switched AI on', async () => {
    await show({ first: letter({ failure: 'not-allowed', state: 'failed', text }), mode: 'practice', model })
    expect(screen.getByRole('button', { name: 'Ask for the grade again' })).toBeVisible()
  })
})

describeBothDesigns('the player around the letter', () => {
  test('in the player the bar says whether the text is saved, and holds the clock of the exam', async () => {
    await show({ first: letter(), mode: 'exam', secondsLeft: 1_800 })
    const bar = document.querySelector('.ds-pl-bar')
    expect(bar !== null).toBe(isPlayer())
    write('Sehr geehrte Frau Lorenz,')
    await pass(5_000)
    if (!bar) return void expect(screen.getByRole('timer')).toBeInTheDocument()
    expect(bar).toContainElement(screen.getByRole('timer', { name: 'Time left' }))
    expect(bar.querySelector('.ds-pl-save')).toHaveAttribute('data-state', 'saved')
    expect(screen.getByRole('heading', { level: 2, name: 'Write a letter' })).toBeInTheDocument()
  })
})

describeBothDesigns('a letter that is not kept (#178)', () => {
  const spoken = () => screen.queryAllByRole('status').map(({ textContent }) => textContent).filter(Boolean)

  test('is asked about before leaving, in the player only; where the browser keeps it, nothing is asked', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter(), mode: 'practice' })
    expect(asksBeforeLeaving()).toBe(false)
    // A text of its own for each design: what the browser would not store stays in memory between the two.
    write(`x ${isPlayer()}`)
    await pass(2_000)
    expect(asksBeforeLeaving()).toBe(isPlayer())
    full.mockRestore()
  })

  test('that the browser can not keep it either is read out, in the player too', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter(), mode: 'practice' })
    write(`y ${isPlayer()}`)
    await pass(2_000)
    const warning = screen.getByText(/^This browser can't keep it either/)
    expect(warning.closest('[role=status]')).not.toBeNull()
    // Only that line: the bar tells that the text is not sent, and the line that says so again is only seen.
    if (isPlayer()) {
      expect(spoken()).toEqual(['Not sent yet', warning.textContent])
      expect(screen.getByText(/^Your text can't be saved right now/).closest('[role=status]')).toBeNull()
    } else expect(spoken()).toHaveLength(1)
    full.mockRestore()
  })

  test('a save that fails is announced once', async () => {
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    await show({ first: letter(), mode: 'practice' })
    write('x')
    await pass(2_000)
    expect(spoken()).toEqual([isPlayer() ? 'Not sent yet' : expect.stringMatching(/can't be saved right now/)])
    expect(screen.getByText(/^Your text can't be saved right now/)).toBeVisible()
  })
})

describe('a letter typed without a connection, in the installable app (#169)', () => {
  test('waits in the outbox, says so, and says "Sent" once the server has it', async () => {
    const outbox = new Outbox(memoryStore(), {})
    const app = { account: 'marker-5', outbox }
    actions.readWriting.mockResolvedValue({ ...empty, first: letter(), mode: 'practice' })
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <OutboxContext.Provider value={app}>
          <WritingScreen account={5} offer={{ kind: 'agreed', provider: 'anthropic' }} view={{ ...empty, first: letter(), mode: 'practice' }} />
        </OutboxContext.Provider>
      </NextIntlClientProvider>,
    )
    await pass()

    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    write('Liebe Frau Lorenz')
    await pass(2_000)
    expect(screen.getByText('Saved on this device, sends when you’re online'.replace('’', "'"))).toBeVisible()
    expect((await outbox.state('marker-5')).waiting).toBe(1)

    actions.saveLetter.mockResolvedValue({ kind: 'saved' })
    await pass(6_000)
    expect(screen.getByText('Sent')).toBeVisible()
  })
})
