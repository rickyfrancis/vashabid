'use client'

import { useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'

import { usePathname } from '@/features/i18n/navigation'
import { isFramedPage, ORIGIN_PARAMETER, originOf } from './origin'

/** The exam area has a header of its own (#136). The layout is shared by all pages, so the address decides. */
export function HeaderSwitch({ exam, site }: { exam: ReactNode; site: ReactNode }) {
  const pathname = usePathname()
  // Word review, grammar and shadowing opened from the plan stand in the frame too (#170); `getAll` so that two values name nothing.
  const all = useSearchParams()?.getAll(ORIGIN_PARAMETER) ?? []
  const fromExam = all.length === 1 && originOf(all[0]) === 'exam' && isFramedPage(pathname)
  return pathname === '/exam' || pathname.startsWith('/exam/') || fromExam ? exam : site
}
