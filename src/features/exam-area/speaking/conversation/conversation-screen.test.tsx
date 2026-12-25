import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { FakeRecorder } from '@/features/shadowing/test-support'
import { asksBeforeLeaving, describeBothDesigns, inDesign, isPlayer, openDialogs } from '@/test/designs'
import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import type { SpeakingCriterion, SpeakingGrade } from '../practice/grade'
import type { ConversationState, ConversationView, TurnView } from './types'

const requests = vi.hoisted(() => ({
  askPartnerAgain: vi.fn(),
  beginConversation: vi.fn(),
  endConversation: vi.fn(),
  gradeConversationAgain: vi.fn(),
  handInConversation: vi.fn(),
  readConversation: vi.fn(),
  sendTurn: vi.fn(),
}))
vi.mock('./requests', async (original) => ({ ...(await original<object>()), ...requests }))
const sending = vi.hoisted(() => ({ sendSpokenRecording: vi.fn() }))
vi.mock('../practice/send', () => sending)

const { ConversationScreen } = await import('./conversation-screen')

const task: ConversationView['task'] = {
  examiner: ['Sprechen Sie miteinander und planen Sie den Ausflug.'],
  id: 9,
  points: ['Wohin?', 'Wann?'],
  situation: 'Ihr Kurs macht einen Ausflug.',
  title: 'Einen Ausflug planen',
  topic: 'freizeit',
}
const turn = (index: number, speaker: TurnView['speaker'], text: null | string, more: Partial<TurnView> = {}): TurnView => ({
  canAskAgain: false,
  failure: null,
  index,
  speaker,
  spoken: false,
  state: text === null ? 'waiting' : 'done',
  text,
  ...more,
})
const conversation = (more: Partial<ConversationState> = {}): ConversationState => ({
  ending: null,
  failure: null,
  feedback: null,
  id: 3,
  partnerTurnsLeft: 20,
  recording: null,
  secondsLeft: null,
  state: 'draft',
  turns: [],
  ...more,
})
const view = (more: Partial<ConversationView> = {}): ConversationView => ({
  canTranscribe: true,
  conversation: conversation(),
  offer: { kind: 'agreed', provider: 'fake' },
  task,
  ...more,
})

let recorder: FakeRecorder
HTMLElement.prototype.scrollIntoView = () => {}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  recorder = new FakeRecorder()
  for (const request of Object.values(requests)) request.mockReset()
  sending.sendSpokenRecording.mockReset()
  vi.stubGlobal('isSecureContext', true)
  URL.createObjectURL = () => 'blob:1'
  URL.revokeObjectURL = () => {}
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function open(shown: ConversationView = view(), locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<ConversationScreen account={7} createRecorder={() => recorder} view={shown} />)}
    </NextIntlClientProvider>,
  )
}
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }))
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describeBothDesigns('the conversation with the AI partner', () => {
  test('shows the situation, the points and what the examiner says, in German', () => {
    open(view({ conversation: null }))
    expect(screen.getByRole('heading', { name: 'Einen Ausflug planen' })).toHaveAttribute('lang', 'de')
    expect(screen.getByText('Ihr Kurs macht einen Ausflug.')).toHaveAttribute('lang', 'de')
    expect(within(screen.getByRole('list', { name: 'The points on your sheet' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Wohin?', 'Wann?'])
    expect(screen.getByText('Sprechen Sie miteinander und planen Sie den Ausflug.')).toBeInTheDocument()
  })

  test('without AI says why, and offers practice with another person', () => {
    open(view({ conversation: null, offer: { kind: 'unavailable', reason: 'account' } }))
    expect(screen.getByText(/AI is not switched on for your account/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'I begin' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Practise with a partner' })[0]).toHaveAttribute('href', '/en/exams/dtz-b1/practise/speaking/9')
  })

  test('without AI on the site right now says just that, not that the account lacks it (fix 1, 7)', () => {
    open(view({ conversation: null, offer: { kind: 'unavailable', reason: 'now' } }))
    expect(screen.getByText(/The AI partner is not available right now/)).toBeInTheDocument()
    expect(screen.queryByText(/your account/)).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Practise with a partner' }).length).toBeGreaterThan(1)
  })

  test('asks for the agreement first, and offers practice with another person instead', () => {
    open(view({ conversation: null, offer: { kind: 'ask', provider: 'fake' } }))
    expect(screen.getByRole('region', { name: 'May an AI be your partner?' })).toBeInTheDocument()
    expect(screen.getByText(/the turns you type or say, as text, and the task. Never your recordings/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'I begin' })).toBeNull()
  })

  test('the learner chooses who begins', async () => {
    requests.beginConversation.mockResolvedValue({ kind: 'begun', view: view({ conversation: conversation({ turns: [turn(0, 'partner', null)] }) }) })
    open(view({ conversation: null }))
    click('My partner begins')
    await waitFor(() => expect(requests.beginConversation).toHaveBeenCalledWith(7, 9, 'partner'))
    expect(await screen.findByText('Your partner is thinking …')).toBeInTheDocument()
  })

  test('says when the conversations of the day are used up, and offers practice with another person', async () => {
    requests.beginConversation.mockResolvedValue({ kind: 'refused', reason: 'per-day', view: view({ conversation: null }) })
    open(view({ conversation: null }))
    click('I begin')
    expect(await screen.findByRole('alert')).toHaveTextContent(/5 conversations with the AI partner today/)
  })

  test('a typed turn is sent, the partner’s answer is asked for now and then and announced', async () => {
    const sent = conversation({ secondsLeft: 360, turns: [turn(0, 'learner', 'Wollen wir an den See fahren?'), turn(1, 'partner', null)] })
    requests.sendTurn.mockResolvedValue({ kind: 'sent', view: view({ conversation: sent }) })
    const answered = conversation({ secondsLeft: 350, turns: [sent.turns[0], turn(1, 'partner', 'Gute Idee! Wann fahren wir?')] })
    requests.readConversation.mockResolvedValue({ view: view({ conversation: answered }) })
    open()

    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Wollen wir an den See fahren?' } })
    click('Send')
    await waitFor(() => expect(requests.sendTurn).toHaveBeenCalledWith(7, 9, expect.objectContaining({ answer: 3, index: 0, recording: null, text: 'Wollen wir an den See fahren?' })))
    expect(await screen.findByText('Your partner is thinking …')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Your turn' })).toBeNull()

    await pass(2_000)
    expect(requests.readConversation).toHaveBeenCalledWith(7, 9)
    expect(await screen.findByText('Gute Idee! Wann fahren wir?', { selector: 'li *' })).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('status', { name: 'Your partner says' })).toHaveTextContent('Gute Idee! Wann fahren wir?')
    expect(screen.getByRole('textbox', { name: 'Your turn' })).toHaveValue('')
  })

  test('a turn said aloud is written down, corrected in the box and sent as the learner’s', async () => {
    const recording = { confirmed: false, failure: null, hasSound: true, heardText: 'Wollen wir an den See fahren', id: 41, revision: 'r-1', seconds: 3, soundUntil: '2026-12-25T09:00:00.000Z', text: 'Wollen wir an den See fahren', transcription: 'done' as const }
    requests.sendTurn.mockResolvedValue({ kind: 'sent', view: view({ conversation: conversation({ turns: [turn(0, 'learner', 'Wollen wir an den See fahren?', { spoken: true }), turn(1, 'partner', null)] }) }) })
    open(view({ conversation: conversation({ recording }) }))
    expect(screen.getByRole('button', { name: 'Record it again' })).toBeInTheDocument()
    expect(screen.getByLabelText('Your recording')).toHaveAttribute('src', '/en/exams/dtz-b1/practise/speaking/recordings/41')
    const box = screen.getByRole('textbox', { name: 'Your turn' })
    expect(box).toHaveValue('Wollen wir an den See fahren')
    fireEvent.change(box, { target: { value: 'Wollen wir an den See fahren?' } })
    click('Send')
    await waitFor(() => expect(requests.sendTurn).toHaveBeenCalledWith(7, 9, expect.objectContaining({ recording: 41, text: 'Wollen wir an den See fahren?' })))
  })

  test('without a speech service the learner types', () => {
    open(view({ canTranscribe: false }))
    expect(screen.queryByRole('button', { name: 'Record your turn' })).toBeNull()
    expect(screen.getByText('Type in German.')).toBeInTheDocument()
  })

  test('a turn whose answer got lost stays in the box and is sent again as the same turn', async () => {
    requests.sendTurn.mockRejectedValueOnce(new Error('offline'))
    requests.sendTurn.mockResolvedValueOnce({ kind: 'sent', view: view({ conversation: conversation({ turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null)] }) }) })
    open()
    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Hallo!' } })
    click('Send')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Your turn' })).toHaveValue('Hallo!')
    click('Send')
    await waitFor(() => expect(requests.sendTurn).toHaveBeenCalledTimes(2))
    const [first, second] = requests.sendTurn.mock.calls.map(([, , sent]) => sent.take)
    expect(second).toBe(first)
  })

  test('a partner’s turn that failed can be asked for again; at a limit the page offers practice with another person', async () => {
    const failed = (failure: string) => conversation({ turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null, { canAskAgain: failure === 'busy', failure, state: 'failed' })] })
    requests.askPartnerAgain.mockResolvedValue({ view: view({ conversation: conversation({ turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null)] }) }) })
    const { unmount } = open(view({ conversation: failed('busy') }))
    expect(screen.getByText(/Your partner did not answer/)).toBeInTheDocument()
    click('Ask your partner again')
    await waitFor(() => expect(requests.askPartnerAgain).toHaveBeenCalledWith(7, 9, 3, 1))
    unmount()

    open(view({ conversation: failed('account-limit') }))
    expect(screen.getByText(/used all of today’s AI requests/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask your partner again' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Practise with a partner' }).length).toBeGreaterThan(1)
  })

  test('a partner’s turn that can’t be asked for again any more: says so, and offers practice with another person (fix 1, L1)', () => {
    open(view({ conversation: conversation({ turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null, { failure: 'refused', state: 'failed' })] }) }))
    expect(screen.getByText(/can’t be asked again for this turn/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ask your partner again' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Practise with a partner' }).length).toBeGreaterThan(1)
  })

  test('after its end, a partner’s turn that failed offers nothing to ask, and the page asks the server nothing more (fix 1, 3 and 6)', async () => {
    open(view({ conversation: conversation({ ending: 'learner', turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null, { failure: 'timeout', state: 'failed' })] }) }))
    expect(screen.queryByRole('button', { name: 'Ask your partner again' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Get feedback' })).toBeInTheDocument()
    const unmount = open(view({ conversation: conversation({ ending: 'learner', turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null)] }) })).unmount
    await pass(5_000)
    expect(requests.readConversation).not.toHaveBeenCalled()
    unmount()
  })

  test('a turn sent in another window meanwhile: the text stays and says so, also while the partner answers there (fix 1, 2)', async () => {
    const before = [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo! Wohin fahren wir?')]
    const there = [...before, turn(2, 'learner', 'Am Samstag?'), turn(3, 'partner', null)]
    requests.sendTurn.mockResolvedValue({ kind: 'other-copy', view: view({ conversation: conversation({ turns: there }) }) })
    requests.readConversation.mockResolvedValue({ view: view({ conversation: conversation({ turns: [...there.slice(0, 3), turn(3, 'partner', 'Ja, gern.')] }) }) })
    open(view({ conversation: conversation({ turns: before }) }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Wir fahren an den See.' } })
    click('Send')
    expect(await screen.findByRole('alert')).toHaveTextContent('The conversation went on in another window.')
    await pass(2_000)
    expect(await screen.findByRole('textbox', { name: 'Your turn' })).toHaveValue('Wir fahren an den See.')
    const [first] = requests.sendTurn.mock.calls.map(([, , sent]) => sent)
    click('Send')
    await waitFor(() => expect(requests.sendTurn).toHaveBeenCalledTimes(2))
    // In its new place, as a new turn.
    const [, second] = requests.sendTurn.mock.calls.map(([, , sent]) => sent)
    expect([first.index, second.index]).toEqual([2, 4])
    expect(second.take).not.toBe(first.take)
  })

  test('a turn sent into a conversation that ended meanwhile: says it was not sent, and shows the text (fix 1, 2)', async () => {
    const turns = [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo! Wohin fahren wir?')]
    requests.sendTurn.mockResolvedValue({ kind: 'closed', view: view({ conversation: conversation({ ending: 'time', turns }) }) })
    open(view({ conversation: conversation({ turns }) }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Wir fahren an den See.' } })
    click('Send')
    expect(await screen.findByRole('alert')).toHaveTextContent('This conversation is over. Your text was not sent.')
    expect(screen.getByText('Wir fahren an den See.')).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('button', { name: 'Get feedback' })).toBeInTheDocument()
  })

  test('when the 6 minutes are over the page ends the conversation, and offers feedback (fix 1, 5)', async () => {
    const turns = [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo!')]
    requests.endConversation.mockResolvedValue({ view: view({ conversation: conversation({ ending: 'time', secondsLeft: 0, turns }) }) })
    open(view({ conversation: conversation({ secondsLeft: 2, turns }) }))
    await pass(3_000)
    await waitFor(() => expect(requests.endConversation).toHaveBeenCalledWith(7, 9, 3))
    expect(await screen.findByRole('button', { name: 'Get feedback' })).toBeInTheDocument()
  })

  test('a turn half typed when the 6 minutes are over stays to be read, with why it was not sent (fix 2, N3)', async () => {
    const turns = [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo!')]
    requests.endConversation.mockResolvedValue({ view: view({ conversation: conversation({ ending: 'time', secondsLeft: 0, turns }) }) })
    open(view({ conversation: conversation({ secondsLeft: 2, turns }) }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Und wir fahren mit dem' } })
    await pass(3_000)
    expect(await screen.findByRole('alert')).toHaveTextContent('This conversation is over. Your text was not sent.')
    expect(screen.getByText('Und wir fahren mit dem')).toHaveAttribute('lang', 'de')
    expect(screen.queryByRole('textbox', { name: 'Your turn' })).toBeNull()
  })

  test('ends with a clear end, then offers feedback', async () => {
    requests.handInConversation.mockResolvedValue({ kind: 'handed-in', view: view({ conversation: conversation({ ending: 'settled', state: 'waiting', turns: [] }) }) })
    open(view({ conversation: conversation({ ending: 'settled', turns: [turn(0, 'learner', 'Samstag, See, Zug.'), turn(1, 'partner', 'Gut, alles klar.')] }) }))
    expect(screen.getByText('Every point is agreed: the conversation is over.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Your turn' })).toBeNull()
    click('Get feedback')
    await waitFor(() => expect(requests.handInConversation).toHaveBeenCalledWith(7, 9, 3))
  })

  test('the learner can end it at any time', async () => {
    requests.endConversation.mockResolvedValue({ view: view({ conversation: conversation({ ending: 'learner', turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo!')] }) }) })
    open(view({ conversation: conversation({ secondsLeft: 200, turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo!')] }) }))
    expect(screen.getByText('3:20 left')).toBeInTheDocument()
    click('End the conversation')
    expect(await screen.findByText('You ended the conversation.')).toBeInTheDocument()
  })

  test('has every text in Bangla too, and keeps the task and the conversation German', () => {
    open(view({ conversation: conversation({ turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', 'Hallo, wie geht’s?')] }) }), 'bn')
    expect(screen.getByText('Hallo, wie geht’s?')).toHaveAttribute('lang', 'de')
    expect(document.body.textContent).not.toMatch(/ExamConversation\./)
    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })

  describe('afterwards', () => {
    const judged = (criterion: SpeakingCriterion, level: 'A2' | 'B1', points: number, max: number) => ({ criterion, level, max, points, quotes: ['wir nehmen den Bus'], reason: { english: 'Clear suggestions.', german: 'Klare Vorschläge.' } })
    const grade: SpeakingGrade = {
      better: [{ better: 'Wollen wir am Samstag zusammen an den See fahren?', quote: 'Wollen wir am Samstag an den See fahren?', why: { english: 'Zusammen.', german: 'Zusammen.' } }],
      criteria: [judged('3', 'B1', 16, 20), judged('fluency', 'B1', 8, 10), judged('correctness', 'A2', 6, 15), judged('vocabulary', 'B1', 12, 15)],
      mistakes: [],
      zero: null,
    }
    const said = [turn(0, 'learner', 'Wollen wir am Samstag an den See fahren?'), turn(1, 'partner', 'Gute Idee. Wie fahren wir hin?')]
    const feedback = (more: Partial<NonNullable<ConversationState['feedback']>> = {}) => ({
      again: [{ ...grade.better[0], difference: [], failure: null, recording: null, said: null, transcription: null }],
      grade: null,
      phrases: [
        { phrases: [{ card: true, english: 'How about we …?', german: 'Wie wäre es, wenn wir …?' }], purpose: 'suggest' as const },
        { phrases: [{ card: false, english: 'What do you think?', german: 'Was meinst du?' }], purpose: 'ask-back' as const },
      ],
      ...more,
    })

    test('with AI: a practice estimate per criterion of Teil 3, a sentence to say again, the conversation and useful phrases', () => {
      open(view({ conversation: conversation({ ending: 'settled', feedback: feedback({ grade }), state: 'done', turns: said }) }))
      expect(screen.getByText('Planning together')).toBeInTheDocument()
      expect(screen.getByText(/practice estimate/i)).toBeInTheDocument()
      expect(screen.getByText('Wollen wir am Samstag zusammen an den See fahren?')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Your conversation' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Making a suggestion' })).toBeInTheDocument()
      expect(screen.getByText('Wie wäre es, wenn wir …?')).toHaveAttribute('lang', 'de')
      expect(screen.getByRole('link', { name: 'Practise exam phrases as phrase cards in your reviews' })).toHaveAttribute('href', '/en/review')
      expect(screen.getByText(/Pronunciation is not graded here/)).toBeInTheDocument()
    })

    test('without AI: the conversation and the phrases, no grade, and why', () => {
      open(view({ conversation: conversation({ ending: 'learner', failure: 'not-allowed', feedback: feedback({ again: [] }), state: 'failed', turns: said }) }))
      expect(screen.getByText(/AI is not switched on for your account\. Read your conversation/)).toBeInTheDocument()
      expect(screen.queryByText('Planning together')).toBeNull()
      expect(screen.queryByRole('button', { name: 'Ask for the grade again' })).toBeNull()
      expect(screen.getByRole('heading', { name: 'Useful phrases' })).toBeInTheDocument()
    })

    test.each([
      ['used up the conversations of the day', { kind: 'refused', reason: 'per-day' }, /5 conversations with the AI partner today/],
      ['no AI any more', { kind: 'refused', reason: 'unavailable', offer: { kind: 'unavailable', reason: 'now' } }, /not available right now/],
    ])('practising again, having %s: says so, and stays where the learner chooses (fix 1, 1)', async (_why, refused, says) => {
      const done = conversation({ ending: 'settled', feedback: feedback({ grade }), state: 'done', turns: said })
      const { offer, ...result } = refused as { kind: string; offer?: ConversationView['offer']; reason: string }
      requests.beginConversation.mockResolvedValue({ ...result, view: view({ conversation: done, ...(offer && { offer }) }) })
      open(view({ conversation: done }))
      click('Practise again')
      click('I begin')
      expect(await screen.findByText(says)).toBeInTheDocument()
      expect(screen.queryByText('Planning together')).toBeNull()
      expect(screen.getAllByRole('link', { name: 'Practise with a partner' }).length).toBeGreaterThan(1)
    })

    test('practising again asks once more who begins', async () => {
      open(view({ conversation: conversation({ ending: 'settled', feedback: feedback({ grade }), state: 'done', turns: said }) }))
      click('Practise again')
      expect(screen.getByRole('button', { name: 'My partner begins' })).toBeInTheDocument()
      requests.beginConversation.mockResolvedValue({ kind: 'begun', view: view({ conversation: conversation({ id: 4, turns: [turn(0, 'partner', null)] }) }) })
      click('My partner begins')
      await waitFor(() => expect(requests.beginConversation).toHaveBeenCalledWith(7, 9, 'partner'))
      expect(await screen.findByText('Your partner is thinking …')).toBeInTheDocument()
    })
  })
})

describeBothDesigns('leaving the conversation with something unsent (#178)', () => {
  test('a typed turn that was not sent is asked about, in the player only', () => {
    open()
    expect(asksBeforeLeaving()).toBe(false)
    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Hallo!' } })
    expect(asksBeforeLeaving()).toBe(isPlayer())
  })

  test('with a draft and a recording, Back once asks once, and Stay leaves nothing open', async () => {
    const pushed = vi.spyOn(history, 'pushState')
    open()
    fireEvent.change(screen.getByRole('textbox', { name: 'Your turn' }), { target: { value: 'Hallo!' } })
    click('Record your turn')
    act(() => recorder.heard?.onStart())
    await pass(1_000)
    expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument()
    expect(pushed).toHaveBeenCalledTimes(isPlayer() ? 1 : 0)
    act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: null })))
    expect(openDialogs()).toBe(isPlayer() ? 1 : 0)
    if (isPlayer()) click('Stay')
    expect(openDialogs()).toBe(0)
    pushed.mockRestore()
  })
})
