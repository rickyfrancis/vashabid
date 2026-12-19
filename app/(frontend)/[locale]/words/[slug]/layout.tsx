import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { getKnownWordIds } from '@/features/learning/comprehensible.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { getWordDetail } from '@/features/words/detail'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params
  // The same arguments as the page's, so the request reads the word once.
  const [{ options }, knownWords] = await Promise.all([getLearningSetup(), getKnownWordIds()])
  if (!(await getWordDetail(slug, options.hideVulgarAndOffensiveWords, knownWords))) notFound()
  return children
}
