import { afterEach, describe, expect, test, vi } from 'vitest'

import { BrowserRecorder } from './browser-recorder'
import { settled } from './test-support'

class FakeTrack {
  stopped = false
  stop() {
    this.stopped = true
  }
}

/** As the browser's: it hands over what it has when it stops, also when the microphone goes away. */
class FakeMediaRecorder extends EventTarget {
  static last: FakeMediaRecorder
  mimeType = 'audio/webm;codecs=opus'
  state = 'inactive'
  constructor() {
    super()
    FakeMediaRecorder.last = this
  }
  start() {
    this.state = 'recording'
    this.dispatchEvent(new Event('start'))
  }
  stop() {
    this.state = 'inactive'
    this.dispatchEvent(Object.assign(new Event('dataavailable'), { data: new Blob(['speech']) }))
    this.dispatchEvent(new Event('stop'))
  }
}

function microphone(getUserMedia: () => Promise<unknown>) {
  const ask = vi.fn(getUserMedia)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: ask } })
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  return ask
}

const heard = () => ({ onFail: vi.fn(), onStart: vi.fn(), onStop: vi.fn() })
const stream = (track: FakeTrack) => ({ getTracks: () => [track] })

afterEach(() => vi.unstubAllGlobals())

describe('the microphone', () => {
  test('is asked for only to record, and released when the attempt is over', async () => {
    const track = new FakeTrack()
    const ask = microphone(async () => stream(track))
    const recorder = new BrowserRecorder()
    const attempt = heard()
    expect(ask).not.toHaveBeenCalled()

    recorder.start(attempt)
    await settled()
    expect(ask.mock.calls).toEqual([[{ audio: true }]])
    expect(attempt.onStart).toHaveBeenCalledTimes(1)
    expect(track.stopped).toBe(false)

    recorder.stop()
    expect(track.stopped).toBe(true)
    const [recording] = attempt.onStop.mock.calls[0] as [Blob]
    expect(recording.type).toBe('audio/webm;codecs=opus')
    expect(recording.size).toBe(6)
  })

  test('is released when the attempt is given up, and nothing is heard of it', async () => {
    const track = new FakeTrack()
    microphone(async () => stream(track))
    const recorder = new BrowserRecorder()
    const attempt = heard()
    recorder.start(attempt)
    await settled()

    recorder.cancel()
    expect(track.stopped).toBe(true)
    expect(attempt.onStop).not.toHaveBeenCalled()
  })

  test('is released at once when it is allowed after the learner moved on', async () => {
    const track = new FakeTrack()
    let allow: (value: unknown) => void = () => {}
    microphone(() => new Promise((resolve) => (allow = resolve)))
    const recorder = new BrowserRecorder()
    const attempt = heard()
    recorder.start(attempt)
    recorder.cancel()
    allow(stream(track))
    await settled()
    expect(track.stopped).toBe(true)
    expect(attempt.onStart).not.toHaveBeenCalled()
  })

  test('hands over what was recorded when it goes away by itself', async () => {
    const track = new FakeTrack()
    microphone(async () => stream(track))
    const attempt = heard()
    new BrowserRecorder().start(attempt)
    await settled()
    FakeMediaRecorder.last.stop()
    expect(attempt.onStop).toHaveBeenCalledTimes(1)
    expect(track.stopped).toBe(true)
  })

  test.each([
    ['NotAllowedError', 'refused'],
    ['SecurityError', 'refused'],
    ['NotFoundError', 'missing'],
    ['NotReadableError', 'missing'],
  ])('that answers %s is %s', async (name, reason) => {
    microphone(async () => {
      throw new DOMException('no', name)
    })
    const attempt = heard()
    new BrowserRecorder().start(attempt)
    await settled()
    expect(attempt.onFail.mock.calls).toEqual([[reason]])
  })

  test('is missing where the browser offers none: on a plain http address, or an old browser', async () => {
    for (const browser of [{}, { mediaDevices: { getUserMedia: vi.fn() } }]) {
      vi.stubGlobal('navigator', browser)
      vi.stubGlobal('MediaRecorder', undefined)
      const attempt = heard()
      new BrowserRecorder().start(attempt)
      await settled()
      expect(attempt.onFail.mock.calls).toEqual([['missing']])
    }
  })

  test('is released when the browser cannot record from it', async () => {
    const track = new FakeTrack()
    microphone(async () => stream(track))
    vi.stubGlobal(
      'MediaRecorder',
      class {
        constructor() {
          throw new DOMException('no codec', 'NotSupportedError')
        }
      },
    )
    const attempt = heard()
    new BrowserRecorder().start(attempt)
    await settled()
    expect(track.stopped).toBe(true)
    expect(attempt.onFail.mock.calls).toEqual([['missing']])
  })
})
