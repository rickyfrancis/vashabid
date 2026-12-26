'use client'

import { useEffect } from 'react'

/**
 * Puts the keyboard at a place of the page that a link leads to by its hash (#216): Next.js only scrolls there. On
 * arriving, and on each press of such a link, the same one again too.
 */
export function HashFocus({ ids }: { ids: readonly string[] }) {
  const list = ids.join(' ')
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const go = (hash: string) => {
      const id = hash.slice(1)
      if (!list.split(' ').includes(id)) return
      clearTimeout(timer)
      // After the router has had its turn.
      timer = setTimeout(() => document.getElementById(id)?.focus())
    }
    const onClick = (event: MouseEvent) => {
      // A press that opens the link elsewhere leaves this page as it is.
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (link instanceof HTMLAnchorElement && link.pathname === window.location.pathname) go(link.hash)
    }
    go(window.location.hash)
    document.addEventListener('click', onClick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', onClick)
    }
  }, [list])
  return null
}
