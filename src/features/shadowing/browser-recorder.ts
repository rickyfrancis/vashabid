import type { AttemptHeard, AttemptRecorder } from './attempt-recorder'

/**
 * Records attempts with the browser's `MediaRecorder`, into memory. The
 * microphone is asked for when an attempt begins, and its tracks are stopped
 * whenever one is over: finished, given up, failed, or allowed too late.
 */
export class BrowserRecorder implements AttemptRecorder {
  /** Ends the attempt under way: hands over what was recorded, or forgets it. */
  private current: { forget(): void; stop(): void } | null = null

  cancel(): void {
    this.current?.forget()
    this.current = null
  }

  stop(): void {
    this.current?.stop()
  }

  start(heard: AttemptHeard): void {
    this.cancel()
    let stream: MediaStream | null = null
    let recorder: MediaRecorder | null = null
    let over = false

    /** Releases the microphone; false when that was done before. */
    const finish = () => {
      if (over) return false
      over = true
      stream?.getTracks().forEach((track) => track.stop())
      return true
    }
    this.current = {
      forget: () => {
        if (finish() && recorder && recorder.state !== 'inactive') recorder.stop()
      },
      stop: () => {
        if (recorder && recorder.state !== 'inactive') recorder.stop()
      },
    }

    const record = async () => {
      // Browsers offer no microphone on a plain http address.
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new DOMException('This browser offers no microphone here', 'NotSupportedError')
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (over) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const parts: Blob[] = []
      recorder = new MediaRecorder(stream)
      const { mimeType } = recorder
      recorder.addEventListener('dataavailable', (event) => parts.push(event.data))
      recorder.addEventListener('stop', () => {
        if (finish()) heard.onStop(new Blob(parts, { type: recorder?.mimeType || mimeType }))
      })
      recorder.start()
      heard.onStart()
    }
    record().catch((error: unknown) => {
      const { name } = error as Error
      if (finish()) heard.onFail(name === 'NotAllowedError' || name === 'SecurityError' ? 'refused' : 'missing')
    })
  }
}
