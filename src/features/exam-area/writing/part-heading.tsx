'use client'

import { cn } from '@/lib/cn'
import { useArrival } from '../speaking/use-arrival'

/** The heading of a part of the page. `arrives`: the part has just taken the place of another one, so it gets the focus. */
export function PartHeading({ arrives, children, className, id, lang }: { arrives: boolean; children: string; className?: string; id?: string; lang?: string }) {
  const heading = useArrival<HTMLHeadingElement>(arrives)
  return (
    <h2 className={cn('font-display text-2xl font-semibold text-foreground outline-none', className)} id={id} lang={lang} ref={heading} tabIndex={-1}>
      {children}
    </h2>
  )
}
