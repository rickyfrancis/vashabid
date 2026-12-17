'use client'

import { useEffect, useRef } from 'react'

/**
 * For the heading of what has just come onto the page: brings it into view and gives it the focus, so that a screen
 * reader says it and nobody has to look for it. The heading needs `tabIndex={-1}`.
 */
export function useArrival<Heading extends HTMLElement>(wanted = true) {
  const heading = useRef<Heading>(null)
  const first = useRef(wanted)
  useEffect(() => {
    if (!first.current) return
    heading.current?.focus({ preventScroll: true })
    // With what stands right above it, such as the number of the step. At once: the site's smooth scrolling would stop
    // half-way when the page changes meanwhile.
    heading.current?.parentElement?.scrollIntoView({ behavior: 'instant', block: 'nearest' })
  }, [])
  return heading
}
