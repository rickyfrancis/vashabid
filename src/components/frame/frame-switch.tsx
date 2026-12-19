'use client'

import type { ReactNode } from 'react'

import { usePathname } from '@/features/i18n/navigation'

/** The design gallery is a page of its own, with its own root and `main`: it keeps the shell it had (#168). */
export function FrameSwitch({ framed, plain }: { framed: ReactNode; plain: ReactNode }) {
  return usePathname() === '/admin-design' ? plain : framed
}
