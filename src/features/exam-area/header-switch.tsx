'use client'

import type { ReactNode } from 'react'

import { usePathname } from '@/features/i18n/navigation'
import { isFramedPage } from './origin'
import { useOrigin } from './origin-link'

/** The exam area has a header of its own (#136). The layout is shared by all pages, so the address decides. */
export function HeaderSwitch({ exam, site }: { exam: ReactNode; site: ReactNode }) {
  const pathname = usePathname()
  // Word review, grammar and shadowing opened from the plan stand in the frame too (#170).
  const fromExam = useOrigin() === 'exam' && isFramedPage(pathname)
  return pathname === '/exam' || pathname.startsWith('/exam/') || fromExam ? exam : site
}
