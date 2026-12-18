import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { FakeRecorder } from '@/features/shadowing/test-support'
import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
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
  sessionStorage.clear()
})

function open(shown: ConversationView = view(), locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <ConversationScreen account={7} createRecorder={() => recorder} view={shown} />
    </NextIntlClientProvider>,
  )
}
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }))
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('the conversation with the AI partner', () => {
  test('shows the situation, the points and what the examiner says, in German', () => {
    open(view({ conversation: null }))
    expect(screen.getByRole('heading', { level: 1, name: 'Einen Ausflug planen' })).toHaveAttribute('lang', 'de')
    expect(screen.getByText('Ihr Kurs macht einen Ausflug.')).toHaveAttribute('lang', 'de')
    expect(within(screen.getByRole('list', { name: 'The points on your sheet' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Wohin?', 'Wann?'])
    expect(screen.getByText('Sprechen Sie miteinander und planen Sie den Ausflug.')).toBeInTheDocument()
  })

  test('without AI says why, and offers practice with another person', () => {
    open(view({ conversation: null, offer: { kind: 'unavailable' } }))
    expect(screen.getByText(/AI is not switched on for your account/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'I begin' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Practise with a partner' })[0]).toHaveAttribute('href', '/en/exam/practise/speaking/9')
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
    const failed = (failure: string) => conversation({ turns: [turn(0, 'learner', 'Hallo!'), turn(1, 'partner', null, { failure, state: 'failed' })] })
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
})
