import type { AttemptHeard, AttemptRecorder } from './attempt-recorder'
import type { Clock, SessionAudio } from './player'

/** An audio element without sound: it plays when told to and ends when the test says so. */
export class FakeAudio extends EventTarget {
  currentTime = 0
  defaultPlaybackRate = 1
  duration = Number.NaN
  ended = false
  error: null | { code: number } = null
  paused = true
  playbackRate = 1
  preservesPitch = false
  /** What was played, in order, with its speed. */
  readonly plays: { rate: number; src: string }[] = []
  /** Set to have the browser refuse the next play: `NotAllowedError`, or `AbortError`. */
  refuseWith: null | string = null
  private source = ''

  get src() {
    return this.source
  }

  set src(value: string) {
    this.source = value
    this.error = null
    this.ended = false
    this.currentTime = 0
    // As the browser does when it loads a source.
    this.playbackRate = this.defaultPlaybackRate
  }

  load() {}

  pause() {
    this.paused = true
  }

  async play() {
    this.plays.push({ rate: this.playbackRate, src: this.source })
    if (this.refuseWith) {
      const name = this.refuseWith
      this.refuseWith = null
      throw new DOMException('refused', name)
    }
    this.paused = false
    this.ended = false
  }

  removeAttribute(name: string) {
    if (name === 'src') this.source = ''
  }

  /** It starts to sound. */
  sound() {
    this.dispatchEvent(new Event('playing'))
  }

  /** It plays to its end. */
  end(seconds: number, duration = seconds) {
    this.currentTime = seconds
    this.duration = duration
    this.ended = true
    this.paused = true
    this.dispatchEvent(new Event('ended'))
  }

  fail() {
    this.error = { code: 4 }
    this.dispatchEvent(new Event('error'))
  }

  asElement() {
    return this as unknown as SessionAudio
  }
}

/** A clock the test moves. */
export class FakeClock implements Clock {
  private now = 0
  private next = 1
  private readonly timers = new Map<number, { at: number; run: () => void }>()

  clearTimeout = (id: unknown) => void this.timers.delete(id as number)

  setTimeout = (run: () => void, ms: number) => {
    this.timers.set(this.next, { at: this.now + ms, run })
    return this.next++
  }

  get waiting() {
    return this.timers.size
  }

  advance(ms: number) {
    this.now += ms
    for (const [id, timer] of [...this.timers]) {
      if (timer.at > this.now || !this.timers.delete(id)) continue
      timer.run()
    }
  }
}

/** A microphone the test speaks for. */
export class FakeRecorder implements AttemptRecorder {
  cancelled = 0
  heard: AttemptHeard | null = null
  started = 0
  stopped = 0

  cancel() {
    this.cancelled++
    this.heard = null
  }

  start(heard: AttemptHeard) {
    this.started++
    this.heard = heard
  }

  stop() {
    this.stopped++
  }
}

/** Let promises settle. */
export const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
