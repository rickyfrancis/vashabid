import { describe, expect, test } from 'vitest'

import { canGoOn, effectOf, pauseMs, startedSession, step as next, type SessionEvent, type ShadowingState } from './session'

type Unsent<Event> = Event extends { run: number } ? Omit<Event, 'run'> & { run?: number } : Event

const ofPlayer = ['blocked', 'ended', 'failed', 'not-recorded', 'pause-over', 'recorded', 'recording']

/** The session after these events; what the player reports carries the run it belongs to. */
function after(state: ShadowingState, ...events: Unsent<SessionEvent>[]): ShadowingState {
  return events.reduce(
    (current, event) => next(current, (ofPlayer.includes(event.type) ? { run: current.run, ...event } : event) as SessionEvent),
    state,
  )
}

const ended = { seconds: 2.4, type: 'ended' } as const
const pauseOver = { type: 'pause-over' } as const
const start = { type: 'start' } as const

/** A session of two sentences that has begun its first. */
const playing = () => after(startedSession(2), start)

describe('the four steps of a sentence', () => {
  test('waits for the learner to start', () => {
    expect(startedSession(2)).toMatchObject({ index: 0, phase: 'intro' })
    expect(effectOf(startedSession(2))).toEqual({ kind: 'none' })
  })

  test('listen, repeat in a pause, shadow along, repeat once more: then the sentence is shadowed and waits', () => {
    let state = playing()
    expect(state).toMatchObject({ phase: 'playing', step: 'listen' })
    expect(effectOf(state)).toEqual({ kind: 'play-native' })

    state = after(state, ended)
    expect(state).toMatchObject({ phase: 'pausing', step: 'repeat' })
    expect(effectOf(state)).toEqual({ kind: 'pause', ms: 2400 })

    state = after(state, pauseOver)
    expect(state).toMatchObject({ phase: 'playing', step: 'shadow' })

    state = after(state, ended)
    expect(state).toMatchObject({ phase: 'pausing', shadowed: [], step: 'repeat-hidden' })

    state = after(state, pauseOver)
    expect(state).toMatchObject({ index: 0, phase: 'done', shadowed: [0] })
    expect(effectOf(state)).toEqual({ kind: 'none' })
  })

  test('next goes on to the next sentence, and after the last to the summary', () => {
    const done = after(playing(), ended, pauseOver, ended, pauseOver)

    const second = after(done, { type: 'next' })
    expect(second).toMatchObject({ index: 1, phase: 'playing', step: 'listen' })

    const summary = after(second, ended, pauseOver, ended, pauseOver, { type: 'next' })
    expect(summary).toMatchObject({ phase: 'summary', shadowed: [0, 1] })
  })
})

describe('the pause', () => {
  test('is as long as the recording, and longer where it plays slower', () => {
    expect(pauseMs(2.4, 1)).toBe(2400)
    expect(pauseMs(2.4, 0.75)).toBe(3200)

    const slow = after(playing(), { speed: 0.75, type: 'set-speed' }, ended)
    expect(effectOf(slow)).toEqual({ kind: 'pause', ms: 3200 })
  })

  test('next ends it early: the learner has finished repeating', () => {
    expect(after(playing(), ended, { type: 'next' })).toMatchObject({ phase: 'playing', step: 'shadow' })
    expect(after(playing(), ended, pauseOver, ended, { type: 'next' })).toMatchObject({ phase: 'done', shadowed: [0] })
  })
})

describe('the controls', () => {
  const inRepeat = () => after(playing(), ended)
  const inShadow = () => after(inRepeat(), pauseOver)
  const done = () => after(inShadow(), ended, pauseOver)

  test('next waits for the recording to have played once: a step cut short is not finished', () => {
    expect(after(playing(), { type: 'next' })).toEqual(playing())
    expect(canGoOn(playing())).toBe(false)
    expect(after(inShadow(), { type: 'next' })).toEqual(inShadow())
    expect(canGoOn(inRepeat())).toBe(true)
    expect(canGoOn(done())).toBe(true)
  })

  test('skip leaves the sentence at any step, and it does not count as shadowed', () => {
    for (const state of [playing(), inRepeat(), inShadow(), after(inShadow(), ended)]) {
      expect(after(state, { type: 'skip' })).toMatchObject({ index: 1, phase: 'playing', shadowed: [], step: 'listen' })
    }
    expect(after(playing(), { type: 'skip' }, { type: 'skip' })).toMatchObject({ phase: 'summary', shadowed: [] })
  })

  test('skipping a sentence whose steps are finished keeps it counted', () => {
    expect(after(done(), { type: 'skip' })).toMatchObject({ index: 1, shadowed: [0] })
  })

  test('replay plays the recording again: a pause starts anew after it, and the step stays', () => {
    const again = after(playing(), { type: 'replay' })
    expect(again).toMatchObject({ phase: 'playing', step: 'listen' })
    expect(again.run).not.toBe(playing().run)

    const replayed = after(inRepeat(), { type: 'replay' })
    expect(replayed).toMatchObject({ phase: 'playing', step: 'repeat' })
    expect(after(replayed, ended)).toMatchObject({ phase: 'pausing', step: 'repeat' })
  })

  test('replay after the four steps plays it and comes back, counting the sentence once', () => {
    const replayed = after(done(), { type: 'replay' })
    expect(replayed).toMatchObject({ phase: 'playing', shadowed: [0] })
    expect(after(replayed, ended)).toMatchObject({ phase: 'done', shadowed: [0] })
    expect(after(replayed, { type: 'next' })).toMatchObject({ index: 1, shadowed: [0] })
  })

  test('loop plays the recording again and again, until it is switched off or the learner goes on', () => {
    const looping = after(playing(), { type: 'toggle-loop' })
    expect(looping.loop).toBe(true)
    // Switching it on does not interrupt what plays.
    expect(looping.run).toBe(playing().run)

    const second = after(looping, ended)
    expect(second).toMatchObject({ phase: 'playing', step: 'listen' })
    expect(second.run).not.toBe(looping.run)

    expect(after(second, { type: 'toggle-loop' }, ended)).toMatchObject({ phase: 'pausing', step: 'repeat' })
    expect(after(second, { type: 'next' })).toMatchObject({ loop: true, phase: 'pausing', step: 'repeat' })
  })

  test('changing the speed does not interrupt what plays, and holds for the next sentence', () => {
    const slower = after(playing(), { speed: 0.85, type: 'set-speed' })
    expect(slower).toEqual({ ...playing(), speed: 0.85 })
    expect(after(slower, { type: 'skip' }).speed).toBe(0.85)
  })

  test('news of something left behind changes nothing', () => {
    const state = inRepeat()
    expect(after(state, { ...ended, run: state.run - 1 }, { run: state.run - 1, type: 'pause-over' })).toEqual(state)
  })

  test('before the start and after the end they do nothing', () => {
    const summary = after(done(), { type: 'next' }, { type: 'skip' })
    for (const state of [startedSession(2), summary]) {
      expect(after(state, { type: 'next' }, { type: 'skip' }, { type: 'replay' })).toEqual(state)
    }
  })
})

const record = { type: 'record' } as const
const granted = { type: 'recording' } as const
const stop = { type: 'stop-recording' } as const
const recorded = { type: 'recorded' } as const

describe('recording an attempt', () => {
  const inRepeat = () => after(playing(), ended)

  test('asks for the microphone, records until the learner stops, then plays native and attempt one after the other', () => {
    const asking = after(inRepeat(), record)
    expect(asking).toMatchObject({ phase: 'asking', step: 'repeat' })
    expect(effectOf(asking)).toEqual({ kind: 'record' })

    const recording = after(asking, granted)
    expect(recording.phase).toBe('recording')
    // The same thing for the player: it must not begin the recording again.
    expect(recording.run).toBe(asking.run)

    const stopped = after(recording, stop)
    expect(stopped.phase).toBe('saving')
    expect(stopped.run).toBe(asking.run)

    const native = after(stopped, recorded)
    expect(native).toMatchObject({ hasAttempt: true, phase: 'comparing-native' })
    expect(effectOf(native)).toEqual({ kind: 'play-native' })

    const attempt = after(native, ended)
    expect(attempt.phase).toBe('comparing-attempt')
    expect(effectOf(attempt)).toEqual({ kind: 'play-attempt' })

    // Then it waits: to compare again, record again or go on.
    const waiting = after(attempt, { seconds: 9, type: 'ended' })
    expect(waiting).toMatchObject({ phase: 'waiting', seconds: 2.4, step: 'repeat' })
    expect(effectOf(waiting)).toEqual({ kind: 'none' })
    expect(after(waiting, { type: 'compare' })).toMatchObject({ phase: 'comparing-native' })
    expect(after(waiting, { type: 'next' })).toMatchObject({ phase: 'playing', step: 'shadow' })
  })

  test('after the four steps comes back to the finished sentence', () => {
    const done = after(inRepeat(), pauseOver, ended, pauseOver)
    expect(after(done, record, granted, stop, recorded, ended, ended)).toMatchObject({ phase: 'done', shadowed: [0] })
  })

  test('while listening counts as having heard the recording once it was compared with', () => {
    const waiting = after(playing(), record, granted, stop, recorded, ended, ended)
    expect(waiting).toMatchObject({ phase: 'waiting', step: 'listen' })
    expect(canGoOn(waiting)).toBe(true)
  })

  test('the attempt is gone with the sentence', () => {
    const waiting = after(inRepeat(), record, granted, stop, recorded, ended, ended)
    expect(after(waiting, { type: 'next' }).hasAttempt).toBe(true)
    expect(after(waiting, { type: 'skip' }).hasAttempt).toBe(false)
    expect(after(waiting, { type: 'skip' }, { type: 'compare' })).toMatchObject({ phase: 'playing' })
  })

  test('without a microphone, or when it is refused, the step starts again and the session goes on', () => {
    const refused = after(inRepeat(), record, { reason: 'refused', type: 'not-recorded' })
    expect(refused).toMatchObject({ hasAttempt: false, notice: 'microphone-refused', phase: 'pausing', step: 'repeat' })

    const missing = after(playing(), record, { reason: 'missing', type: 'not-recorded' })
    expect(missing).toMatchObject({ notice: 'microphone-missing', phase: 'playing', step: 'listen' })

    expect(after(playing(), record, { reason: 'busy', type: 'not-recorded' })).toMatchObject({ notice: 'microphone-busy' })

    const empty = after(inRepeat(), record, granted, stop, { reason: 'empty', type: 'not-recorded' })
    expect(empty).toMatchObject({ notice: 'nothing-recorded', phase: 'pausing' })

    // The learner's next move takes the message away.
    expect(after(refused, { type: 'next' }).notice).toBeNull()
  })

  test('an attempt that cannot be played says so and waits', () => {
    const comparing = after(inRepeat(), record, granted, stop, recorded, ended)
    expect(after(comparing, { type: 'failed' })).toMatchObject({
      hasAttempt: false,
      index: 0,
      notice: 'attempt-failed',
      phase: 'waiting',
    })
  })

  test('cannot begin before the session, after it or twice', () => {
    expect(after(startedSession(2), record)).toEqual(startedSession(2))
    const recording = after(inRepeat(), record, granted)
    expect(after(recording, record)).toEqual(recording)
    expect(after(inRepeat(), stop)).toEqual(inRepeat())
    expect(after(inRepeat(), { type: 'compare' })).toEqual(inRepeat())
  })
})

describe('when a recording does not play', () => {
  test('one that fails to load is left out with a message, and the session goes on', () => {
    const second = after(playing(), { type: 'failed' })
    expect(second).toMatchObject({ failed: 1, index: 1, notice: 'recording-failed', phase: 'playing', shadowed: [], step: 'listen' })
    // The message stays while the next sentence goes through its steps.
    expect(after(second, ended).notice).toBe('recording-failed')

    expect(after(second, { type: 'failed' })).toMatchObject({ failed: 2, notice: 'recording-failed', phase: 'summary' })
  })

  test('one the browser refuses to start waits for the learner, who plays it', () => {
    const blocked = after(playing(), { type: 'blocked' })
    expect(blocked).toMatchObject({ index: 0, notice: null, phase: 'blocked', step: 'listen' })
    expect(effectOf(blocked)).toEqual({ kind: 'none' })
    expect(canGoOn(blocked)).toBe(false)
    expect(after(blocked, { type: 'replay' })).toMatchObject({ phase: 'playing', step: 'listen' })
  })
})

test('when the learner leaves the page, everything stops and the session waits', () => {
  for (const state of [playing(), after(playing(), ended), after(playing(), ended, record, granted)]) {
    const left = after(state, { type: 'interrupt' })
    expect(left.phase).toBe('waiting')
    expect(effectOf(left)).toEqual({ kind: 'none' })
    expect(left.run).not.toBe(state.run)
  }
  expect(after(startedSession(2), { type: 'interrupt' }, { type: 'start' })).toMatchObject({ index: 0, phase: 'playing' })
})

test('more sentences that arrive after the learner left the summary change nothing; asked for again, they do', () => {
  const summary = after(playing(), { type: 'skip' }, { type: 'skip' })
  const left = after(summary, { type: 'interrupt' })
  expect(left).toMatchObject({ phase: 'summary', shadowed: summary.shadowed, total: summary.total })
  expect(after(left, { run: summary.run, total: 7, type: 'continue' })).toEqual(left)
  expect(after(left, { run: left.run, total: 7, type: 'continue' })).toMatchObject({ phase: 'playing', total: 7 })
})

test('the learner goes on with more sentences after the summary, at the same speed', () => {
  const summary = after(playing(), { speed: 0.75, type: 'set-speed' }, { type: 'skip' }, { type: 'skip' })
  expect(after(summary, { run: summary.run, total: 7, type: 'continue' })).toMatchObject({
    index: 0,
    phase: 'playing',
    shadowed: [],
    speed: 0.75,
    step: 'listen',
    total: 7,
  })
})
