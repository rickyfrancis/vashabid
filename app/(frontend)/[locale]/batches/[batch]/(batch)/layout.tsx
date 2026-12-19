import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { getBatchPage } from '@/features/batches/detail'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ batch: string }> }) {
  const { batch } = await params
  const { options } = await getLearningSetup()
  if (!(await getBatchPage(batch, options.hideVulgarAndOffensiveWords))) notFound()
  return children
}
