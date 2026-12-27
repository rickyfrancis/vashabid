'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

import { cn } from '@/lib/cn'

export type ScrollRegionProps = {
  children: ReactNode
  className?: string
  /** The ids of what names the content: a table's caption or the heading above it. */
  labelledBy: string
}

/**
 * A box that scrolls sideways when its content is wider, such as a table (#242). While it scrolls it is a named region
 * that takes the focus, so the arrow keys move it; a box whose content fits is no stop for the keyboard. The server, and a
 * browser without JavaScript, cannot measure, so there it is always the region.
 */
export function ScrollRegion({ children, className, labelledBy }: ScrollRegionProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(true)

  // After every render, so content that was replaced is watched too.
  useEffect(() => {
    const box = ref.current
    if (!box || typeof ResizeObserver === 'undefined') return
    // The observer also reports once for everything it starts to watch.
    const observer = new ResizeObserver(() => setScrolls(box.scrollWidth > box.clientWidth))
    // A table deeper inside can outgrow the box while everything between keeps its size.
    for (const element of [box, ...box.children, ...box.querySelectorAll('table')]) observer.observe(element)
    return () => observer.disconnect()
  })

  return (
    <div
      aria-labelledby={scrolls ? labelledBy : undefined}
      className={cn(
        'overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
        className,
      )}
      ref={ref}
      role={scrolls ? 'region' : undefined}
      tabIndex={scrolls ? 0 : undefined}
    >
      {children}
    </div>
  )
}
