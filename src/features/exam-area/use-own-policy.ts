import { useEffect } from 'react'

/**
 * Loads the page again if the browser came here from a page without loading this one and that page's policies don't give
 * what this one needs: browsers keep the policies of the page they loaded (#146, #257). `allows` says whether the page
 * with an address has them; null where this one needs nothing. A link to such a page is a plain `<a>` where that can be,
 * so that this stays the fallback; it runs when the page arrives, before anything is typed on it.
 *
 * At most once at an address: loading it again where it was loaded brings the same policies. An encoded address is served
 * as the page it spells but with the ordinary policy, and would reload for ever.
 */
export function useOwnPolicy(allows: ((pathname: string) => boolean) | null): void {
  useEffect(() => {
    const [loaded] = performance.getEntriesByType?.('navigation') ?? []
    if (!allows || !loaded) return
    const at = new URL(loaded.name).pathname
    if (!allows(at) && at !== window.location.pathname) window.location.reload()
  }, [allows])
}
