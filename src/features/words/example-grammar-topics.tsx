'use client'

import { BookOpen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { Link } from '@/features/i18n/navigation'
import type { ExampleGrammarTopicViewModel } from './example-grammar-view-model'

/**
 * "Grammar in this sentence" (#31): the grammar topics found in an example,
 * as links to the topic pages, in a labelled group (not a nested list, so
 * each example stays one list item). Nothing when the example has none.
 */
export function ExampleGrammarTopics({ topics }: { topics: readonly ExampleGrammarTopicViewModel[] }) {
  const t = useTranslations('WordExamples')
  const labelID = useId()

  if (topics.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
      <span className="inline-flex items-center gap-1 font-bold uppercase tracking-[0.12em] text-muted" id={labelID}>
        <BookOpen aria-hidden="true" size={12} />
        {t('grammarTitle')}
      </span>
      <div aria-labelledby={labelID} className="flex flex-wrap gap-1.5" role="group">
        {topics.map((topic) => (
          <Link
            className="inline-flex rounded-full border border-border px-2.5 py-0.5 font-semibold text-brand-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-200"
            href={`/grammar/${topic.slug}`}
            key={topic.slug}
          >
            {topic.title}
          </Link>
        ))}
      </div>
    </div>
  )
}
