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
    if (loaded && !recordsOn(new URL(loaded.name).pathname)) window.location.reload()
  }, [])
}
