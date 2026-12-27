import { redirect } from 'next/navigation'

import { getSession } from '@/features/auth/session.server'
import { GrammarBrowsePageContent } from '@/features/grammar/browse-page-content'
import { GrammarService } from '@/features/grammar/service'
import type { GrammarBrowseSearchParams } from '@/features/grammar/types'
import type { Locale } from '@/features/i18n/types'
import { getGrammarPath } from '@/features/learning/grammar-path.server'
import { OnScreen } from '@/features/native-navigation/on-screen'

type GrammarBrowsePageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<GrammarBrowseSearchParams>
}

export default async function GrammarBrowsePage({
  params,
  searchParams,
}: GrammarBrowsePageProps) {
  const [{ locale }, query, path, session] = await Promise.all([params, searchParams, getGrammarPath(), getSession()])
  // With the grammar path on, each topic shows ready, not yet or done; off, the list as it was.
  const result = await new GrammarService().getBrowsePage(query, path)

  if (result.kind === 'redirect') {
    const canonicalQuery = new URLSearchParams(result.query).toString()
    redirect(`/${locale}/grammar${canonicalQuery ? `?${canonicalQuery}` : ''}`)
  }

  return (
    <>
      {/* A learner's path is read from their state: the day's progress snapshot is kept once it is on screen (#221). */}
      {path && session ? <OnScreen snapshot /> : null}
      <GrammarBrowsePageContent browse={result.page} />
    </>
  )
}
