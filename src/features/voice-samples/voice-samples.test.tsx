import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { FakeRecorder } from '@/features/shadowing/test-support'
import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import type { SentSample } from './types'

const actions = vi.hoisted(() => ({ deleteVoiceSample: vi.fn() }))
vi.mock('./actions', () => actions)

const { KeptSamples, VoiceSamples } = await import('./voice-samples')

const sample = (id: number, step: SentSample['step']): SentSample => ({
  id,
  keptUntil: '2026-12-31T09:00:00.000Z',
  seconds: 61,
  sentAt: '2026-12-01T09:00:00.000Z',
  step,
})

let recorder: FakeRecorder
let send: ReturnType<typeof vi.fn<typeof fetch>>
const urls = new Set<string>()

beforeEach(() => {
  vi.useFakeTimers()
  recorder = new FakeRecorder()
  send = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('isSecureContext', true)
  let made = 0
  URL.createObjectURL = () => {
    const url = `blob:${++made}`
    urls.add(url)
    return url
  }
  URL.revokeObjectURL = (url) => void urls.delete(url)
  urls.clear()
  actions.deleteVoiceSample.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function open({ locale = 'en', samples = [] }: { locale?: 'bn' | 'en'; samples?: SentSample[] } = {}) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <VoiceSamples createRecorder={() => recorder} initial={samples} />
    </NextIntlClientProvider>,
  )
}

const button = (name: RegExp | string) => screen.getByRole('button', { name })
const click = (name: RegExp | string) => fireEvent.click(button(name))
const heading = () => screen.getAllByRole('heading', { level: 2 })[0].textContent
const notice = () => screen.queryByTestId('voice-sample-notice')?.textContent
const speech = (size = 6) => new Blob([new Uint8Array(size)], { type: 'audio/webm' })
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

function agreeAndBegin() {
  fireEvent.click(screen.getByRole('checkbox'))
  click('Go to the first recording')
}
async function record(seconds = 61, recording = speech()) {
  click(/^(?:Start recording|Record again)$/)
  act(() => recorder.heard?.onStart())
  await pass(seconds * 1000)
  click('Stop recording')
  act(() => recorder.heard?.onStop(recording))
}
/** The learner goes to another app, or the screen goes off. */
function hide() {
  const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  fireEvent(document, new Event('visibilitychange'))
  state.mockRestore()
}
/** What the last recording was sent with. */
const facts = () => Object.fromEntries(new URL(String(send.mock.lastCall?.[0]), 'https://learn.example.com').searchParams)
const answerWith = (body: unknown, status = 201) => send.mockResolvedValueOnce(Response.json(body, { status }))
async function sendIt(name = 'Send recording') {
  click(name)
  await pass(0)
}

describe('before the first recording', () => {
  test('the page says what happens to the samples, and gives the hints', () => {
    open()
    expect(screen.getByText(/test how well speech recognition understands/)).toBeInTheDocument()
    expect(screen.getByText(/stored on this site's own server. Only you and an admin.*the app passes them on to no other service/)).toBeInTheDocument()
    expect(screen.getByText(/deleted after 30 days.*delete them earlier.*A copy in a backup of the whole server can last a little longer/)).toBeInTheDocument()
    expect(screen.getByText(/Mistakes are welcome/)).toBeInTheDocument()
  })

  test('nothing begins without the agreement', () => {
    open()
    click('Go to the first recording')
    expect(screen.getByRole('alert')).toHaveTextContent('Please tick the box first')
    expect(screen.queryByRole('button', { name: 'Start recording' })).not.toBeInTheDocument()

    agreeAndBegin()
    expect(heading()).toBe('Read aloud')
    expect(recorder.started).toBe(0)
  })
})

describe('a step', () => {
  test('shows its instruction and text while recording, and the time', async () => {
    open()
    agreeAndBegin()
    const text = /Guten Tag, mein Name ist Anna Berger.*auf Wiederhören\.$/
    expect(screen.getByText(text)).toHaveAttribute('lang', 'de')

    click('Start recording')
    expect(screen.getByRole('status')).toHaveTextContent('Please allow the microphone.')
    act(() => recorder.heard?.onStart())
    await pass(42_000)
    expect(screen.getByRole('timer')).toHaveTextContent('0:42 of 2:00')
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByText(/Read the text aloud, at your own speed/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Recording: please speak now.')
  })

  test('can be listened to and recorded again before it is sent, and sends nothing by itself', async () => {
    const { container } = open()
    agreeAndBegin()
    await record()
    expect(screen.getByRole('status')).toHaveTextContent('It has not been sent yet')
    expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:1')

    await record(30)
    expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:2')
    expect([...urls]).toEqual(['blob:2'])
    expect(send).not.toHaveBeenCalled()
  })

  test('stops by itself after two minutes, and can be sent then', async () => {
    open()
    agreeAndBegin()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    await pass(119_900)
    expect(recorder.stopped).toBe(0)
    await pass(100)
    expect(recorder.stopped).toBe(1)
    act(() => recorder.heard?.onStop(speech()))
    expect(screen.getByRole('status')).toHaveTextContent('Two minutes are over')
    expect(button('Send recording')).toBeEnabled()
  })

  test('counts only the time it really records, so that it can always be sent', async () => {
    open()
    agreeAndBegin()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    await pass(10_000)
    // The lid is closed for three minutes.
    vi.setSystemTime(Date.now() + 180_000)
    await pass(20_000)
    expect(recorder.stopped).toBe(0)
    expect(screen.getByRole('timer')).toHaveTextContent('0:30 of 2:00')
    click('Stop recording')
    act(() => recorder.heard?.onStop(speech()))

    answerWith({ sample: sample(5, 'read-aloud') })
    await sendIt()
    expect(Number(facts().seconds)).toBeGreaterThanOrEqual(30)
    expect(Number(facts().seconds)).toBeLessThanOrEqual(31)
  })

  test('is never sent as longer than two minutes, however late the browser stops', async () => {
    open()
    agreeAndBegin()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    await pass(140_000)
    act(() => recorder.heard?.onStop(speech()))
    answerWith({ sample: sample(5, 'read-aloud') })
    await sendIt()
    expect(facts().seconds).toBe('120')
  })

  test('stops when the learner leaves for another app or a call, says so, and can be sent', async () => {
    open()
    agreeAndBegin()
    click('Start recording')
    hide()
    expect(recorder.stopped).toBe(0)
    act(() => recorder.heard?.onStart())
    await pass(40_000)
    hide()
    expect(recorder.stopped).toBe(1)
    act(() => recorder.heard?.onStop(speech()))
    expect(screen.getByRole('status')).toHaveTextContent('because you left this page or the screen went off')
    expect(button('Send recording')).toBeEnabled()
  })

  test('stops at once when the microphone is allowed while the page is out of view', () => {
    open()
    agreeAndBegin()
    click('Start recording')
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => recorder.heard?.onStart())
    state.mockRestore()
    expect(recorder.stopped).toBe(1)
  })

  test('asks for the agreement again when it is withdrawn, such as in another tab, and keeps the recording', async () => {
    const { container } = open()
    agreeAndBegin()
    await record()
    answerWith({ sample: sample(5, 'read-aloud') })
    await sendIt()
    await record()
    answerWith({ reason: 'not-agreed' }, 400)
    await sendIt()
    // The server knows since when the first one counts.
    expect(facts()).not.toHaveProperty('agreedAt')
    expect(notice()).toMatch(/your agreement has ended. Your recording is still here/)
    expect(container.querySelector('audio')).toHaveAttribute('src', expect.stringMatching(/^blob:/))
    expect(button('Send again')).toBeDisabled()

    await pass(5_000)
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree that my recordings are stored/ }))
    const agreedAt = new Date().toISOString()
    answerWith({ sample: sample(6, 'introduction') })
    await sendIt('Send again')
    expect(facts().agreedAt).toBe(agreedAt)
    expect(heading()).toBe('Tell us about your weekend')
  })

  test('is sent with the agreement and its length, and the next one opens', async () => {
    open()
    agreeAndBegin()
    const agreedAt = new Date().toISOString()
    await record()
    answerWith({ sample: sample(5, 'read-aloud') })
    await sendIt()

    const [address, request] = send.mock.calls[0]
    const url = new URL(String(address), 'https://learn.example.com')
    expect(url.pathname).toBe('/en/exams/dtz-b1/voice-samples/audio')
    expect(Object.fromEntries(url.searchParams)).toEqual({ agreed: 'yes', agreedAt, seconds: '61', size: '6', step: 'read-aloud' })
    expect(request).toMatchObject({ headers: { 'Content-Type': 'application/octet-stream' }, method: 'POST', redirect: 'manual' })
    expect(heading()).toBe('Introduce yourself')
    expect(screen.getByText('Recording 1 has been sent.')).toBeInTheDocument()
    expect(screen.getByText('Hobbys')).toHaveAttribute('lang', 'de')
    expect([...urls]).toEqual([])
  })

  test.each([
    ['the connection is lost', () => send.mockRejectedValueOnce(new TypeError('Failed to fetch')), /the connection was lost. It is still here/],
    ['the session has ended', () => send.mockResolvedValueOnce(new Response('Not Found', { status: 404 })), /not signed in any more. Your recording is still here/],
    [
      'the site sends them to sign in',
      () => send.mockResolvedValueOnce({ json: async () => ({}), ok: false, status: 0, type: 'opaqueredirect' } as Response),
      /not signed in any more/,
    ],
    ['an admin has switched the page off', () => answerWith({ reason: 'switched-off' }, 404), /^This page has been switched off for your account/],
    ['another one is still on its way', () => answerWith({ reason: 'still-sending' }, 429), /Another recording of yours is still arriving/],
    ['the server fails', () => send.mockResolvedValueOnce(new Response('', { status: 500 })), /Something went wrong/],
    ['half of it arrives', () => answerWith({ reason: 'incomplete' }, 400), /the connection was lost/],
  ])('keeps the recording to send again when %s', async (_, fail, message) => {
    const { container } = open()
    agreeAndBegin()
    await record()
    fail()
    await sendIt()
    expect(notice()).toMatch(message)
    expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:1')

    answerWith({ sample: sample(5, 'read-aloud') })
    await sendIt('Send again')
    expect(heading()).toBe('Introduce yourself')
  })

  test.each([
    ['a proxy finds it too large', () => send.mockResolvedValueOnce(new Response('<html>', { status: 413 })), /too large.*Please record again/],
    ['the server finds it too long', () => answerWith({ reason: 'too-long' }, 400), /longer than two minutes. Please record again/],
    ['the server cannot read it', () => answerWith({ reason: 'not-audio' }, 415), /can't read this recording. Please record again/],
  ])('offers only another recording when %s', async (_, fail, message) => {
    open()
    agreeAndBegin()
    await record()
    fail()
    await sendIt()
    expect(notice()).toMatch(message)
    expect(screen.queryByRole('button', { name: /^Send/ })).not.toBeInTheDocument()

    await record()
    expect(button('Send recording')).toBeEnabled()
  })

  test('that is too large is not sent, and says what to do', async () => {
    open()
    agreeAndBegin()
    await record(61, speech(10 * 1024 * 1024 + 1))
    await sendIt()
    expect(notice()).toMatch(/too large to send \(more than 10 MB\). Please record again/)
    expect(send).not.toHaveBeenCalled()
  })

  test.each([
    ['refused', /The microphone is blocked. Allow it for this site/],
    ['missing', /No microphone was found/],
    ['busy', /another app or a call is using it. End it, then try again/],
    ['empty', /Nothing was recorded/],
  ] as const)('says what to do when the microphone gives nothing: %s', (reason, message) => {
    open()
    agreeAndBegin()
    click('Start recording')
    act(() => {
      if (reason === 'empty') {
        recorder.heard?.onStart()
        recorder.heard?.onStop(speech(0))
      } else recorder.heard?.onFail(reason)
    })
    expect(notice()).toMatch(message)
    expect(button('Start recording')).toBeEnabled()
  })

  test('says that the page needs HTTPS', () => {
    vi.stubGlobal('isSecureContext', false)
    open()
    agreeAndBegin()
    click('Start recording')
    act(() => recorder.heard?.onFail('missing'))
    expect(notice()).toMatch(/starts with https:\/\//)
  })

  test('turns the microphone off when the learner leaves', () => {
    const { unmount } = open()
    agreeAndBegin()
    click('Start recording')
    act(() => recorder.heard?.onStart())
    fireEvent(window, new Event('pagehide'))
    expect(recorder.cancelled).toBe(1)
    expect(button('Start recording')).toBeInTheDocument()
    unmount()
    expect(recorder.cancelled).toBeGreaterThan(1)
  })
})

describe('coming back', () => {
  test('opens the first step that is still open, with the sent ones below', () => {
    const { container } = open({ samples: [sample(3, 'read-aloud')] })
    expect(heading()).toBe('Introduce yourself')
    const sent = within(screen.getByRole('region', { name: 'Your sent recordings' }))
    expect(sent.getAllByRole('listitem')).toHaveLength(1)
    expect(sent.getByRole('listitem')).toHaveTextContent('Length 1:01. Deleted on December 31, 2026 at the latest.')
    expect(container.querySelector('audio')).toHaveAttribute('src', '/en/exams/dtz-b1/voice-samples/audio/3')
  })

  test('a browser that can not play a sent one from its address gets it whole', async () => {
    const { container } = open({ samples: [sample(3, 'read-aloud')] })
    const player = () => container.querySelector('audio')!
    send.mockResolvedValueOnce(new Response(speech()))
    fireEvent.error(player())
    await pass(0)
    expect(send.mock.calls.map(([address]) => address)).toEqual(['/en/exams/dtz-b1/voice-samples/audio/3'])
    expect(player()).toHaveAttribute('src', 'blob:1')
    // That one fails too: it is not asked for again and again.
    fireEvent.error(player())
    await pass(0)
    expect(send).toHaveBeenCalledTimes(1)
  })

  test('says thanks when all three are there', () => {
    open({ samples: [sample(1, 'read-aloud'), sample(2, 'introduction'), sample(3, 'weekend')] })
    expect(heading()).toBe('Thank you!')
    expect(screen.getByText(/You don't need to do anything else/)).toBeInTheDocument()
  })

  test('a sent one can be replaced, or kept after all', async () => {
    open({ samples: [sample(1, 'read-aloud'), sample(2, 'introduction'), sample(3, 'weekend')] })
    click('Replace: Introduce yourself')
    expect(heading()).toBe('Introduce yourself')
    click('Keep the recording I sent')
    expect(heading()).toBe('Thank you!')

    click('Replace: Introduce yourself')
    await record()
    // Nothing else to press by mistake while a recording waits.
    expect(screen.queryByRole('region', { name: 'Your sent recordings' })).not.toBeInTheDocument()
    answerWith({ sample: sample(9, 'introduction') })
    await sendIt()
    expect(heading()).toBe('Thank you!')
    expect(document.querySelectorAll('audio')[1]).toHaveAttribute('src', '/en/exams/dtz-b1/voice-samples/audio/9')
  })

  test.each([
    ['deleted', 'The recording has been deleted.'],
    ['missing', 'The recording has been deleted.'],
    ['pending', /nobody can listen to it any more. Its file could not be removed yet/],
  ])('a sent one can be deleted, after a question, and its step is open again: %s', async (outcome, message) => {
    open({ samples: [sample(1, 'read-aloud'), sample(2, 'introduction'), sample(3, 'weekend')] })
    click('Delete: Read aloud')
    click('No, keep it')
    expect(actions.deleteVoiceSample).not.toHaveBeenCalled()

    actions.deleteVoiceSample.mockResolvedValueOnce(outcome)
    click('Delete: Read aloud')
    click('Yes, delete')
    await pass(0)
    expect(actions.deleteVoiceSample.mock.calls).toEqual([[1]])
    expect(heading()).toBe('Read aloud')
    expect(screen.getByText(message)).toBeInTheDocument()
  })

  test.each(['failed', 'signed-out', null])('a sample that could not be deleted stays in the list: %s', async (outcome) => {
    open({ samples: [sample(1, 'read-aloud')] })
    if (outcome) actions.deleteVoiceSample.mockResolvedValueOnce(outcome)
    else actions.deleteVoiceSample.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    click('Delete: Read aloud')
    click('Yes, delete')
    await pass(0)
    expect(screen.getByRole('alert')).toHaveTextContent('could not be deleted')
    expect(button('Delete: Read aloud')).toBeInTheDocument()
  })
})

describe('deleting', () => {
  /** Presses delete; answers how to let the server answer. */
  function deleteSlowly(title: string) {
    let answer: (outcome: string) => void = () => {}
    actions.deleteVoiceSample.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    click(`Delete: ${title}`)
    click('Yes, delete')
    return async () => {
      answer('deleted')
      await pass(0)
    }
  }
  const listed = () => screen.queryAllByRole('button', { name: /^Delete: / }).map((found) => found.getAttribute('aria-label'))

  test('leaves a recording made meanwhile where it is', async () => {
    const { container } = open({ samples: [sample(1, 'read-aloud'), sample(2, 'introduction'), sample(3, 'weekend')] })
    const finish = deleteSlowly('Read aloud')
    click('Replace: Tell us about your weekend')
    await record()
    await finish()
    expect(heading()).toBe('Tell us about your weekend')
    expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:1')

    answerWith({ sample: sample(9, 'weekend') })
    await sendIt()
    expect(heading()).toBe('Read aloud')
    expect(listed()).toEqual(['Delete: Introduce yourself', 'Delete: Tell us about your weekend'])
  })

  test('leaves a sample sent meanwhile in the list', async () => {
    open({ samples: [sample(1, 'read-aloud')] })
    const finish = deleteSlowly('Read aloud')
    await record()
    answerWith({ sample: sample(5, 'introduction') })
    await sendIt()
    await finish()
    expect(listed()).toEqual(['Delete: Introduce yourself'])
    expect(heading()).toBe('Tell us about your weekend')
  })

  test('the last one withdraws the agreement: the page says it is deleted, and asks again', async () => {
    open({ samples: [sample(1, 'read-aloud')] })
    await deleteSlowly('Read aloud')()
    expect(screen.getByText('The recording has been deleted.')).toBeInTheDocument()
    expect(heading()).toBe('What happens to your recordings')
    expect(screen.getByRole('heading', { name: 'What happens to your recordings' })).toHaveFocus()
    expect(screen.getByRole('checkbox')).not.toBeChecked()

    await pass(60_000)
    agreeAndBegin()
    const agreedAt = new Date().toISOString()
    await record()
    answerWith({ sample: sample(5, 'read-aloud') })
    await sendIt()
    expect(facts().agreedAt).toBe(agreedAt)
  })

  test('the last one while a recording is made asks again as soon as nothing is recorded or waits', async () => {
    open({ samples: [sample(1, 'read-aloud')] })
    const finish = deleteSlowly('Read aloud')
    click('Start recording')
    await finish()
    expect(heading()).toBe('Introduce yourself')
    act(() => recorder.heard?.onFail('refused'))
    expect(heading()).toBe('What happens to your recordings')
    agreeAndBegin()
    expect(heading()).toBe('Read aloud')
  })

  test('that failed is told, also while a recording is made', async () => {
    let fail = () => {}
    actions.deleteVoiceSample.mockReturnValueOnce(new Promise((_, reject) => (fail = () => reject(new TypeError('Failed to fetch')))))
    open({ samples: [sample(1, 'read-aloud')] })
    click('Delete: Read aloud')
    click('Yes, delete')
    click('Start recording')
    act(() => recorder.heard?.onStart())
    fail()
    await pass(0)
    expect(screen.getByRole('alert')).toHaveTextContent('could not be deleted')
    expect(button('Stop recording')).toBeInTheDocument()
  })

  test('works where the page is switched off for the account: only the list is left, until it is empty', async () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <KeptSamples initial={[sample(1, 'read-aloud'), sample(2, 'weekend')]} />
      </NextIntlClientProvider>,
    )
    expect(listed()).toEqual(['Delete: Read aloud', 'Delete: Tell us about your weekend'])
    expect(screen.queryByRole('button', { name: /Replace|Start/ })).not.toBeInTheDocument()
    expect(container.querySelector('audio')).not.toBeInTheDocument()
    expect(container).toHaveTextContent('You can still delete those you sent')

    await deleteSlowly('Read aloud')()
    expect(listed()).toEqual(['Delete: Tell us about your weekend'])
    await deleteSlowly('Tell us about your weekend')()
    expect(screen.getByText('The recording has been deleted.')).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(container).toHaveTextContent('This page is switched off for your account')
    expect(container).not.toHaveTextContent(/you sent|you leave/)
  })
})

test('in Bangla the page is in Bangla, and what is read and answered stays German', () => {
  open({ locale: 'bn', samples: [sample(1, 'read-aloud'), sample(2, 'introduction')] })
  expect(heading()).toBe('আপনার সপ্তাহান্তের কথা বলুন')
  expect(screen.getByText('Was haben Sie am letzten Wochenende gemacht?')).toHaveAttribute('lang', 'de')
  expect(screen.getAllByRole('listitem').some((item) => /দৈর্ঘ্য ১:০১/.test(item.textContent ?? ''))).toBe(true)
})
