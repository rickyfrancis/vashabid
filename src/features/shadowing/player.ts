import type { AttemptRecorder } from './attempt-recorder'
import {
  effectOf,
  startedSession,
  step,
  type LearnerEvent,
  type PlayerEvent,
  type SessionEvent,
  type ShadowingState,
} from './session'

/** What the player uses of an audio element. */
export type SessionAudio = Pick<
  HTMLAudioElement,
  | 'addEventListener'
  | 'currentTime'
  | 'defaultPlaybackRate'
  | 'duration'
  | 'ended'
  | 'error'
  | 'load'
  | 'pause'
  | 'play'
  | 'playbackRate'
  | 'preservesPitch'
  | 'removeAttribute'
  | 'src'
>

export interface Clock {
  clearTimeout(id: unknown): void
  setTimeout(run: () => void, ms: number): unknown
}

/** A recording that has not begun by then, or stopped and not gone on, counts as failed. */
export const LOAD_LIMIT_MS = 15_000
/** An attempt stops by itself then: a forgotten microphone does not stay on. */
export const RECORDING_LIMIT_MS = 30_000

interface PlayerParts<Sentence> {
  clock: Clock
  /** Called when the player first needs it, in the learner's click: browsers let it play from then on. */
  createAudio: () => SessionAudio
  objectUrls: { create(recording: Blob): string; revoke(url: string): void }
  /** A sentence's four steps are finished. */
  onShadowed: (sentence: Sentence) => void
  recorder: AttemptRecorder
}

/**
 * Carries out a shadowing session (#87): plays, pauses and records as the
 * session's state says (`effectOf`), and tells the session what became of it.
 *
 * There is one audio element, so one recording plays at a time. The learner's
 * attempt is an object URL in here and nowhere else; it is revoked with the
 * sentence, when another replaces it, and when the learner leaves the page.
 */
export class ShadowingPlayer<Sentence extends { recordingUrl: string }> {
  state: ShadowingState

  private attemptUrl: null | string = null
  private audio: null | SessionAudio = null
  private readonly listeners = new Set<() => void>()
  /** The pause, or the limit on an attempt. */
  private timer: unknown = null
  private loadTimer: unknown = null
  /** From the question for the microphone to the end of the attempt. */
  private recording = false

  constructor(
    private sentences: readonly Sentence[],
    private readonly parts: PlayerParts<Sentence>,
  ) {
    this.state = startedSession(sentences.length)
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  getState = (): ShadowingState => this.state

  /** The sentence the session is at; it changes only together with the state. */
  get sentence(): Sentence {
    return this.sentences[this.state.index]
  }

  send = (event: LearnerEvent): void => this.apply(event)

  /**
   * Other sentences, after the summary. `run` is the state's when they were
   * asked for: false, and nothing happens, when the learner has left the page
   * since, also when they are back.
   */
  goOnWith(sentences: readonly Sentence[], run: number): boolean {
    const event = { run, total: sentences.length, type: 'continue' } as const
    if (step(this.state, event) === this.state) return false
    this.sentences = sentences
    this.apply(event)
    return true
  }

  /** The learner leaves the page: no sound, no microphone, and no attempt is kept. */
  leave = (): void => {
    this.apply({ type: 'interrupt' })
    this.halt()
    this.unload()
  }

  /** The element lets go of what it loaded. */
  private unload(): void {
    this.audio?.removeAttribute('src')
    this.audio?.load()
  }

  private apply(event: SessionEvent): void {
    const before = this.state
    this.state = step(before, event)
    if (this.state === before) return

    if (!this.state.hasAttempt) this.dropAttempt()
    if (this.state.run !== before.run) this.carryOut()
    else if (this.state.phase === 'saving' && before.phase === 'recording') this.parts.recorder.stop()
    else if (this.state.speed !== before.speed && effectOf(this.state).kind === 'play-native') this.setSpeed(this.state.speed)

    if (this.state.shadowed.length > before.shadowed.length) this.parts.onShadowed(this.sentence)
    for (const listener of this.listeners) listener()
  }

  private carryOut(): void {
    this.halt()
    const effect = effectOf(this.state)
    const { run } = this.state
    switch (effect.kind) {
      case 'pause':
        this.timer = this.parts.clock.setTimeout(() => this.apply({ run, type: 'pause-over' }), effect.ms)
        break
      case 'play-attempt':
        this.play(this.attemptUrl ?? '', 1)
        break
      case 'play-native':
        this.play(this.sentence.recordingUrl, this.state.speed)
        break
      case 'record':
        this.record(run)
    }
  }

  /** Stops whatever runs. */
  private halt(): void {
    this.parts.clock.clearTimeout(this.timer)
    this.parts.clock.clearTimeout(this.loadTimer)
    this.audio?.pause()
    if (this.recording) this.parts.recorder.cancel()
    this.recording = false
  }

  private play(url: string, speed: number): void {
    const { run } = this.state
    const audio = (this.audio ??= this.newAudio())
    // The same recording again needs no second download, unless it failed.
    if (audio.src === url && !audio.error) audio.currentTime = 0
    else audio.src = url
    this.setSpeed(speed)
    this.expectSound()
    audio.play().catch((error: unknown) => {
      const { name } = error as Error
      // Something else plays by now, or nothing at all: that was asked for.
      if (name === 'AbortError') return
      this.apply({ run, type: name === 'NotAllowedError' ? 'blocked' : 'failed' })
    })
  }

  private setSpeed(speed: number): void {
    if (!this.audio) return
    // Loading a source sets the speed back to the default one.
    this.audio.defaultPlaybackRate = speed
    this.audio.playbackRate = speed
    this.audio.preservesPitch = true
  }

  /** News of the element is about what plays now only if its own state says so: events can arrive late. */
  private newAudio(): SessionAudio {
    const audio = this.parts.createAudio()
    const isPlaying = () => effectOf(this.state).kind.startsWith('play-')
    const report = (news: { seconds: number; type: 'ended' } | { type: 'failed' }) => {
      if (isPlaying()) this.apply({ ...news, run: this.state.run } as PlayerEvent)
    }
    audio.addEventListener('playing', () => this.parts.clock.clearTimeout(this.loadTimer))
    audio.addEventListener('waiting', () => {
      if (isPlaying()) this.expectSound()
    })
    audio.addEventListener('error', () => {
      if (audio.error) report({ type: 'failed' })
    })
    audio.addEventListener('ended', () => {
      if (!audio.ended) return
      // A recording sent without its length has none here, but it has an end.
      report({ seconds: Number.isFinite(audio.duration) ? audio.duration : audio.currentTime, type: 'ended' })
    })
    return audio
  }

  private expectSound(): void {
    const { run } = this.state
    this.parts.clock.clearTimeout(this.loadTimer)
    this.loadTimer = this.parts.clock.setTimeout(() => this.apply({ run, type: 'failed' }), LOAD_LIMIT_MS)
  }

  private record(run: number): void {
    const isCurrent = () => this.state.run === run
    this.recording = true
    this.parts.recorder.start({
      onFail: (reason) => {
        if (!isCurrent()) return
        this.recording = false
        this.apply({ reason, run, type: 'not-recorded' })
      },
      onStart: () => {
        if (!isCurrent()) return
        this.timer = this.parts.clock.setTimeout(() => this.apply({ type: 'stop-recording' }), RECORDING_LIMIT_MS)
        this.apply({ run, type: 'recording' })
      },
      onStop: (recording) => {
        if (!isCurrent()) return
        this.recording = false
        if (recording.size === 0) return this.apply({ reason: 'empty', run, type: 'not-recorded' })
        this.dropAttempt()
        this.attemptUrl = this.parts.objectUrls.create(recording)
        this.apply({ run, type: 'recorded' })
      },
    })
  }

  private dropAttempt(): void {
    if (!this.attemptUrl) return
    // It would keep the sound, though the address is gone.
    if (this.audio?.src === this.attemptUrl) this.unload()
    this.parts.objectUrls.revoke(this.attemptUrl)
    this.attemptUrl = null
  }
}
