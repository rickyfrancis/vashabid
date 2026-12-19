import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { getGrammarDetail } from '@/features/grammar/detail'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'

/** Asks for the page before its loading state begins: a missing one answers 404 (#166). */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { options } = await getLearningSetup()
  if (!(await getGrammarDetail(slug, options.hideVulgarAndOffensiveWords))) notFound()
  return children
}
