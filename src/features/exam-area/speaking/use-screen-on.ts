'use client'

import { useEffect } from 'react'

/** Keeps the device's screen on while `wanted`, where the browser can. Nothing depends on it. */
export function useScreenOn(wanted: boolean) {
  useEffect(() => {
    if (!wanted || !navigator.wakeLock) return
    let lock: null | WakeLockSentinel = null
    let over = false

    async function ask() {
      // The browser lets go of the screen when the page is hidden, so this asks again when it is back.
      if (document.visibilityState !== 'visible') return
      try {
        const given = await navigator.wakeLock.request('screen')
        if (over) await given.release()
        else lock = given
      } catch {
        // Low battery, or the browser does not want to: the screen then goes dark as it always does.
      }
    }

    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', ask)
      lock?.release().catch(() => {})
    }
  }, [wanted])
}
