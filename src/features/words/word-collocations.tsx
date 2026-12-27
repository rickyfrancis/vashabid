'use client'

import { Combine, ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Badge, Card } from '@/components/ui'
import { grammaticalCaseNames } from './forms'
import { RelatedWord, RelationExample, RelationSection } from './relation-section'
import type { WordDetailCollocationViewModel } from './relations-view-model'

/**
 * The words this word goes with: the pattern, the preposition and case, an
 * example with English, and the partner linked when it is a list word.
 * `lessCertain` says in words that these are weak ones (#230).
 */
export function WordCollocations({
  collocations,
  lessCertain = false,
}: {
  collocations: readonly WordDetailCollocationViewModel[]
  lessCertain?: boolean
}) {
  const t = useTranslations('WordRelations')
  if (collocations.length === 0) return null

  return (
    <RelationSection icon={Combine} id="word-collocations-title" title={t('collocationsTitle')}>
      {lessCertain ? <p className="mb-4 text-sm text-muted">{t('collocationsLessCertain')}</p> : null}
      <ul aria-label={t('collocationsTitle')} className="grid gap-3 sm:grid-cols-2">
        {collocations.map((row, index) => (
          <li key={`${row.partner}-${row.pattern}-${index}`}>
            <Card className="h-full p-5">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <RelatedWord slug={row.slug} word={row.partner} />
                {row.preposition ? (
                  <span className="text-sm text-muted" lang="de">
                    {row.preposition}
                  </span>
                ) : null}
                {row.grammaticalCase ? (
                  <span className="text-sm font-semibold text-accent-700 dark:text-accent-300" lang="de">
                    {`+ ${grammaticalCaseNames[row.grammaticalCase]}`}
                  </span>
                ) : null}
                <Badge tone="brand">{t(`patterns.${row.pattern}`)}</Badge>
              </div>
              {row.phrase ? (
                <p className="mt-1 text-sm italic text-muted" lang="de">
                  {row.phrase}
                </p>
              ) : null}
              <RelationExample {...row.example} />
              {row.example.link ? (
                <a
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200"
                  href={row.example.link}
                  rel="noreferrer"
                  target="_blank"
                >
                  {t('newsArticle')}
                  <ExternalLink aria-hidden="true" size={12} />
                </a>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
    </RelationSection>
  )
}
