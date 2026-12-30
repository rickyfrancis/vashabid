import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import type { SheetView } from '../types'
import type { PlayerOptions } from '../video/youtube'
import { SheetScreen } from './sheet-screen'

vi.mock('../actions', () => ({ correctSheet: vi.fn(), setSheetLook: vi.fn(async () => true), signSheet: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh: vi.fn() }),
}))

type Answering = Extract<SheetView, { state: 'answering' }>
type Finished = Extract<SheetView, { state: 'finished' }>

/** An invented video id of 11 characters. */
const VIDEO = 'abcDEF12_-3'
const base = {
  header: { birthDate: '', centre: '', day: '2026-06-01', firstName: 'Maria', surname: 'Mustermann', town: '' },
  id: 127,
  look: 'teal' as const,
  marks: { answeredAt: {}, answers: {} },
  number: '0000127',
  parts: ['hoeren-1' as const],
  signedAt: null,
  test: { address: `https://www.youtube.com/watch?v=${VIDEO}`, id: 5, name: 'Modelltest 3', prepared: false, source: 'youtube' as const, videoId: VIDEO },
}
const answering: Answering = { ...base, hasKey: false, state: 'answering' }

/** Stands in for YouTube's player: what the page asks of it, and what it then says. */
class FakePlayer {
  static made: FakePlayer[] = []
  state = -1
  time = 0
  destroyed = false
  playVideo = vi.fn(() => void (this.state = 1))
  seekTo = vi.fn((seconds: number) => void (this.time = seconds))
  getCurrentTime = () => this.time
  getPlayerState = () => this.state
  destroy = () => void (this.destroyed = true)

  constructor(readonly target: HTMLElement, readonly options: PlayerOptions) {
    FakePlayer.made.push(this)
    const frame = document.createElement('iframe')
    frame.title = 'stand-in'
    target.replaceWith(frame)
  }
  ready = () => act(async () => void this.options.events?.onReady?.({ target: this }))
  fail = (code: number) => act(async () => void this.options.events?.onError?.({ data: code, target: this }))
}

const scripts = () => [...document.querySelectorAll('script')].map((script) => script.src).filter(Boolean)
const player = () => FakePlayer.made.at(-1)!

/** YouTube's loader arrives: it defines `YT` and calls the page back. */
async function loaderArrives() {
  window.YT = { Player: FakePlayer }
  await act(async () => void window.onYouTubeIframeAPIReady?.())
}

let sent: Record<string, { answer: { answer: null | string; videoAt?: number }; at: number }>

beforeEach(() => {
  FakePlayer.made = []
  sent = {}
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    Object.assign(sent, JSON.parse(String(init.body)).answers)
    return Response.json({ answeredAt: Object.fromEntries(Object.entries(sent).map(([key, { at }]) => [key, at])), answers: Object.fromEntries(Object.entries(sent).map(([key, { answer }]) => [key, answer])), kind: 'open', msLeft: null, now: Date.now() })
  }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete window.YT
  delete window.onYouTubeIframeAPIReady
  document.head.querySelectorAll('script').forEach((script) => script.remove())
})

const tree = (view: SheetView) => (
  <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
    <SheetScreen view={view} />
  </NextIntlClientProvider>
)
async function show(view: SheetView) {
  const shown = render(tree(view))
  await act(async () => {})
  return shown
}
const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const boxOf = (number: number, letter: string) => within(screen.getByRole('radiogroup', { name: new RegExp(`^Frage ${number}\\b`) })).getByRole('radio', { name: new RegExp(`^${letter}\\b`) })
const play = () => tap(screen.getByRole('button', { name: 'Play the video' }))

/** Taps play and lets YouTube load, up to a player that is ready. */
async function start() {
  await play()
  await loaderArrives()
  await player().ready()
}

describe('the video of a YouTube test on its sheet (#257)', () => {
  test('asks nothing of YouTube before the tap on play', async () => {
    await show(answering)
    expect(screen.getByRole('button', { name: 'Play the video' })).toBeInTheDocument()
    expect(scripts()).toEqual([])
    expect(document.querySelector('iframe, img')).toBeNull()
  })

  test('loads YouTube’s player on the tap, without cookies and in the page, and plays', async () => {
    await show(answering)
    await play()
    expect(scripts()).toEqual(['https://www.youtube.com/iframe_api'])
    await loaderArrives()
    expect(player().options).toMatchObject({
      host: 'https://www.youtube-nocookie.com',
      playerVars: { enablejsapi: 1, origin: window.location.origin, playsinline: 1, rel: 0 },
      videoId: VIDEO,
    })
    expect(player().playVideo).not.toHaveBeenCalled()
    await player().ready()
    expect(player().playVideo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Play the video' })).not.toBeInTheDocument()
    expect(document.querySelector('iframe')).not.toBeNull()
  })

  test('is not there for a link or a book', async () => {
    await show({ ...answering, test: { ...base.test, address: 'Musterbuch', source: 'book', videoId: null } })
    expect(screen.queryByRole('button', { name: 'Play the video' })).not.toBeInTheDocument()
  })

  test('keeps the moment of the video with each answer, only while the video is running', async () => {
    await show(answering)
    await tap(boxOf(1, 'a'))
    expect(sent['1'].answer).not.toHaveProperty('videoAt')

    await start()
    player().time = 95.8
    await tap(boxOf(2, 'b'))
    expect(sent['2'].answer).toMatchObject({ answer: 'b', videoAt: 95 })

    // Paused to think about it: the video still stands at the question.
    Object.assign(player(), { state: 2, time: 130.2 })
    await tap(boxOf(3, 'c'))
    expect(sent['3'].answer.videoAt).toBe(130)

    // Flagging is no answer: the moment stays.
    player().time = 500
    await tap(screen.getByRole('button', { name: 'Frage 3 unsicher' }))
    expect(sent['3'].answer).toMatchObject({ unsure: true, videoAt: 130 })

    // After the video has ended, and before it has started, its time says nothing.
    for (const state of [0, -1, 5]) {
      player().state = state
      await tap(boxOf(4, 'a'))
      expect(sent['4'].answer).not.toHaveProperty('videoAt')
    }
  })

  test('never moves, pauses or reloads for a mark, and stays loaded through hand-in, check and score', async () => {
    const shown = await show(answering)
    await start()
    const frame = document.querySelector('iframe')
    await tap(boxOf(1, 'a'))
    await tap(boxOf(1, 'b'))
    await act(async () => shown.rerender(tree({ ...base, key: {}, said: { answeredAt: {}, answers: {} }, state: 'checking' })))

    expect(document.querySelector('iframe')).toBe(frame)
    expect(FakePlayer.made).toHaveLength(1)
    expect(player().destroyed).toBe(false)
    expect(player().seekTo).not.toHaveBeenCalled()
    expect(player().playVideo).toHaveBeenCalledTimes(1)
  })

  test.each([
    [100, 'This video is not on YouTube any more.', false],
    [101, 'YouTube does not let this video play here.', false],
    [150, 'YouTube does not let this video play here.', false],
    [2, 'This video can’t play here.', true],
    [5, 'This video can’t play here.', true],
    [153, 'This video can’t play here.', true],
  ])('says why it can’t play (error %i) and offers it on YouTube; the sheet goes on', async (code, message, canRetry) => {
    await show(answering)
    await start()
    player().time = 40
    await player().fail(code)

    expect(screen.getByRole('status', { name: 'Video' })).toHaveTextContent(message)
    expect(screen.getByRole('link', { name: /Open it on YouTube/ })).toHaveAttribute('href', base.test.address)
    expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(canRetry)
    expect(player().destroyed).toBe(true)
    await tap(boxOf(1, 'a'))
    expect(sent['1'].answer).toEqual({ answer: 'a', filled: [], unsure: false })
  })

  test('says when YouTube can not be reached, and tries again', async () => {
    await show(answering)
    await play()
    await act(async () => void document.querySelector('script')!.dispatchEvent(new Event('error')))

    expect(screen.getByRole('status', { name: 'Video' })).toHaveTextContent('YouTube could not be reached.')
    expect(screen.getByRole('link', { name: /Open it on YouTube/ })).toBeInTheDocument()
    expect(scripts()).toEqual([])
    await tap(boxOf(1, 'a'))
    expect(sent['1'].answer.answer).toBe('a')

    await tap(screen.getByRole('button', { name: 'Try again' }))
    expect(scripts()).toEqual(['https://www.youtube.com/iframe_api'])
    await loaderArrives()
    await player().ready()
    expect(player().playVideo).toHaveBeenCalled()
  })

  test('tries again after an error in the middle, from the last moment the video is known to have stood at', async () => {
    await show(answering)
    await start()
    player().time = 95.8
    await tap(boxOf(1, 'a'))
    // Where the player still says where it was when it fails, that is where it goes on.
    player().time = 130.4
    await player().fail(5)
    await tap(screen.getByRole('button', { name: 'Try again' }))
    expect(FakePlayer.made).toHaveLength(2)
    expect(player().options.playerVars).toMatchObject({ start: 130 })
    await player().ready()
    expect(player().seekTo.mock.calls).toEqual([[130, true]])

    // Where it says nothing any more, the moment of the last answer is the last one known.
    player().time = 200
    await tap(boxOf(2, 'b'))
    player().time = 0
    await player().fail(5)
    await tap(screen.getByRole('button', { name: 'Try again' }))
    await player().ready()
    expect(player().seekTo.mock.calls).toEqual([[200, true]])
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  test('keeps the focus on the video when the button tapped goes away, and announces that it is loading', async () => {
    await show(answering)
    const button = screen.getByRole('button', { name: 'Play the video' })
    button.focus()
    await tap(button)
    const video = screen.getByRole('group', { name: 'Video' })
    expect(video).toHaveFocus()
    expect(screen.getByRole('status', { name: 'Video' })).toHaveTextContent('Loading the video…')

    await loaderArrives()
    await player().ready()
    expect(screen.getByRole('status', { name: 'Video' })).toHaveTextContent('')
    await player().fail(5)
    const again = screen.getByRole('button', { name: 'Try again' })
    again.focus()
    await tap(again)
    expect(video).toHaveFocus()
  })

  test('gives up on a player that does not get ready', async () => {
    vi.useFakeTimers()
    await show(answering)
    await play()
    await loaderArrives()
    await act(async () => void vi.advanceTimersByTime(20_000))

    expect(screen.getByRole('status', { name: 'Video' })).toHaveTextContent('YouTube could not be reached.')
    expect(player().destroyed).toBe(true)
  })

  test('loads the page again when it was reached from a page that may not load the player', async () => {
    const reload = vi.fn()
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: 'http://localhost/en/exams/dtz-b1/practise/sheets' } as PerformanceEntry])
    vi.stubGlobal('location', { origin: 'http://localhost', reload })
    await show(answering)
    expect(reload).toHaveBeenCalled()
  })
})

describe('replay after the hand-in (#257)', () => {
  const finished: Finished = {
    ...base,
    allReasons: [],
    attemptNumber: 1,
    firstParts: ['hoeren-1'],
    leftOut: false,
    reasons: {},
    key: { 2: { right: 'c' } },
    marks: {
      answeredAt: { 1: 1, 2: 1, 3: 1 },
      answers: { 1: { answer: 'a', filled: [], unsure: false, videoAt: 147 }, 2: { answer: 'b', filled: [], unsure: false, videoAt: 199 }, 3: { answer: 'c', filled: [], unsure: false, videoAt: 260 } },
    },
    results: { 1: true, 2: false, 3: true, 4: false },
    said: {},
    score: { areas: [{ area: 'hoeren', right: 2, total: 4 }], level: null, right: 2, teile: [{ area: 'hoeren', right: 2, teil: 1, total: 4 }], total: 4 },
    state: 'finished',
  }
  const replay = (number: number) => screen.getByRole('button', { name: new RegExp(`^Replay from .*, question ${number}$`) })

  test('plays each wrong answer from where its question was', async () => {
    await show(finished)
    expect(replay(2)).toHaveTextContent('Replay from 2:27')
    // No answer: from where the one before was answered.
    expect(replay(4)).toHaveTextContent('Replay from 4:20')
    expect(screen.queryByRole('button', { name: /question 1$/ })).not.toBeInTheDocument()
    expect(scripts()).toEqual([])
  })

  test('loads the player for the first replay and moves it for the next', async () => {
    await show(finished)
    await tap(replay(2))
    await loaderArrives()
    await player().ready()
    expect(player().seekTo).toHaveBeenLastCalledWith(147, true)
    expect(player().playVideo).toHaveBeenCalledTimes(1)

    await tap(replay(4))
    expect(FakePlayer.made).toHaveLength(1)
    expect(player().seekTo).toHaveBeenLastCalledWith(260, true)
    expect(player().playVideo).toHaveBeenCalledTimes(2)
  })

  test.each([[false, 'smooth'], [true, 'auto']])('brings a video that is out of view back for a replay, gliding only where motion is welcome (reduced: %s)', async (isReduced, behavior) => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: isReduced && query === '(prefers-reduced-motion: reduce)' })))
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ bottom: -100, top: -400 } as DOMRect)
    await show(finished)
    await tap(replay(2))
    expect(scrolled).toHaveBeenCalledWith({ behavior, block: 'nearest' })
    // The loader arrives all the same: what is still loading would be waited for by the next test.
    await loaderArrives()
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  })

  test('plays from the moment tapped last while the player is still loading', async () => {
    await show(finished)
    await tap(replay(2))
    await tap(replay(4))
    await loaderArrives()
    await player().ready()
    expect(FakePlayer.made).toHaveLength(1)
    expect(player().seekTo.mock.calls).toEqual([[260, true]])
  })

  test('works without replay where the video can’t play, and where no moment was kept', async () => {
    const shown = await show(finished)
    await tap(replay(2))
    await loaderArrives()
    await player().fail(150)
    expect(screen.queryByRole('button', { name: /^Replay from/ })).not.toBeInTheDocument()
    expect(screen.getByText('2 / 4')).toBeInTheDocument()

    await act(async () => shown.unmount())
    await show({ ...finished, marks: { answeredAt: {}, answers: {} } })
    expect(screen.queryByRole('button', { name: /^Replay from/ })).not.toBeInTheDocument()
  })
})
