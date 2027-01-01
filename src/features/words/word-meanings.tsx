'use client'

import { Library, Tags } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Badge, Card } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import type { WordUsageLabel } from './constants'
import type {
  WordDetailMeaningsViewModel,
  WordDetailSynonymViewModel,
} from './meanings-view-model'
import type { WordBrowseTopicViewModel } from './types'

function UsageLabelList({
  className,
  labels,
}: {
  className?: string
  labels: readonly WordUsageLabel[]
}) {
  const t = useTranslations('WordMeanings')
  const usageLabel = useTranslations('UsageLabels')
  if (labels.length === 0) return null

  return (
    <ul aria-label={t('usageLabelsLabel')} className={cn('flex flex-wrap gap-1.5', className)}>
      {labels.map((label) => (
        <li key={label}>
          <Badge tone="accent">{usageLabel(label)}</Badge>
        </li>
      ))}
    </ul>
  )
}

/** A meaning's own topics (#235), each linked to the words with that topic, like the word's topics at the top. */
function TopicList({ topics }: { topics: readonly WordBrowseTopicViewModel[] }) {
  const t = useTranslations('WordMeanings')
  if (topics.length === 0) return null

  return (
    <ul aria-label={t('topicsLabel')} className="flex flex-wrap gap-1.5">
      {topics.map((topic) => (
        <li key={topic.slug}>
          <Link
            className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            href={`/words?topic=${encodeURIComponent(topic.slug)}`}
          >
            <Badge className="gap-1.5">
              <Tags aria-hidden="true" size={12} />
              {topic.name}
            </Badge>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Synonyms or antonyms: list words link to their pages, others are plain terms. */
function SynonymList({
  label,
  synonyms,
}: {
  label: string
  synonyms: readonly WordDetailSynonymViewModel[]
}) {
  const t = useTranslations('WordMeanings')
  const usageLabel = useTranslations('UsageLabels')
  if (synonyms.length === 0) return null

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 text-sm">
      <span className="font-semibold text-muted">{label}</span>
      <ul aria-label={label} className="flex flex-wrap gap-x-1 gap-y-1.5" lang="de">
        {synonyms.map((synonym, index) => (
          <li
            className={cn(
              'after:text-muted after:content-[","] last:after:content-none',
              synonym.flagged ? 'text-muted' : 'text-foreground',
            )}
            key={`${synonym.term}-${index}`}
            title={synonym.flagged ? t('flaggedTitle') : undefined}
          >
            {synonym.slug ? (
              <Link
                className="font-semibold text-brand-800 underline underline-offset-4 hover:text-brand-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-200"
                href={`/words/${synonym.slug}`}
              >
                {synonym.term}
              </Link>
            ) : (
              <span>{synonym.term}</span>
            )}
            {synonym.usageLabels.length > 0 ? (
              <span className="ml-1 text-xs italic text-muted" lang="en">
                ({synonym.usageLabels.map((label) => usageLabel(label)).join(', ')})
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The word page's meanings section: the word's meanings in Wörter's order,
 * each with its usage labels, German definition, English terms and gloss, its
 * synonyms and antonyms and its topics; then the word's top and word-level synonyms and antonyms.
 */
export function WordMeanings({ word }: { word: WordDetailMeaningsViewModel }) {
  const t = useTranslations('WordMeanings')
  const { meanings, topSynonyms, wordSynonyms } = word
  const hasRelated =
    topSynonyms.synonyms.length > 0 ||
    topSynonyms.antonyms.length > 0 ||
    wordSynonyms.synonyms.length > 0 ||
    wordSynonyms.antonyms.length > 0

  if (meanings.length === 0 && !hasRelated) return null

  return (
    <section aria-labelledby="word-meanings-title">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-950">
          <Library aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">
            {t('eyebrow')}
          </p>
          <h2
            className="font-display text-3xl font-semibold tracking-tight text-foreground"
            id="word-meanings-title"
          >
            {t('title')}
          </h2>
        </div>
      </div>

      {meanings.length > 0 ? (
        <ol aria-label={t('meaningsLabel')} className="mt-6 space-y-3">
          {meanings.map((meaning, index) => (
            <li
              aria-label={t('meaningLabel', { number: index + 1 })}
              data-testid={`word-meaning-${meaning.meaningId}`}
              key={meaning.meaningId || index}
            >
              <Card className="flex gap-4 p-5 sm:p-6">
                <span className="font-mono text-lg font-semibold text-accent-700 dark:text-accent-300">
                  {index + 1}.
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  {meaning.homograph !== null || meaning.qualifier ? (
                    <p className="text-sm text-muted">
                      {meaning.homograph !== null ? (
                        <span className="mr-2 font-semibold">
                          {t('homographLabel', { number: meaning.homograph })}
                        </span>
                      ) : null}
                      {meaning.qualifier ? <em>{meaning.qualifier}</em> : null}
                    </p>
                  ) : null}
                  <UsageLabelList labels={meaning.usageLabels} />
                  {meaning.definitionGerman ? (
                    <p className="text-base leading-7 text-foreground" lang="de">
                      {meaning.definitionGerman}
                    </p>
                  ) : null}
                  {meaning.englishTerms.length > 0 ? (
                    <p className="font-semibold text-foreground" lang="en">
                      {meaning.englishTerms.join(', ')}
                    </p>
                  ) : null}
                  {meaning.englishGloss ? (
                    <p className="text-sm leading-6 text-muted" lang="en">
                      {meaning.englishGloss}
                    </p>
                  ) : null}
                  <SynonymList label={t('synonymsLabel')} synonyms={meaning.synonyms} />
                  <SynonymList label={t('antonymsLabel')} synonyms={meaning.antonyms} />
                  <TopicList topics={meaning.topics} />
                </div>
              </Card>
            </li>
          ))}
        </ol>
      ) : null}

      {hasRelated ? (
        <Card className="mt-4 space-y-3 p-5 sm:p-6">
          <h3 className="font-display text-xl font-semibold text-foreground">
            {t('relatedTitle')}
          </h3>
          <SynonymList label={t('topSynonymsLabel')} synonyms={topSynonyms.synonyms} />
          <SynonymList label={t('topAntonymsLabel')} synonyms={topSynonyms.antonyms} />
          <SynonymList label={t('moreSynonymsLabel')} synonyms={wordSynonyms.synonyms} />
          <SynonymList label={t('moreAntonymsLabel')} synonyms={wordSynonyms.antonyms} />
        </Card>
      ) : null}
    </section>
  )
}
