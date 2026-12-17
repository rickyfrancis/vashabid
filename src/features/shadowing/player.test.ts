import { describe, expect, test, vi } from 'vitest'

import { LOAD_LIMIT_MS, RECORDING_LIMIT_MS, ShadowingPlayer } from './player'
import { FakeAudio, FakeClock, FakeRecorder, settled } from './test-support'

const URLS = ['https://tatoeba.org/audio/download/1', 'https://tatoeba.org/audio/download/2']
const SENTENCES = URLS.map((recordingUrl) => ({ recordingUrl }))

function setup() {
  const audio = new FakeAudio()
  const clock = new FakeClock()
  const recorder = new FakeRecorder()
  const kept = new Set<string>()
  let made = 0
  const onShadowed = vi.fn()
  const player = new ShadowingPlayer(SENTENCES, {
    clock,
    createAudio: () => audio.asElement(),
    objectUrls: {
      create: () => {
        const url = `blob:attempt-${++made}`
        kept.add(url)
        return url
      },
      revoke: (url) => void kept.delete(url),
    },
    onShadowed,
    recorder,
  })
  return { audio, clock, kept, onShadowed, player, recorder }
}

const speech = () => new Blob(['speech'], { type: 'audio/webm' })

describe('playing a session', () => {
  test('plays the recording, waits as long as it was, plays it again and waits once more', () => {
    const { audio, clock, onShadowed, player } = setup()

    player.send({ type: 'start' })
    expect(audio.plays).toEqual([{ rate: 1, src: URLS[0] }])
    expect(audio.preservesPitch).toBe(true)

    audio.end(2.4)
    expect(player.state).toMatchObject({ phase: 'pausing', step: 'repeat' })
    clock.advance(2399)
    expect(audio.plays).toHaveLength(1)
    clock.advance(1)
    expect(audio.plays).toHaveLength(2)
    expect(player.state.step).toBe('shadow')

    audio.end(2.4)
    expect(onShadowed).not.toHaveBeenCalled()
    clock.advance(2400)
    expect(player.state.phase).toBe('done')
    expect(onShadowed.mock.calls).toEqual([[SENTENCES[0]]])

    player.send({ type: 'next' })
    expect(audio.plays.at(-1)).toEqual({ rate: 1, src: URLS[1] })
  })

  test('takes the length from where the recording ended when the browser does not know it', () => {
    const { audio, clock, player } = setup()
    player.send({ type: 'start' })
    audio.end(3, Number.POSITIVE_INFINITY)
    clock.advance(2999)
    expect(player.state.phase).toBe('pausing')
    clock.advance(1)
    expect(player.state.step).toBe('shadow')
  })

  test('the speed changes at once, pitch kept, and the pause with it', () => {
    const { audio, clock, player } = setup()
    player.send({ type: 'start' })
    player.send({ speed: 0.75, type: 'set-speed' })
    expect(audio.playbackRate).toBe(0.75)
    expect(audio.plays).toHaveLength(1)

    audio.end(3)
    clock.advance(3999)
    expect(player.state.phase).toBe('pausing')
    clock.advance(1)
    expect(audio.plays.at(-1)).toEqual({ rate: 0.75, src: URLS[0] })
    expect(audio.preservesPitch).toBe(true)
  })

  test('replay starts the recording from its beginning, and ends the pause it interrupts', () => {
    const { audio, clock, player } = setup()
    player.send({ type: 'start' })
    audio.end(2)
    clock.advance(1000)
    player.send({ type: 'replay' })
    expect(audio.currentTime).toBe(0)
    expect(audio.plays).toHaveLength(2)
    clock.advance(1500)
    // The first pause is over and done with.
    expect(player.state).toMatchObject({ phase: 'playing', step: 'repeat' })
  })

  test('moving on stops what plays', () => {
    const { audio, player } = setup()
    player.send({ type: 'start' })
    player.send({ type: 'skip' })
    expect(audio.plays.at(-1)?.src).toBe(URLS[1])
    player.send({ type: 'skip' })
    expect(player.state.phase).toBe('summary')
    expect(audio.paused).toBe(true)
  })

  test('goes on with other sentences after the summary', () => {
    const { audio, player } = setup()
    player.send({ type: 'start' })
    player.send({ type: 'skip' })
    player.send({ type: 'skip' })
    expect(player.goOnWith([{ recordingUrl: 'https://tatoeba.org/audio/download/3' }], player.state.run)).toBe(true)
    expect(player.state).toMatchObject({ index: 0, phase: 'playing', total: 1 })
    expect(audio.plays.at(-1)?.src).toBe('https://tatoeba.org/audio/download/3')
  })

  test('tells who listens about every change, and nobody who stopped listening', () => {
    const { player } = setup()
    const listener = vi.fn()
    const stop = player.subscribe(listener)
    player.send({ type: 'start' })
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    player.send({ type: 'skip' })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('a recording that does not play', () => {
  test('is left out when it fails to load', () => {
    const { audio, player } = setup()
    player.send({ type: 'start' })
    audio.fail()
    expect(player.state).toMatchObject({ failed: 1, index: 1, notice: 'recording-failed', phase: 'playing' })
    expect(audio.plays.at(-1)?.src).toBe(URLS[1])
  })

  test('is left out once when the browser says so twice', async () => {
    const { audio, player } = setup()
    audio.refuseWith = 'NotSupportedError'
    player.send({ type: 'start' })
    audio.fail()
    await settled()
    expect(player.state).toMatchObject({ failed: 1, index: 1 })
  })

  test('is left out when it never begins, or stops halfway and never goes on', () => {
    const { audio, clock, player } = setup()
    player.send({ type: 'start' })
    clock.advance(LOAD_LIMIT_MS)
    expect(player.state).toMatchObject({ failed: 1, index: 1 })

    audio.sound()
    clock.advance(LOAD_LIMIT_MS * 2)
    expect(player.state).toMatchObject({ index: 1, phase: 'playing' })
    audio.dispatchEvent(new Event('waiting'))
    clock.advance(LOAD_LIMIT_MS)
    expect(player.state).toMatchObject({ failed: 2, phase: 'summary' })
  })

  test('waits for the learner when the browser refuses to start it', async () => {
    const { audio, player } = setup()
    audio.refuseWith = 'NotAllowedError'
    player.send({ type: 'start' })
    await settled()
    expect(player.state).toMatchObject({ index: 0, notice: null, phase: 'blocked' })
    player.send({ type: 'replay' })
    expect(player.state.phase).toBe('playing')
  })

  test('is no failure when the learner moved on while it was loading', async () => {
    const { audio, player } = setup()
    audio.refuseWith = 'AbortError'
    player.send({ type: 'start' })
    await settled()
    expect(player.state).toMatchObject({ failed: 0, index: 0, phase: 'playing' })
  })
})

describe('an attempt', () => {
  test('is recorded without any other sound, then plays right after the native recording at normal speed', () => {
    const { audio, clock, kept, player, recorder } = setup()
    player.send({ type: 'start' })
    player.send({ speed: 0.75, type: 'set-speed' })
    audio.end(2)
    player.send({ type: 'record' })
    expect(audio.paused).toBe(true)
    recorder.heard?.onStart()
    expect(player.state.phase).toBe('recording')
    // The pause it interrupted does not go on.
    clock.advance(5000)
    expect(player.state.phase).toBe('recording')

    player.send({ type: 'stop-recording' })
    expect(recorder.stopped).toBe(1)
    expect(recorder.cancelled).toBe(0)
    recorder.heard?.onStop(speech())

    expect(audio.plays.at(-1)).toEqual({ rate: 0.75, src: URLS[0] })
    audio.end(2)
    expect(audio.plays.at(-1)).toEqual({ rate: 1, src: 'blob:attempt-1' })
    audio.end(4)
    expect(player.state.phase).toBe('waiting')
    expect([...kept]).toEqual(['blob:attempt-1'])
  })

  /** A player whose learner has recorded one attempt and compared it. */
  function compared() {
    const all = setup()
    all.player.send({ type: 'start' })
    all.audio.end(2)
    recordOne(all)
    return all
  }

  function recordOne({ audio, player, recorder }: ReturnType<typeof setup>) {
    player.send({ type: 'record' })
    recorder.heard?.onStart()
    player.send({ type: 'stop-recording' })
    recorder.heard?.onStop(speech())
    audio.end(2)
    audio.end(4)
  }

  test('replaces the one before, and is dropped when the learner moves on', () => {
    const all = compared()
    recordOne(all)
    expect([...all.kept]).toEqual(['blob:attempt-2'])
    all.player.send({ type: 'skip' })
    expect(all.kept.size).toBe(0)
  })

  test('made at the last sentence is not held by the audio element in the summary', () => {
    const all = compared()
    all.player.send({ type: 'skip' })
    recordOne(all)
    expect(all.audio.src).toBe('blob:attempt-2')
    all.player.send({ type: 'skip' })
    expect(all.player.state.phase).toBe('summary')
    expect(all.audio.src).toBe('')
  })

  test('stops by itself after a while', () => {
    const { clock, player, recorder } = setup()
    player.send({ type: 'start' })
    player.send({ type: 'record' })
    // Not while the browser asks for the microphone.
    clock.advance(RECORDING_LIMIT_MS)
    expect(recorder.stopped).toBe(0)
    recorder.heard?.onStart()
    clock.advance(RECORDING_LIMIT_MS)
    expect(recorder.stopped).toBe(1)
  })

  test('with nothing in it is none', () => {
    const { kept, player, recorder } = setup()
    player.send({ type: 'start' })
    player.send({ type: 'record' })
    recorder.heard?.onStart()
    player.send({ type: 'stop-recording' })
    recorder.heard?.onStop(new Blob([]))
    expect(player.state).toMatchObject({ hasAttempt: false, notice: 'nothing-recorded' })
    expect(kept.size).toBe(0)
  })

  test('that cannot be made leaves the session as it was', () => {
    const { player, recorder } = setup()
    player.send({ type: 'start' })
    player.send({ type: 'record' })
    recorder.heard?.onFail('refused')
    expect(player.state).toMatchObject({ notice: 'microphone-refused', phase: 'playing' })
  })

  test('is given up, microphone and all, when the learner moves on meanwhile', () => {
    const { kept, player, recorder } = setup()
    player.send({ type: 'start' })
    player.send({ type: 'record' })
    const { heard } = recorder
    player.send({ type: 'skip' })
    expect(recorder.cancelled).toBe(1)
    heard?.onStop(speech())
    expect(kept.size).toBe(0)
    expect(player.state).toMatchObject({ hasAttempt: false, index: 1, phase: 'playing' })
  })

  test('leaving the page stops everything and keeps nothing', () => {
    const all = compared()
    all.player.send({ type: 'record' })
    all.player.leave()
    expect(all.recorder.cancelled).toBe(1)
    expect(all.audio.paused).toBe(true)
    expect(all.audio.src).toBe('')
    expect(all.kept.size).toBe(0)
    expect(all.clock.waiting).toBe(0)
    expect(all.player.state).toMatchObject({ hasAttempt: false, phase: 'waiting' })

    // Back on the page, the session goes on.
    all.player.send({ type: 'replay' })
    expect(all.audio.plays.at(-1)?.src).toBe(URLS[0])
  })
})

describe('once the learner has left the page, nothing that arrives late starts sound, recording or a save', () => {
  type Setup = ReturnType<typeof setup>
  const MORE = [{ recordingUrl: 'https://tatoeba.org/audio/download/3' }]

  /** Each takes the session somewhere and returns what arrives late. */
  const late: Record<string, (all: Setup) => () => unknown> = {
    'a microphone allowed': ({ player, recorder }) => {
      player.send({ type: 'start' })
      player.send({ type: 'record' })
      const { heard } = recorder
      return () => heard?.onStart()
    },
    'a microphone refused': ({ player, recorder }) => {
      player.send({ type: 'start' })
      player.send({ type: 'record' })
      const { heard } = recorder
      return () => heard?.onFail('refused')
    },
    'a pause that is over, the last of the sentence': ({ audio, clock, player }) => {
      player.send({ type: 'start' })
      audio.end(2)
      clock.advance(2000)
      audio.end(2)
      return () => clock.advance(2000)
    },
    'a recording that ends': ({ audio, player }) => {
      player.send({ type: 'start' })
      return () => audio.end(2)
    },
    'a recording that fails to load': ({ audio, clock, player }) => {
      player.send({ type: 'start' })
      return () => {
        audio.fail()
        clock.advance(LOAD_LIMIT_MS)
      }
    },
    'a recording the browser refuses': ({ audio, player }) => {
      audio.refuseWith = 'NotSupportedError'
      player.send({ type: 'start' })
      return settled
    },
    'an attempt': ({ player, recorder }) => {
      player.send({ type: 'start' })
      player.send({ type: 'record' })
      recorder.heard?.onStart()
      player.send({ type: 'stop-recording' })
      const { heard } = recorder
      return () => heard?.onStop(speech())
    },
    'more sentences': ({ player }) => {
      player.send({ type: 'start' })
      player.send({ type: 'skip' })
      player.send({ type: 'skip' })
      const { run } = player.state
      return () => player.goOnWith(MORE, run)
    },
  }

  test.each(Object.keys(late))('%s', async (what) => {
    const all = setup()
    const { audio, clock, kept, onShadowed, player, recorder } = all
    const arrive = late[what](all)
    player.leave()
    const left = player.state
    const [plays, started] = [audio.plays.length, recorder.started]

    await arrive()
    expect(player.state).toEqual(left)
    expect(audio.plays).toHaveLength(plays)
    expect(recorder.started).toBe(started)
    expect(onShadowed).not.toHaveBeenCalled()
    expect(kept.size).toBe(0)
    expect(clock.waiting).toBe(0)

    // Shown again by the browser's "back", the session still works.
    if (left.phase === 'summary') player.goOnWith(MORE, player.state.run)
    else player.send({ type: 'replay' })
    expect(player.state.phase).toBe('playing')
    expect(audio.plays).toHaveLength(plays + 1)
  })
})
