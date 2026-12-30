import { useEffect } from 'react'

import { recordsOn } from '@/lib/security-headers'

/**
 * Loads the page again if the browser came here from another page without
 * loading this one, as it does after signing in. Browsers take the leave to
 * use the microphone from the page they loaded (`recordingPages` in the
 * security headers), and the other one has none.
 */
export function useOwnPolicy(): void {
  useEffect(() => {
    const [loaded] = performance.getEntriesByType?.('navigation') ?? []
    if (!loaded) return
    const at = new URL(loaded.name).pathname
    // Loading it again where it was loaded brings the same policy: an encoded address would reload for ever.
    if (!recordsOn(at) && at !== window.location.pathname) window.location.reload()
  }, [])
}
