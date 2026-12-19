import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { getKnownWordIds } from '@/features/learning/comprehensible.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getReadingPage } from '@/features/reading/detail'
import { getReader } from '@/features/reading/read-marks.server'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ batch: string }> }) {
  const { batch } = await params
  // The same arguments as the page's, so the request reads it once.
  const [{ options }, knownWords, reader] = await Promise.all([getLearningSetup(), getKnownWordIds(), getReader()])
  if (!(await getReadingPage(batch, options.hideVulgarAndOffensiveWords, knownWords, reader?.findRead ?? null))) notFound()
  return children
}
