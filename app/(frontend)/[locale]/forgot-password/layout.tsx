import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { parseEmailSettings } from '@/lib/email'

/** Without email settings there is no such page: decided before its loading state begins, so that it answers 404 (#166). */
export default function Layout({ children }: { children: ReactNode }) {
  if (!parseEmailSettings()) notFound()
  return children
}
