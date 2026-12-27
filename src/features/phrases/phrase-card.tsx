'use client'

import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { Translation } from '@/features/i18n/translation'
import type { PhraseCardViewModel } from './types'

/** One phrase in a list: the phrase (German) linked to its page, its type, usage labels and first English term. */
export function PhraseCard({ phrase }: { phrase: PhraseCardViewModel }) {
  const t = useTranslations('Phrases')
  const usageLabel = useTranslations('UsageLabels')

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="min-w-0">
        <Link
          className="font-display text-xl font-semibold text-foreground underline-offset-4 hover:underline focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          href={`/phrases/${phrase.slug}`}
          lang="de"
        >
          {phrase.phrase}
        </Link>
        <Translation bangla={phrase.banglaMeaning} className="mt-1 text-sm leading-6 text-muted" english={phrase.english} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge>{t(`types.${phrase.type}`)}</Badge>
        {phrase.usageLabels.map((label) => (
          <Badge key={label} tone="accent">
            {usageLabel(label)}
          </Badge>
        ))}
      </div>
    </div>
  )
}
