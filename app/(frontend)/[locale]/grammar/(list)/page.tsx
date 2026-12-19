import { redirect } from 'next/navigation'

import { GrammarBrowsePageContent } from '@/features/grammar/browse-page-content'
import { GrammarService } from '@/features/grammar/service'
import type { GrammarBrowseSearchParams } from '@/features/grammar/types'
import type { Locale } from '@/features/i18n/types'
import { getGrammarPath } from '@/features/learning/grammar-path.server'

type GrammarBrowsePageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<GrammarBrowseSearchParams>
}

export default async function GrammarBrowsePage({
  params,
  searchParams,
}: GrammarBrowsePageProps) {
  const [{ locale }, query, path] = await Promise.all([params, searchParams, getGrammarPath()])
  // With the grammar path on, each topic shows ready, not yet or done; off, the list as it was.
  const result = await new GrammarService().getBrowsePage(query, path)

  if (result.kind === 'redirect') {
    const canonicalQuery = new URLSearchParams(result.query).toString()
    redirect(`/${locale}/grammar${canonicalQuery ? `?${canonicalQuery}` : ''}`)
  }

  return <GrammarBrowsePageContent browse={result.page} />
}
