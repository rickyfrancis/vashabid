import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { gradeOf, tooShortVerdict, type Verdict } from './grade'
import { Refused } from './requests'
import type { GradingOffer, LetterView, WritingView } from './types'
import { WritingScreen } from './writing-screen'

const { actions } = vi.hoisted(() => ({
  actions: {
    agreeToAi: vi.fn(), beginSecondVersion: vi.fn(), beginWriting: vi.fn(), gradeLetterAgain: vi.fn(), handInLetter: vi.fn(), readWriting: vi.fn(), saveLetter: vi.fn(),
  },
}))
vi.mock('./requests', async (load) => ({ ...(await load<typeof import('./requests')>()), ...actions }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const text = 'Sehr geehrte Frau Lorenz, ich komme nicht, weil ich bin krank.'
const letter = (changes: Partial<LetterView> = {}): LetterView => ({
  failure: null, grade: null, id: 3, plan: { closing: '', greeting: '', points: ['', '', '', ''] }, revision: 'r0', state: 'draft', text: '', ...changes,
})
const empty: WritingView = {
  comparison: null, first: null, mode: null, model: null, second: null, secondsLeft: null,
  task: { id: 9, points: ['Grund', 'Dauer', 'Übung', 'Material'], situation: 'Schreiben Sie an Frau Lorenz.', topic: 'unterricht' },
}
const model = { explanation: { english: 'All four points are there.', german: 'Alle vier Punkte kommen vor.' }, text: 'Sehr geehrte Frau Lorenz, das Muster.' }
const judged = (level: string) => ({ level, quotes: ['weil ich bin krank'], reason: { english: `Why ${level}.`, german: `Warum ${level}.` } })
const correction = (number: number) => ({ better: `besser ${number}`, importance: 'high', quote: `falsch ${number}`, why: { english: `Because ${number}.`, german: `Darum ${number}.` } })
const grade = (changes = {}) =>
  gradeOf({ aboutTask: true, communication: judged('B1'), correctness: judged('A2'), corrections: [1, 2, 3, 4, 5, 6, 7].map(correction), task: judged('B1-good'), vocabulary: judged('A2-good'), ...changes } as Verdict)

function show(view: Partial<WritingView> = {}, offer: GradingOffer = { kind: 'agreed', provider: 'anthropic' }, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <WritingScreen offer={offer} view={{ ...empty, ...view }} />
    </NextIntlClientProvider>,
  )
}
const pass = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const press = async (name: RegExp | string) => {
  fireEvent.click(screen.getByRole('button', { name }))
  await pass()
}
const write = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Your letter' }), { target: { value } })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  for (const action of Object.values(actions)) action.mockReset()
  actions.saveLetter.mockResolvedValue({ kind: 'saved' })
  actions.agreeToAi.mockResolvedValue({ kind: 'agreed' })
})
afterEach(() => void vi.useRealTimers())

describe('writing a letter (#140)', () => {
  test('begins with the task, as practice or as in the exam', async () => {
    actions.beginWriting.mockResolvedValue({ ...empty, first: letter(), mode: 'practice' })
    show()
    expect(screen.getByText('Schreiben Sie an Frau Lorenz.')).toBeVisible()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(empty.task.points)
    expect(screen.getByText(/30 minutes, without help/)).toBeVisible()
    await press('Plan and write')
    expect(actions.beginWriting).toHaveBeenCalledWith(9, 'practice')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toBeVisible()
  })

  test('as practice has a plan, phrases and a word count, and is saved', async () => {
    show({ first: letter(), mode: 'practice' })
    for (const name of ['Greeting', 'Grund', 'Dauer', 'Übung', 'Material', 'Closing']) expect(screen.getByRole('textbox', { name })).toBeVisible()
    expect(screen.getByText('Phrases to look up')).toBeVisible()
    fireEvent.change(screen.getByRole('textbox', { name: 'Grund' }), { target: { value: 'krank' } })
    write('Sehr geehrte Frau Lorenz')
    expect(screen.getByText('4 words')).toBeVisible()
    await pass(2_000)
    expect(actions.saveLetter).toHaveBeenCalledWith(expect.objectContaining({ id: 3, letter: { plan: { closing: '', greeting: '', points: ['krank', '', '', ''] }, text: 'Sehr geehrte Frau Lorenz' } }))
    expect(screen.getByText('Saved.')).toBeVisible()
  })

  test('as in the exam has only the task and the clock, and ends when the time is up', async () => {
    show({ first: letter({ text }), mode: 'exam', secondsLeft: 90 })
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
    show({ first: letter(), mode: 'practice' })
    write('x')
    await pass(2_000)
    expect(screen.getByText(/^Your text can't be saved right now. Keep writing/)).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue('x')
  })
})

describe('a text that did not arrive', () => {
  test('when the time is up stays in view, and the page says so and goes on trying', async () => {
    actions.saveLetter.mockRejectedValue(new TypeError('Failed to fetch'))
    show({ first: letter({ text }), mode: 'exam', secondsLeft: 10 })
    write(`${text} Ende.`)
    await pass(12_000)
    expect(screen.getByRole('textbox')).toHaveValue(`${text} Ende.`)
    expect(screen.getByRole('alert')).toHaveTextContent(/^Time is up. Your last changes have not arrived yet/)
    actions.saveLetter.mockResolvedValue({ kind: 'saved' })
    await pass(10_000)
    expect(screen.getByRole('alert')).toHaveTextContent('Time is up. Hand in what you have.')
  })

  test.each([
    ['signed-out', /^You are not signed in any more/],
    ['switched-off', /^The exam area is switched off/],
  ] as const)('stays in view when handing in is refused: %s', async (why, said) => {
    actions.handInLetter.mockRejectedValue(new Refused(why))
    show({ first: letter({ text }), mode: 'practice' })
    await press('Hand in')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByText(said)).toBeVisible()
    expect(screen.queryByText(/Check your connection/)).not.toBeInTheDocument()
  })

  test('stays in view when the letter was handed in elsewhere, until the learner goes on', async () => {
    const other = { ...empty, first: letter({ grade: grade(), state: 'done', text: 'elsewhere' }), mode: 'practice' as const }
    actions.handInLetter.mockResolvedValue({ kind: 'closed', view: other })
    actions.readWriting.mockResolvedValue(other)
    show({ first: letter({ text }), mode: 'practice' })
    await press('Hand in')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByText(/^This letter has been handed in already/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Hand in' })).not.toBeInTheDocument()
    await press('Show the letter that was handed in')
    expect(screen.getByRole('heading', { name: 'Your grade' })).toBeVisible()
  })

  test.each(['signed-out', 'switched-off'] as const)('also stays when agreeing is refused: %s', async (why) => {
    actions.agreeToAi.mockRejectedValue(new Refused(why))
    show({ first: letter({ text }), mode: 'practice' }, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    await press('Yes, have it graded by AI')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByRole('alert')).toHaveTextContent(why === 'signed-out' ? /^You are not signed in/ : /^The exam area is switched off/)
  })
})

describe('asking before the AI is used', () => {
  const draft = { first: letter({ text }), mode: 'practice' as const }

  test('says what is sent, to whom, what for and for how long, and sends nothing before the answer', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ state: 'waiting', text }) } })
    show(draft, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    expect(actions.handInLetter).not.toHaveBeenCalled()
    const question = within(screen.getByRole('region', { name: 'May an AI grade your letter?' }))
    for (const said of [/^What is sent: your letter and the task/, /^To whom: Anthropic/, /^What for:/, /^How long: .*30 days.*USA/, /in the settings at any time/]) expect(question.getByText(said)).toBeVisible()
    expect(question.getByRole('link', { name: /privacy policy/ })).toHaveAttribute('href', '/privacy')

    await press('Yes, have it graded by AI')
    expect(actions.agreeToAi).toHaveBeenCalledWith('anthropic')
    expect(actions.handInLetter).toHaveBeenCalledWith(9, expect.objectContaining({ id: 3 }))
    expect(screen.getByRole('heading', { name: 'Your letter is being graded' })).toBeVisible()
  })

  test('goes on without AI for whoever says no', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ failure: 'no-consent', state: 'failed', text }), model } })
    show(draft, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    await press('No, go on without AI')
    expect(actions.agreeToAi).not.toHaveBeenCalled()
    expect(screen.getByText(/^You have not agreed/)).toBeVisible()
  })

  test('hands nothing in when agreeing failed', async () => {
    actions.agreeToAi.mockResolvedValue({ kind: 'failed' })
    show(draft, { kind: 'ask', provider: 'anthropic' })
    await press('Hand in')
    await press('Yes, have it graded by AI')
    expect(actions.handInLetter).not.toHaveBeenCalled()
    expect(screen.getByText(/^That did not work. Nothing was sent/)).toBeVisible()
  })

  test('does not ask where there is no AI', async () => {
    actions.handInLetter.mockResolvedValue({ kind: 'handed-in', view: { ...empty, first: letter({ failure: 'not-available', state: 'failed', text }), model } })
    show(draft, { kind: 'unavailable' })
    await press('Hand in')
    expect(screen.getByText(/^There is no AI here/)).toBeVisible()
  })
})

describe('a letter that was handed in', () => {
  test('may be left alone while it is graded, and the page finds the grade by itself', async () => {
    actions.readWriting.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ ...empty, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' })
    show({ first: letter({ state: 'running', text }), mode: 'practice' })
    expect(screen.getByText(/You can leave this page/)).toBeVisible()
    await pass(5_000)
    expect(screen.getByText(/can't ask for the grade right now/)).toBeVisible()
    await pass(5_000)
    expect(screen.getByRole('heading', { name: 'Your grade' })).toBeVisible()
    await pass(60_000)
    expect(actions.readWriting).toHaveBeenCalledTimes(2)
  })

  test('shows points and level of each criterion with its reasons, as an estimate, and five corrections at first', async () => {
    show({ first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' })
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

    actions.beginSecondVersion.mockResolvedValue({ ...empty, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice', second: letter({ id: 4, text }) })
    await press('Write the second version')
    expect(screen.getByRole('textbox', { name: 'Your letter' })).toHaveValue(text)
    expect(screen.getByRole('heading', { name: 'Your second version' })).toBeVisible()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    // What to change is at hand while writing.
    expect(screen.getAllByText(/^besser/).length).toBeGreaterThan(0)
  })

  test.each([
    ['too short', gradeOf(tooShortVerdict), /too short to be graded: 0 points/],
    ['about something else', grade({ aboutTask: false }), /is not about the task/],
  ])('says why it has 0 points: %s', (_why, zero, said) => {
    show({ first: letter({ grade: zero, state: 'done', text }), mode: 'practice' })
    expect(screen.getByText('0 of 20 points')).toBeVisible()
    expect(screen.getByText(said)).toBeVisible()
  })

  test('is compared with the second version, and then the model letter comes', () => {
    const second = grade({ correctness: judged('B1') })
    const comparison = { change: 2, criteria: [{ change: 2, criterion: 'correctness' as const, first: 2, second: 4 }] }
    show({ comparison, first: letter({ grade: grade(), state: 'done', text }), mode: 'practice', model, second: letter({ grade: second, id: 4, state: 'done', text: 'zweite' }) })
    const compared = within(screen.getByRole('region', { name: 'Compared with your first version' }))
    expect(compared.getByText('2 points more than before')).toBeVisible()
    expect(compared.getByText('2 before, 4 now')).toBeVisible()
    expect(screen.getByText(model.text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write this letter from the beginning again' })).toBeVisible()
  })

  const reasons = Object.entries(enMessages.ExamWriting.failure.reasons)
  test.each(reasons)('without a grade says why and what to do, with a checklist and the model letter: %s', async (failure, said) => {
    show({ first: letter({ failure: failure as never, state: 'failed', text }), mode: 'practice', model }, { kind: 'ask', provider: 'anthropic' })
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
    show({ first: letter({ failure: 'busy', state: 'failed', text }), mode: 'practice', model })
    await press('Ask for the grade again')
    expect(actions.gradeLetterAgain).toHaveBeenCalledWith(9, 3)
    expect(screen.getByRole('heading', { name: 'Your letter is being graded' })).toBeVisible()
  })

  test('can be graded after all by whoever agrees later', async () => {
    actions.gradeLetterAgain.mockResolvedValue({ ...empty, first: letter({ state: 'waiting', text }) })
    show({ first: letter({ failure: 'no-consent', state: 'failed', text }), mode: 'practice', model }, { kind: 'ask', provider: 'anthropic' })
    await press('Yes, have it graded by AI')
    expect(actions.agreeToAi).toHaveBeenCalledWith('anthropic')
    expect(actions.gradeLetterAgain).toHaveBeenCalledWith(9, 3)
  })

  test('is there in Bangla too, with the German in German', () => {
    show({ first: letter({ grade: grade(), state: 'done', text }), mode: 'practice' }, undefined, 'bn')
    expect(screen.getByRole('heading', { name: 'আপনার ফলাফল' })).toBeVisible()
    expect(screen.getAllByText(/^besser/)[0].closest('[lang=de]')).not.toBeNull()
  })
})
