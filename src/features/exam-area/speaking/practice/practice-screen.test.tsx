import { NextIntlClientProvider } from 'next-intl'
import { describe, afterEach, beforeEach, expect, test, vi } from 'vitest'

import { FakeRecorder } from '@/features/shadowing/test-support'
import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import type { AnswerView, FeedbackView, GradingOffer, PracticeView, RecordingView } from './types'

const requests = vi.hoisted(() => ({
  beginPractice: vi.fn(),
  correctTranscript: vi.fn(),
  gradeSpokenAgain: vi.fn(),
  handInSpoken: vi.fn(),
  readPractice: vi.fn(),
  transcribeAgain: vi.fn(),
}))
vi.mock('./requests', async (original) => ({ ...(await original<object>()), ...requests }))
const finishing = vi.hoisted(() => ({ finishSpeakingTask: vi.fn() }))
vi.mock('../actions', () => finishing)
const sending = vi.hoisted(() => ({ sendSpokenRecording: vi.fn() }))
vi.mock('./send', () => sending)

const { SpeakingPractice } = await import('./practice-screen')
const { Outbox, memoryStore } = await import('@/features/installable-app/outbox/outbox')
const { OutboxContext } = await import('@/features/installable-app/outbox-context')

const task: PracticeView['task'] = {
  id: 9,
  part: 'sprechen-1',
  photo: null,
  points: ['Name', 'Wohnort'],
  steps: [{ model: ['Ich heiße Ada und wohne in Köln.'], question: 'Bitte stellen Sie sich vor.', stage: '1A' }],
  title: 'Sich vorstellen',
  topic: 'person',
}
const recording = (more: Partial<RecordingView> = {}): RecordingView => ({
  confirmed: false,
  failure: null,
  hasSound: true,
  heardText: null,
  id: 40,
  revision: null,
  seconds: 12,
  soundUntil: '2026-12-25T09:00:00.000Z',
  text: null,
  transcription: 'waiting',
  ...more,
})
const answer = (more: Partial<AnswerView> = {}): AnswerView => ({
  failure: null,
  feedback: null,
  id: 3,
  state: 'draft',
  stepCount: 2,
  steps: [{ index: 0, question: 'Bitte stellen Sie sich vor.', recording: null, stage: '1A' }],
  ...more,
})
const view = (more: Partial<PracticeView> = {}): PracticeView => ({ answer: answer(), canTranscribe: true, task, ...more })
const heard = (text = 'Ich heisse Ada.') => recording({ heardText: text, revision: 'r-1', text, transcription: 'done' })

let recorder: FakeRecorder
// jsdom has no layout.
HTMLElement.prototype.scrollIntoView = () => {}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  recorder = new FakeRecorder()
  for (const request of Object.values(requests)) request.mockReset()
  sending.sendSpokenRecording.mockReset()
  finishing.finishSpeakingTask.mockReset().mockResolvedValue(true)
  vi.stubGlobal('isSecureContext', true)
  URL.createObjectURL = () => 'blob:1'
  URL.revokeObjectURL = () => {}
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function open(
  shown: PracticeView = view(),
  { locale = 'en', mock, offer = { kind: 'unavailable' } }: { locale?: 'bn' | 'en'; mock?: number; offer?: GradingOffer } = {},
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<SpeakingPractice account={7} createRecorder={() => recorder} mock={mock} offer={offer} view={shown} />)}
    </NextIntlClientProvider>,
  )
}
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }))
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
async function speak(seconds: number) {
  click('Start recording')
  act(() => recorder.heard?.onStart())
  await pass(seconds * 1000)
  click('Stop recording')
  act(() => recorder.heard?.onStop(new Blob([new Uint8Array(8)], { type: 'audio/webm' })))
}

describeBothDesigns('without a speech service (#170)', () => {
  test('says that nothing can be written down, and still leads to the task for two', () => {
    open(view({ answer: null, canTranscribe: false }))
    expect(screen.getByText(/Writing down what you say is not available/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practise with a partner' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/speaking/9')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })

  test('the learner records, listens back and compares with the model answer; nothing leaves the device, and the task counts as practised by itself', async () => {
    open(view({ answer: null, canTranscribe: false }))
    expect(screen.getByText('Bitte stellen Sie sich vor.')).toHaveAttribute('lang', 'de')
    expect(screen.queryByText('Ich heiße Ada und wohne in Köln.')).toBeNull()
    expect(finishing.finishSpeakingTask).not.toHaveBeenCalled()

    await speak(5)
    expect(document.querySelector('audio')).toHaveAttribute('src', 'blob:1')
    expect(screen.getByText('Ich heiße Ada und wohne in Köln.')).toHaveAttribute('lang', 'de')
    expect(sending.sendSpokenRecording).not.toHaveBeenCalled()

    await waitFor(() => expect(screen.getByText('Kept as practised today, without a transcript.')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'I have practised this task' })).toBeNull()
    // Another recording of the same visit counts nothing more.
    click('Record again')
    act(() => recorder.heard?.onStart())
    await pass(2000)
    click('Stop recording')
    act(() => recorder.heard?.onStop(new Blob([new Uint8Array(8)], { type: 'audio/webm' })))
    expect(finishing.finishSpeakingTask).toHaveBeenCalledExactlyOnceWith(9)
  })

  test('says so when the task could not be kept as practised, and lets the learner try again', async () => {
    finishing.finishSpeakingTask.mockResolvedValueOnce(false)
    open(view({ answer: null, canTranscribe: false }))
    await speak(3)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('could not be kept'))
    click('I have practised this task')
    await waitFor(() => expect(screen.getByText('Kept as practised today, without a transcript.')).toBeInTheDocument())
  })

  test('is in Bangla too, with the German words as they are', async () => {
    open(view({ answer: null, canTranscribe: false }), { locale: 'bn' })
    click('রেকর্ড শুরু করুন')
    act(() => recorder.heard?.onStart())
    await pass(3000)
    click('রেকর্ড থামান')
    act(() => recorder.heard?.onStop(new Blob([new Uint8Array(8)], { type: 'audio/webm' })))
    expect(screen.getByText('Ich heiße Ada und wohne in Köln.')).toBeInTheDocument()
    expect(screen.queryByText(/I have practised|Your recording|model answer/i)).toBeNull()
  })

  test('an old recording without a transcript counts nothing by being looked at; it can still be counted by hand', async () => {
    open(view({ answer: answer({ steps: [{ ...answer().steps[0], recording: recording({ failure: 'failed', transcription: 'failed' }) }] }) }))
    expect(document.querySelector('audio')).toHaveAttribute('src', '/en/exams/dtz-b1/practise/speaking/recordings/40')
    expect(screen.getByText('Ich heiße Ada und wohne in Köln.')).toBeInTheDocument()
    expect(finishing.finishSpeakingTask).not.toHaveBeenCalled()
    click('I have practised this task')
    await waitFor(() => expect(finishing.finishSpeakingTask).toHaveBeenCalledWith(9))
  })

  test('a recording made now whose transcript fails counts the task by itself', async () => {
    sending.sendSpokenRecording.mockResolvedValue({ id: 40, kind: 'recorded' })
    requests.readPractice.mockResolvedValue(view({ answer: answer({ steps: [{ ...answer().steps[0], recording: recording({ failure: 'failed', transcription: 'failed' }) }] }) }))
    open()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    await pass(3000)
    click('Stop recording')
    act(() => recorder.heard?.onStop(new Blob([new Uint8Array(8)], { type: 'audio/webm' })))
    await waitFor(() => expect(finishing.finishSpeakingTask).toHaveBeenCalledExactlyOnceWith(9))
  })
})

describeBothDesigns('recording', () => {
  test('asks one question at a time, with a clock, and sends what was said', async () => {
    sending.sendSpokenRecording.mockResolvedValue({ id: 40, kind: 'recorded' })
    requests.readPractice.mockResolvedValue(view({ answer: answer({ steps: [{ ...answer().steps[0], recording: recording() }] }) }))
    open()
    expect(screen.getByText('Bitte stellen Sie sich vor.')).toHaveAttribute('lang', 'de')
    expect(screen.queryByText('Und was kochen Sie gern?')).toBeNull()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    await pass(5000)
    expect(screen.getByText('0:05 of 2:00')).toBeInTheDocument()
    click('Stop recording')
    act(() => recorder.heard?.onStop(new Blob([new Uint8Array(8)], { type: 'audio/webm' })))
    await waitFor(() => expect(screen.getByText(/Writing down what you said/)).toBeInTheDocument())
    expect(sending.sendSpokenRecording).toHaveBeenCalledWith(expect.objectContaining({ answer: 3, index: 0, kind: 'step', locale: 'en', seconds: 5, take: expect.any(String) }))
  })

  test('says the time only when asked, not every second', async () => {
    open()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Recording')
    await pass(7000)
    expect(status).toHaveTextContent('Recording')
    click('How long have I spoken?')
    expect(status).toHaveTextContent('0:07 of 2:00')
  })

  test('keeps the recording in the page until the server has it, and sends the same take again', async () => {
    sending.sendSpokenRecording.mockResolvedValueOnce('lost-connection').mockResolvedValueOnce({ id: 40, kind: 'recorded' })
    requests.readPractice.mockResolvedValue(view({ answer: answer({ steps: [{ ...answer().steps[0], recording: recording() }] }) }))
    open()
    await speak(4)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/It is still here/))
    click('Send again')
    await waitFor(() => expect(sending.sendSpokenRecording).toHaveBeenCalledTimes(2))
    const [[first], [second]] = sending.sendSpokenRecording.mock.calls
    expect(second.take).toBe(first.take)
    expect(second.recording).toBe(first.recording)
  })
})

describe('a recording without a connection, in the installable app (#169)', () => {
  test('waits on this device and is sent from the outbox when the connection is back, and the page goes on then', async () => {
    sending.sendSpokenRecording.mockResolvedValueOnce('lost-connection')
    const sentFromOutbox = vi.fn(async () => 'sent' as const)
    const outbox = new Outbox(memoryStore(), { recording: sentFromOutbox })
    requests.readPractice.mockResolvedValue(view({ answer: answer({ steps: [{ ...answer().steps[0], recording: recording() }] }) }))
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <OutboxContext.Provider value={{ account: 'k1', outbox }}>
          <SpeakingPractice account={7} createRecorder={() => recorder} offer={{ kind: 'unavailable' }} view={view()} />
        </OutboxContext.Provider>
      </NextIntlClientProvider>,
    )
    await speak(4)

    await waitFor(() => expect(screen.getByText("Saved on this device, sends when you're online")).toBeInTheDocument())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull()
    expect((await outbox.state('k1')).waiting).toBe(1)

    expect(requests.readPractice).not.toHaveBeenCalled()
    await act(async () => outbox.flush('k1'))

    expect(sentFromOutbox).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(requests.readPractice).toHaveBeenCalled())
    expect(screen.queryByText("Saved on this device, sends when you're online")).toBeNull()
  })
})

describe('a recording that the outbox sends at once', () => {
  test('keeps saying "Sent", not "Saved on this device"', async () => {
    sending.sendSpokenRecording.mockResolvedValueOnce('lost-connection')
    const outbox = new Outbox(memoryStore(), { recording: async () => 'sent' })
    const add = outbox.add.bind(outbox)
    outbox.add = async (item) => {
      const id = await add(item)
      await outbox.flush(item.account)
      return id
    }
    requests.readPractice.mockResolvedValue(view())
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <OutboxContext.Provider value={{ account: 'k1', outbox }}>
          <SpeakingPractice account={7} createRecorder={() => recorder} offer={{ kind: 'unavailable' }} view={view()} />
        </OutboxContext.Provider>
      </NextIntlClientProvider>,
    )
    await speak(4)

    await waitFor(() => expect(screen.getByText('Sent')).toBeInTheDocument())
    expect(screen.queryByText("Saved on this device, sends when you're online")).toBeNull()
  })
})

describeBothDesigns('the transcript', () => {
  const withTranscript = (more: Partial<RecordingView> = {}) => view({ answer: answer({ steps: [{ ...answer().steps[0], recording: { ...heard(), ...more } }] }) })

  test('can be corrected beside the recording, and says what the speech recognition may have done', async () => {
    requests.correctTranscript.mockResolvedValue({ kind: 'saved' })
    requests.readPractice.mockResolvedValue(withTranscript({ confirmed: true, hasSound: false, text: 'Ich heiße Ada.' }))
    open(withTranscript())
    expect(screen.getByLabelText('Your recording')).toHaveAttribute('src', '/en/exams/dtz-b1/practise/speaking/recordings/40')
    expect(screen.getByText(/may have corrected some of your mistakes/)).toBeInTheDocument()
    expect(screen.getByText(/"ss" for "ß"/)).toBeInTheDocument()
    const box = screen.getByRole('textbox', { name: 'What you said' })
    expect(box).toHaveAttribute('lang', 'de')
    fireEvent.change(box, { target: { value: 'Ich heiße Ada.' } })
    click('This is what I said')
    await waitFor(() => expect(requests.correctTranscript).toHaveBeenCalledWith(7, { base: 'r-1', recording: 40, revision: expect.any(String), text: 'Ich heiße Ada.' }))
    await waitFor(() => expect(screen.getByText('Ich heiße Ada.')).toBeInTheDocument())
  })

  test('a save whose answer got lost is sent again as the same save, so it is not taken for another window (fix 1)', async () => {
    requests.correctTranscript.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce({ kind: 'saved' }).mockResolvedValueOnce({ kind: 'saved' })
    requests.readPractice.mockResolvedValue(withTranscript())
    open(withTranscript())
    fireEvent.change(screen.getByRole('textbox', { name: 'What you said' }), { target: { value: 'Ich heiße Ada!' } })
    click('This is what I said')
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    click('This is what I said')
    await waitFor(() => expect(requests.correctTranscript).toHaveBeenCalledTimes(2))
    const [first, again] = requests.correctTranscript.mock.calls.map(([, sent]) => sent)
    expect(again).toEqual(first)
    // Once it is saved, the next save is a new one.
    click('This is what I said')
    await waitFor(() => expect(requests.correctTranscript).toHaveBeenCalledTimes(3))
    expect(requests.correctTranscript.mock.calls[2][1].revision).not.toBe(first.revision)
  })

  test('changed in another window meanwhile: both texts are shown, and nothing is overwritten without asking', async () => {
    requests.correctTranscript.mockResolvedValueOnce({ kind: 'other-copy', revision: 'r-2', text: 'Ich heiße Ada Lovelace.' }).mockResolvedValueOnce({ kind: 'saved' })
    requests.readPractice.mockResolvedValue(withTranscript({ confirmed: true, text: 'Ich heiße Ada!' }))
    open(withTranscript())
    fireEvent.change(screen.getByRole('textbox', { name: 'What you said' }), { target: { value: 'Ich heiße Ada!' } })
    click('This is what I said')
    await waitFor(() => expect(screen.getByText('Ich heiße Ada Lovelace.')).toBeInTheDocument())
    expect(screen.getByRole('textbox', { name: 'What you said' })).toHaveValue('Ich heiße Ada!')
    click('Keep my text')
    await waitFor(() => expect(requests.correctTranscript).toHaveBeenLastCalledWith(7, expect.objectContaining({ base: 'r-2', text: 'Ich heiße Ada!' })))
  })

  test('a transcription that failed can be asked for again', async () => {
    requests.transcribeAgain.mockResolvedValue(withTranscript({ transcription: 'waiting' }))
    open(withTranscript({ failure: 'failed', heardText: null, text: null, transcription: 'failed' }))
    click('Try again')
    await waitFor(() => expect(requests.transcribeAgain).toHaveBeenCalledWith(7, 9, 40, undefined))
  })

  test('asked for again too often lately, it says so (fix 1)', async () => {
    const { Refused } = await import('../../ask-page')
    requests.transcribeAgain.mockRejectedValue(new Refused('too-many' as never))
    open(withTranscript({ failure: 'failed', heardText: null, text: null, transcription: 'failed' }))
    click('Try again')
    expect(await screen.findByRole('alert')).toHaveTextContent(/a great many times in the last hour/)
  })
})

describeBothDesigns('feedback', () => {
  const feedback: FeedbackView = {
    again: [],
    checklist: ['Name', 'Wohnort'],
    grade: null,
    measures: { longestPause: 2.6, longPauses: 1, words: 40, wordsPerMinute: 96 },
    steps: [{ model: ['Ich heiße Mia und wohne in Halle.'], question: 'Bitte stellen Sie sich vor.', stage: '1A', text: 'Ich heiße Ada.' }],
  }

  test('once every text is confirmed it can be asked for', async () => {
    requests.handInSpoken.mockResolvedValue({ kind: 'handed-in', view: view({ answer: answer({ failure: 'not-allowed', feedback, state: 'failed' }) }) })
    open(view({ answer: answer({ stepCount: 1, steps: [{ ...answer().steps[0], recording: { ...heard(), confirmed: true } }] }) }))
    click('Get feedback')
    await waitFor(() => expect(requests.handInSpoken).toHaveBeenCalledWith(7, 9, 3, undefined))
    expect(await screen.findByText('96 words per minute')).toBeInTheDocument()
  })

  test('without AI: what was said, the checklist, the speed and a model answer', () => {
    open(view({ answer: answer({ failure: 'not-allowed', feedback, state: 'failed' }) }))
    expect(screen.getByText('1 pause of 2 seconds or longer')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Did you say something about …' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Name', 'Wohnort'])
    expect(screen.getByText('Ich heiße Mia und wohne in Halle.')).toHaveAttribute('lang', 'de')
    expect(screen.getByText(/AI is not switched on for your account/)).toBeInTheDocument()
  })

  test('with a grade: points of each criterion as a practice estimate, and why pronunciation has none', () => {
    const judged = (criterion: string, level: string, max: number, points: number) => ({ criterion, level, max, points, quotes: ['Ich heiße'], reason: { english: 'Clear.', german: 'Klar.' } })
    const grade = {
      better: [{ better: 'Ich heiße Ada und wohne in Kassel.', quote: 'Ich heiße Ada.', why: { english: 'More.', german: 'Mehr.' } }],
      criteria: [judged('1A', 'B1', 5, 4), judged('1B', 'A2', 5, 2), judged('fluency', 'B1', 10, 8), judged('correctness', 'A2', 15, 6), judged('vocabulary', 'B1', 15, 12)],
      mistakes: [{ better: 'ich wohne', quote: 'ich wohnen', why: { english: 'Verb.', german: 'Verb.' } }],
      zero: null,
    }
    const again = grade.better.map((better) => ({ ...better, difference: [], failure: null, recording: null, said: null, transcription: null }))
    open(view({ answer: answer({ feedback: { ...feedback, again, grade: grade as FeedbackView['grade'] }, state: 'done' }) }))
    expect(screen.getByText('32 of 50 points')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Practice estimate' })).toBeInTheDocument()
    expect(screen.getByText(/not been compared with real exam results/)).toBeInTheDocument()
    expect(screen.getByText(/Pronunciation is not graded here/)).toBeInTheDocument()
    expect(screen.getByText(/At least 1 grammar mistake/)).toBeInTheDocument()
    expect(screen.getByText('Ich heiße Ada und wohne in Kassel.')).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('button', { name: 'Say it again' })).toBeInTheDocument()
  })

  test('a finished answer, graded or not, leads to practising the task again (fix 1)', async () => {
    requests.beginPractice.mockResolvedValue(view({ answer: answer({ id: 4 }) }))
    for (const finished of [answer({ failure: 'not-allowed', feedback, state: 'failed' }), answer({ feedback, state: 'done' })]) {
      const { unmount } = open(view({ answer: finished }))
      expect(screen.getByRole('button', { name: 'Practise again' })).toBeInTheDocument()
      unmount()
    }
    // Not while the grade is on its way, nor without a speech service.
    for (const shown of [view({ answer: answer({ feedback, state: 'waiting' }) }), view({ answer: answer({ feedback, state: 'done' }), canTranscribe: false })]) {
      const { unmount } = open(shown)
      expect(screen.queryByRole('button', { name: 'Practise again' })).toBeNull()
      unmount()
    }

    open(view({ answer: answer({ feedback, state: 'done' }) }))
    click('Practise again')
    await waitFor(() => expect(requests.beginPractice).toHaveBeenCalledWith(7, 9))
    expect(await screen.findByRole('button', { name: 'Start recording' })).toBeInTheDocument()
    expect(screen.queryByText('Feedback')).toBeNull()
  })

  test('the same in Bangla', () => {
    open(view({ answer: answer({ failure: 'not-allowed', feedback, state: 'failed' }) }), { locale: 'bn' })
    expect(screen.getByText('Ich heiße Mia und wohne in Halle.')).toBeInTheDocument()
    expect(screen.getByText(/^মিনিটে .+টি শব্দ$/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/words per minute|ExamSpeakingPractice/)
  })
})

describeBothDesigns('in a mock exam (#151)', () => {
  const finished: FeedbackView = {
    again: [],
    checklist: [],
    grade: null,
    measures: { longestPause: 0, longPauses: 0, words: 3, wordsPerMinute: 90 },
    steps: [{ model: [], question: 'Bitte stellen Sie sich vor.', stage: '1A', text: 'Ich heiße Ada.' }],
  }

  test('says it is as in the exam, asks for the mock\'s task, and leads back to its Sprechen, not to practice', async () => {
    requests.beginPractice.mockResolvedValue(view())
    open(view({ answer: null }), { mock: 5 })
    expect(screen.getByText(/Each answer is recorded once/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Sprechen of the mock exam' })).toHaveAttribute('href', '/en/exams/dtz-b1/mock/5/speaking')
    expect(screen.queryByRole('link', { name: 'Back to Practise' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Practise with a partner' })).toBeNull()
    click('Start')
    await waitFor(() => expect(requests.beginPractice).toHaveBeenCalledWith(7, 9, 5))
  })

  test('a question is recorded once: no recording again, but its text can be corrected', () => {
    open(view({ answer: answer({ steps: [{ ...answer().steps[0], recording: heard() }] }) }), { mock: 5 })
    expect(screen.queryByRole('button', { name: 'Record again' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start recording' })).toBeNull()
    expect(screen.getByRole('textbox')).toHaveValue('Ich heisse Ada.')
  })

  test('the feedback is the end: no practising again, and the way back to Sprechen', () => {
    open(view({ answer: answer({ failure: 'not-allowed', feedback: finished, state: 'failed' }) }), { mock: 5 })
    expect(screen.queryByRole('button', { name: 'Practise again' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Back to Sprechen of the mock exam' }).at(-1)).toHaveAttribute('href', '/en/exams/dtz-b1/mock/5/speaking')
  })

  test('without a speech service it leads to Sprechen with a partner', () => {
    open(view({ answer: null, canTranscribe: false }), { mock: 5 })
    expect(screen.getByRole('link', { name: 'Do Sprechen with a partner' })).toHaveAttribute('href', '/en/exams/dtz-b1/mock/5/speaking')
  })
})


describeBothDesigns('leaving while a recording is not saved', () => {
  test('in the player it asks first, while recording and until the server has it', async () => {
    requests.readPractice.mockResolvedValue(view())
    sending.sendSpokenRecording.mockResolvedValue('send-failed')
    const { container } = open()
    const asks = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const inPlayer = container.querySelector('.ds-pl') !== null
    expect(inPlayer).toBe(isPlayer())
    expect(asks()).toBe(false)
    await speak(2)
    await pass(0)
    expect(asks()).toBe(inPlayer)
  })
})
