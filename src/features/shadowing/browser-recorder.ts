import type { AttemptHeard, AttemptRecorder } from './attempt-recorder'
import type { NoAttemptReason } from './session'

/** What the browser's errors mean. The last two: another app or a call has the microphone. */
const failures: Partial<Record<string, NoAttemptReason>> = {
  NotAllowedError: 'refused',
  SecurityError: 'refused',
  AbortError: 'busy',
  NotReadableError: 'busy',
}

/**
 * Records attempts with the browser's `MediaRecorder`, into memory. The
 * microphone is asked for when an attempt begins, and its tracks are stopped
 * whenever one is over: finished, given up, failed, or allowed too late. Then
 * nothing here holds its sound any more: only who was given it does.
 */
export class BrowserRecorder implements AttemptRecorder {
  /** The attempt under way, until it is over. Ends it: hands over what was recorded, or forgets it. */
  private current: { forget(): void; stop(): void } | null = null

  cancel(): void {
    this.current?.forget()
  }

  stop(): void {
    this.current?.stop()
  }

  start(heard: AttemptHeard): void {
    this.cancel()
    let stream: MediaStream | null = null
    let recorder: MediaRecorder | null = null
    let parts: Blob[] = []
    let over = false

    /** Releases the microphone and lets go of the attempt; false when that was done before. */
    const finish = () => {
      if (over) return false
      over = true
      stream?.getTracks().forEach((track) => track.stop())
      // Only its own: by the time this one ends, a newer one can be under way.
      if (this.current === attempt) this.current = null
      return true
    }
    const attempt = {
      forget: () => {
        if (finish() && recorder && recorder.state !== 'inactive') recorder.stop()
      },
      stop: () => {
        if (recorder && recorder.state !== 'inactive') recorder.stop()
      },
    }
    this.current = attempt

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
      recorder = new MediaRecorder(stream)
      const { mimeType } = recorder
      recorder.addEventListener('dataavailable', (event) => {
        // A recorder that is given up still says what it has.
        if (!over) parts.push(event.data)
      })
      recorder.addEventListener('stop', () => {
        if (!finish()) return
        const recording = new Blob(parts, { type: recorder?.mimeType || mimeType })
        parts = []
        heard.onStop(recording)
      })
      recorder.start()
      heard.onStart()
    }
    record().catch((error: unknown) => {
      const { name } = error as Error
      if (finish()) heard.onFail(failures[name] ?? 'missing')
    })
  }
}
