'use client'

import type { ComponentProps } from 'react'

import { Link } from '@/features/i18n/navigation'
import { LinkBusy } from '@/features/native-navigation/link-busy'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'

/** A link of the frame's navigation. Shadowing loads as a page of its own: only such a page may ask for the microphone. */
export function FrameLink({ children, href, ...props }: Omit<ComponentProps<'a'>, 'href'> & { href: string }) {
  if (href === '/shadowing') return <ShadowingLink {...props}>{children}</ShadowingLink>
  return (
    <Link data-busy-own="" href={href} {...props}>
      {children}
      <LinkBusy />
    </Link>
  )
}
