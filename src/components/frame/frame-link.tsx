'use client'

import type { ComponentProps } from 'react'

import { Link } from '@/features/i18n/navigation'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'

/** A link of the frame's navigation. Shadowing loads as a page of its own: only such a page may ask for the microphone. */
export function FrameLink({ href, ...props }: Omit<ComponentProps<'a'>, 'href'> & { href: string }) {
  return href === '/shadowing' ? <ShadowingLink {...props} /> : <Link href={href} {...props} />
}
