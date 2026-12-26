'use client'

import { useSearchParams } from 'next/navigation'
import type { ComponentProps } from 'react'

import { Link } from '@/features/i18n/navigation'
import { keptFrom, ORIGIN_PARAMETER, originOf, type Origin } from './origin'

/** Where this page was opened from (#170): one value from the list; `getAll` so that two values name nothing. */
export function useOrigin(): null | Origin {
  const all = useSearchParams()?.getAll(ORIGIN_PARAMETER) ?? []
  return all.length === 1 ? originOf(all[0]) : null
}

/** A link that keeps the origin while it stays in the pages that show a way back by it. */
export function OriginLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  return <Link {...props} href={keptFrom(href, useOrigin())} />
}
