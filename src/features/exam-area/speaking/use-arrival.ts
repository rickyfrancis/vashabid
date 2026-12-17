'use client'

import { useEffect, useRef } from 'react'

/** How many frames the browser gets to settle where the page stands. */
const FRAMES = 3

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
    const bringIntoView = () => heading.current?.parentElement?.scrollIntoView({ behavior: 'instant', block: 'nearest' })
    bringIntoView()
    // And again: while what was there is swapped for this, the page is short and stands at its top, so there seems to be
    // nothing to do. A frame later the browser can be back where it was.
    let frames = 0
    let frame = requestAnimationFrame(function again() {
      bringIntoView()
      if ((frames += 1) < FRAMES) frame = requestAnimationFrame(again)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return heading
}
