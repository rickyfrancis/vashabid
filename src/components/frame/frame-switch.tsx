'use client'

import type { ReactNode } from 'react'

import { usePathname } from '@/features/i18n/navigation'

/**
 * The frame around every page but the design gallery. That is a page of its own, with its own root and `main`, which
 * brings the old shell itself (#168): so only one shell is ever made for a request.
 */
export function FrameSwitch({ bare, framed }: { bare: ReactNode; framed: ReactNode }) {
  return usePathname() === '/admin-design' ? bare : framed
}
