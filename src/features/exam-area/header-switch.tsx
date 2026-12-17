'use client'

import type { ReactNode } from 'react'

import { usePathname } from '@/features/i18n/navigation'

/** The exam area has a header of its own (#136). The layout is shared by all pages, so the address decides. */
export function HeaderSwitch({ exam, site }: { exam: ReactNode; site: ReactNode }) {
  const pathname = usePathname()
  return pathname === '/exam' || pathname.startsWith('/exam/') ? exam : site
}
