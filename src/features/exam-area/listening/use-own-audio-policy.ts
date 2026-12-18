import { useEffect } from 'react'

import { playsOwnAudioOn } from '@/lib/security-headers'

/**
 * Loads the page again if the browser came here from a page that may not play the site's own audio, without loading
 * this one: browsers keep the policy of the page they loaded (`playsOwnAudioOn` in the security headers) (#146).
 */
export function useOwnAudioPolicy(): void {
  useEffect(() => {
    const [loaded] = performance.getEntriesByType?.('navigation') ?? []
    if (loaded && !playsOwnAudioOn(new URL(loaded.name).pathname)) window.location.reload()
  }, [])
}
