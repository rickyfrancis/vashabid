import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { getScenarioDetail } from '@/features/scenarios/detail'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!(await getScenarioDetail(slug))) notFound()
  return children
}
