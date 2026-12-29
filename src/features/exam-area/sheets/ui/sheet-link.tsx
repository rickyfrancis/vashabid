'use client'

import { useLocale } from 'next-intl'
import type { ComponentProps } from 'react'

/**
 * A link to a page of the answer sheet. Not a `Link`: only a page loaded by its own address may load YouTube's player
 * (a sheet) or ask for the location (where one is begun) (#257). `useOwnPolicy` is for who arrives another way.
 */
export function SheetLink({ href, ...props }: ComponentProps<'a'> & { href: string }) {
  const locale = useLocale()
  return <a {...props} href={`/${locale}${href}`} />
}
