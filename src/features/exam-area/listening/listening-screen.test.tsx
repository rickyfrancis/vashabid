import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { ListeningScreen } from './listening-screen'
import { ListeningPlayer } from './listening-player'
import type { ListeningAttemptView } from './types'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))

type Open = Extract<ListeningAttemptView, { kind: 'open' }>
type Finished = Extract<ListeningAttemptView, { kind: 'finished' }>

const practice: Open = {
  answeredAt: {},
  answers: {},
  example: null,
  id: 11,
  isWhole: true,
  items: [{ index: 0, number: 1, options: ['Heute.', 'Morgen.', 'Am Donnerstag.'], prompt: 'Wann ist das Fahrrad fertig?', type: 'choice' }],
  kind: 'open',
  mode: 'practice',
  msLeft: null,
  part: 'hoeren-1',
  played: false,
  readingMsLeft: null,
  recording: { seconds: 18.7 },
  repetition: false,
  situation: null,
  statements: [],
  task: 4,
}
const underExam: Open = { ...practice, mode: 'exam', msLeft: 10_000 + 18_700 + 10_000, readingMsLeft: 10_000 }
const opinions: Open = {
  ...practice,
  example: { statement: 'b' },
  items: [1, 2, 3].map((number) => ({ index: number - 1, number, options: [], prompt: `Person ${number}`, type: 'match' as const })),
  part: 'hoeren-4',
  statements: ['Handys helfen beim Lernen.', 'In der Pause sprechen.', 'Handys machen müde.', 'Sicher auf dem Weg.', 'Streit um teure Handys.', 'Die Schule kauft Handys.'],
}
const checked: Finished = {
  ...practice,
  answers: { 0: 'c' },
  checked: { 0: { explanation: { english: 'She says: from ten.', german: 'Sie sagt: „ab zehn Uhr“.' }, given: 'c', isRight: true, right: 'c', topic: null } },
  dictation: true,
  kind: 'finished',
  timeUp: false,
  transcript: {
    place: 'Nachricht auf dem Anrufbeantworter',
    turns: [{ pieces: [{ text: 'Ihr Fahrrad ist ' }, { text: 'ab zehn Uhr', proves: [1] }, { text: ' fertig.' }], speaker: 'Mitarbeiterin' }],
  },
}

/** The server behind `fetch`: the recording, and what the page says of the attempt. */
let told: { answers: unknown; end?: boolean; played?: boolean }[]
let recording: Promise<Response>
let sound: (response: Response) => void
async function server(url: string, init: RequestInit = {}) {
  if (/^\/(?:en|bn)\/exams\/dtz-b1\/practise\/listening\/attempt\/\d+\/audio$/.test(url)) return recording
  if (!/^\/(?:en|bn)\/exams\/dtz-b1\/practise\/listening\/attempt\/\d+\/answers$/.test(url)) throw new Error(`asked for ${url}`)
  const body = JSON.parse(String(init.body)) as (typeof told)[number]
  told.push(body)
  return Response.json({ answeredAt: {}, answers: {}, kind: 'open', msLeft: null, now: Date.now() })
}

/** The browser's audio, as far as the page uses it. */
const audio = { blocked: false, paused: true, played: 0 }
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z'), toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] })
  told = []
  recording = new Promise((resolve) => (sound = resolve))
  vi.stubGlobal('fetch', vi.fn(server))
  URL.createObjectURL = vi.fn(() => 'blob:recording')
  URL.revokeObjectURL = vi.fn()
  Object.assign(audio, { blocked: false, paused: true, played: 0 })
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => audio.paused)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    // A browser that only plays after a tap.
    if (audio.blocked) throw new DOMException('Play was not allowed', 'NotAllowedError')
    audio.paused = false
    audio.played += 1
    this.dispatchEvent(new Event('play'))
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    audio.paused = true
    this.dispatchEvent(new Event('pause'))
  })
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const show = (attempt: ListeningAttemptView, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <Screen attempt={attempt} nextTaskId={5} />
    </NextIntlClientProvider>,
  )
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))
const loaded = async () => {
  sound(new Response(new Blob(['ID3 sound'], { type: 'audio/mpeg' })))
  await settle()
}
const element = () => document.querySelector('audio') as HTMLAudioElement
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }))

/** The same attempt, in today's design and in the new one (#177): the same answers, saves, timing and results. */
let Screen = ListeningScreen
let isNew = false
describe.each([['today', ListeningScreen], ['the new design', ListeningPlayer]] as const)('%s', (design, screenOfDesign) => {
  beforeEach(() => {
    Screen = screenOfDesign
    isNew = design === 'the new design'
  })

  describe('listening practice (#146)', () => {
    test('the recording is all loaded before it can be played', async () => {
      show(practice)
      expect(screen.getByText('Loading the recording…')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()

      await loaded()
      expect(element().src).toBe('blob:recording')
      expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled()
    })

    test('if it cannot be loaded, the page says so and tries again on request', async () => {
      show(practice)
      sound(new Response(null, { status: 500 }))
      await settle()
      expect(screen.getByText('The recording could not be loaded.')).toBeInTheDocument()

      recording = Promise.resolve(new Response(new Blob(['ID3 sound'])))
      press('Try again')
      await settle()
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    })

    test('play, pause, back 5 seconds, from the start, and slower', async () => {
      show(practice)
      await loaded()

      press('Play')
      expect(audio.played).toBe(1)
      expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
      press('Pause')
      expect(audio.paused).toBe(true)

      element().currentTime = 12
      press('Back 5 seconds')
      expect(element().currentTime).toBe(7)
      element().currentTime = 3
      press('Back 5 seconds')
      expect(element().currentTime).toBe(0)

      element().currentTime = 9
      press('From the start')
      expect(element().currentTime).toBe(0)
      expect(audio.played).toBe(2)

      const slower = screen.getByRole('button', { name: 'Slower' })
      expect(slower).toHaveAttribute('aria-pressed', 'false')
      fireEvent.click(slower)
      expect(slower).toHaveAttribute('aria-pressed', 'true')
      expect(element().playbackRate).toBe(0.75)
      expect(element().preservesPitch).toBe(true)
      fireEvent.click(slower)
      expect(element().playbackRate).toBe(1)
    })

    test('the time played is said when asked for, not every second', async () => {
      show(practice)
      await loaded()
      const status = within(screen.getByRole('region', { name: 'Recording' })).getByRole('status')
      element().currentTime = 65
      fireEvent(element(), new Event('timeupdate'))
      expect(status).toHaveTextContent('')

      press('How far?')
      expect(status).toHaveTextContent('1:05 of 0:19')
    })

    test('nothing in practice is told to the server about playing, and the items are there to answer', async () => {
      show(practice)
      await loaded()
      press('Play')
      await settle()
      expect(told.filter(({ played }) => played)).toEqual([])
      expect(screen.getByRole('radio', { name: /Am Donnerstag/ })).toBeEnabled()
    })

    test('the screen stays on while it plays', async () => {
      const lock = { release: vi.fn().mockResolvedValue(undefined) }
      const request = vi.fn().mockResolvedValue(lock)
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
      show(practice)
      await loaded()
      press('Play')
      await settle()
      expect(request).toHaveBeenCalledWith('screen')

      press('Pause')
      await settle()
      expect(lock.release).toHaveBeenCalled()
    })
  })

  describe('under exam conditions (#146)', () => {
    test('the recording starts by itself when the time to read is over, with a count-down and an announcement (#170)', async () => {
      show(underExam)
      await loaded()
      expect(screen.queryByText(/starts by itself in/)).toBeNull()
      // The live region is there before it says anything, or a screen reader may not read what comes into it.
      const region = screen.getByTestId('starts-soon')
      expect(region).toHaveAttribute('role', 'status')
      expect(region).toBeEmptyDOMElement()

      await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)))
      expect(region).toHaveTextContent('The recording starts by itself in a few seconds.')
      expect(screen.getByText('The recording starts by itself in 5 seconds')).toBeInTheDocument()
      expect(screen.getByText('The recording starts by itself in a few seconds.')).toHaveAttribute('role', 'status')
      expect(audio.played).toBe(0)

      await act(async () => void (await vi.advanceTimersByTimeAsync(2_000)))
      expect(screen.getByText('The recording starts by itself in 3 seconds')).toBeInTheDocument()

      await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)))
      await settle()
      expect(audio.played).toBe(1)
      expect(told).toContainEqual(expect.objectContaining({ played: true }))
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
      expect(screen.queryByText(/starts by itself in/)).toBeNull()
      expect(screen.getByText('Listen. The recording plays once.')).toBeInTheDocument()
    })

    test('a browser that does not play without a tap leaves the Play button, and nothing is told as played (#170)', async () => {
      show(underExam)
      audio.blocked = true
      await loaded()
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
      await settle()
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
      // The promise of a start by itself is taken back.
      // The new design says it in the answer bar too, which is always in view (#177).
      const prompts = screen.getAllByText('It did not start by itself. Press Play to hear the recording.')
      expect(prompts).toHaveLength(isNew ? 2 : 1)
      expect(prompts[0]).toHaveAttribute('role', 'status')
      expect(screen.queryByText(/starts by itself/)).toBeNull()
      expect(told.filter(({ played }) => played)).toEqual([])

      audio.blocked = false
      press('Play')
      await settle()
      expect(audio.played).toBe(1)
      expect(told).toContainEqual(expect.objectContaining({ played: true }))
      expect(screen.queryAllByText('It did not start by itself. Press Play to hear the recording.')).toHaveLength(0)
    })

    test('without time to read, a page that is opened does not start it by itself (#170)', async () => {
      show({ ...underExam, readingMsLeft: 0 })
      await loaded()
      await settle()
      expect(audio.played).toBe(0)
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    })

    test('first time to read the items, then one tap plays it once, without anything to stop or go back', async () => {
      show(underExam)
      audio.blocked = true
      await loaded()
      expect(screen.getByText('Read the questions: 0:10')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()

      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
      audio.blocked = false
      press('Play')
      await settle()
      expect(audio.played).toBe(1)
      expect(told).toContainEqual(expect.objectContaining({ played: true }))
      for (const name of ['Pause', 'Back 5 seconds', 'From the start', 'Slower', 'Play']) expect(screen.queryByRole('button', { name })).toBeNull()
      expect(element()).not.toHaveAttribute('controls')

      fireEvent(element(), new Event('ended'))
      expect(screen.getByText('The recording has been played. Answer now.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
    })

    test('says each turn of the exam in one place that is read out: reading over, listening, then answering; not the clock', async () => {
      show(underExam)
      audio.blocked = true
      await loaded()
      const statuses = () => within(screen.getByRole('region', { name: 'Recording' })).getAllByRole('status')
      const saying = (text: string) => statuses().filter((status) => status.textContent === text)
      expect(statuses().some((status) => /0:\d\d/.test(status.textContent ?? ''))).toBe(false)

      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
      const [phase] = saying('It did not start by itself. Press Play to hear the recording.')
      expect(phase).toBeDefined()
      audio.blocked = false
      press('Play')
      await settle()
      expect(saying('Listen. The recording plays once.')).toEqual([phase])
      fireEvent(element(), new Event('ended'))
      expect(saying('The recording has been played. Answer now.')).toEqual([phase])
    })

    test('played once, it does not play again after the page is loaded again', async () => {
      show({ ...underExam, played: true, readingMsLeft: 0 })
      expect(screen.getByText('The recording has been played. Answer now.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
      expect(fetch).not.toHaveBeenCalledWith(expect.stringMatching(/audio$/), expect.anything())
    })

    test('and not if the server had not heard of it yet: the page tells it again', async () => {
      const { unmount } = show(underExam)
      audio.blocked = true
      await loaded()
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
      vi.mocked(fetch).mockImplementation(async () => {
        throw new TypeError('offline')
      })
      audio.blocked = false
      press('Play')
      await settle()
      unmount()

      vi.mocked(fetch).mockImplementation((url, init) => server(String(url), init))
      show({ ...underExam, readingMsLeft: 0 })
      await settle()
      expect(screen.getByText('The recording has been played. Answer now.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
      expect(told).toContainEqual(expect.objectContaining({ played: true }))
    })

    test('played in another tab, this one no longer offers it', async () => {
      show(underExam)
      audio.blocked = true
      await loaded()
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()

      act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'vashabid:listening-played:12', newValue: '1' })))
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
      act(() => void window.dispatchEvent(new StorageEvent('storage', { key: `vashabid:listening-played:${underExam.id}`, newValue: String(Date.now()) })))
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
      expect(screen.getByText('The recording has been played. Answer now.')).toBeInTheDocument()
    })

    test('the mark that it was played leaves the browser as soon as the server has it', async () => {
      show(underExam)
      audio.blocked = true
      await loaded()
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)))
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (String(url).endsWith('/answers')) throw new TypeError('offline')
        return server(String(url), init)
      })
      audio.blocked = false
      press('Play')
      await settle()
      expect(Object.keys(localStorage)).toEqual([`vashabid:listening-played:${underExam.id}`])

      vi.mocked(fetch).mockImplementation((url, init) => server(String(url), init))
      await act(async () => void (await vi.advanceTimersByTimeAsync(3_000)))
      await settle()
      expect(told).toContainEqual(expect.objectContaining({ played: true }))
      expect(Object.keys(localStorage)).toEqual([])
    })

    test("a listening page clears the marks of attempts long over, and keeps another's that may not have reached the server", () => {
      const day = 24 * 60 * 60 * 1000
      localStorage.setItem('vashabid:listening-played:901', String(Date.now() - 2 * day))
      localStorage.setItem('vashabid:listening-played:902', 'not a time')
      localStorage.setItem('vashabid:listening-played:903', String(Date.now() - 60_000))
      localStorage.setItem('vashabid:something-else', 'stays')
      show(practice)
      expect(Object.keys(localStorage).toSorted()).toEqual(['vashabid:listening-played:903', 'vashabid:something-else'])
    })
  })

  describe('Hören 4 (#146)', () => {
    test('the statements to choose from, with the example solved', async () => {
      show(opinions)
      const statements = screen.getByRole('list', { name: 'Statements' })
      expect(within(statements).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'a: Handys helfen beim Lernen.',
        'b: In der Pause sprechen.Example',
        'c: Handys machen müde.',
        'd: Sicher auf dem Weg.',
        'e: Streit um teure Handys.',
        'f: Die Schule kauft Handys.',
      ])
      if (isNew) {
        const person = screen.getByRole('group', { name: '1. Person 1' })
        expect(within(person).getByRole('radio', { name: 'c Handys machen müde.' })).toBeEnabled()
      } else {
        const person = screen.getByRole('combobox', { name: '1. Person 1' })
        expect(within(person).getAllByRole('option').map((option) => option.textContent)).toContain('c: Handys machen müde.')
      }
    })
  })

  describe('after checking (#146)', () => {
    test('what was right and why, the transcript with its speakers, and the proving passage', async () => {
      show(checked)
      expect(screen.getByRole('heading', { name: /1 of 1 right/ })).toBeInTheDocument()
      expect(screen.getByText('Sie sagt: „ab zehn Uhr“.')).toBeInTheDocument()
      const transcript = screen.getByRole('region', { name: 'Transcript' })
      expect(within(transcript).getByText('Nachricht auf dem Anrufbeantworter')).toBeInTheDocument()
      expect(within(transcript).getByRole('heading', { name: 'Mitarbeiterin' })).toBeInTheDocument()
      expect(transcript.querySelector('mark[data-proves="1"]')).toHaveTextContent('ab zehn Uhr')
      expect(screen.getByRole('link', { name: 'Practise its sentences as dictation' })).toHaveAttribute('href', '/exams/dtz-b1/practise/dictation/4')
      expect(screen.getByRole('link', { name: 'Next task' })).toHaveAttribute('href', '/exams/dtz-b1/practise/listening/5')
    })

    test('without the recording, when its audio is gone since, the result is still there', () => {
      show({ ...checked, recording: null })
      expect(screen.getByRole('heading', { name: /1 of 1 right/ })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Recording' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
      expect(screen.getByRole('region', { name: 'Transcript' })).toBeInTheDocument()
    })

    test('the recording can be heard again, as in practice', async () => {
      show({ ...checked, mode: 'exam' })
      await loaded()
      press('Play')
      expect(screen.getByRole('button', { name: 'Back 5 seconds' })).toBeInTheDocument()
    })
  })

  test('in Bangla too', async () => {
    show(practice, 'bn')
    await loaded()
    expect(screen.getAllByRole('button').every((button) => button.textContent?.trim() || button.getAttribute('aria-label'))).toBe(true)
    expect(document.body.textContent).not.toMatch(/ExamListening\./)
  })
})
