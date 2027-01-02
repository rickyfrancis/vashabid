'use client'

import { Link2 } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'
import { grammaticalCaseNames } from './forms'
import { RelationExample, RelationSection } from './relation-section'
import type { WordDetailFixedPrepositionViewModel } from './relations-view-model'

/** The prepositions an adjective or noun takes (die Angst vor + Dat), shown above its collocations. */
export function WordFixedPrepositions({
  fixedPrepositions,
}: {
  fixedPrepositions: readonly WordDetailFixedPrepositionViewModel[]
}) {
  const t = useTranslations('WordRelations')
  if (fixedPrepositions.length === 0) return null

  return (
    <RelationSection icon={Link2} id="word-fixed-prepositions-title" title={t('fixedPrepositionsTitle')}>
      <ul aria-label={t('fixedPrepositionsTitle')} className="grid gap-3 sm:grid-cols-2">
        {fixedPrepositions.map((row) => (
          <li key={row.display}>
            <Card className="h-full p-5">
              <p className="font-display text-xl font-semibold text-foreground" lang="de">
                {row.display}
              </p>
              <p className="mt-1 text-sm font-semibold text-accent-700 dark:text-accent-300" lang="de">
                {row.grammaticalCase
                  ? `${row.preposition} + ${grammaticalCaseNames[row.grammaticalCase]}`
                  : row.preposition}
              </p>
              {row.pattern ? (
                <p className="mt-1 text-base text-foreground" lang="de">
                  {row.pattern}
                </p>
              ) : null}
              {row.english ? (
                <p className="mt-1 text-sm text-muted" lang="en">
                  {row.english}
                </p>
              ) : null}
              {row.example ? <RelationExample {...row.example} /> : null}
            </Card>
          </li>
        ))}
      </ul>
    </RelationSection>
  )
}
