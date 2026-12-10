import { ArrowLeft, ArrowRight, BookOpenText, ListOrdered } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout'
import { Badge, Card, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { CefrBadge } from '@/features/words/word-figures'
import { usePercent } from './coverage-format'
import type { BatchPageViewModel, BatchProgressViewModel, CoverageViewModel } from './types'

function CoverageFigure({
  coverage,
  gain,
  label,
}: {
  coverage: number
  gain: number
  label: string
}) {
  const t = useTranslations('Batches')
  const percent = usePercent()

  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-display text-4xl font-semibold tabular-nums text-foreground">
        {percent(coverage)}
      </dd>
      <dd className="mt-1 text-sm font-semibold tabular-nums text-accent-700 dark:text-accent-300">
        {t('gainLabel', { gain: percent(gain, 2, true) })}
      </dd>
    </div>
  )
}

function Coverage({ coverage, gain }: { coverage: CoverageViewModel; gain: CoverageViewModel }) {
  const t = useTranslations('Batches')

  return (
    <Card className="border-t-4 border-t-accent-500 p-6 sm:p-7" data-testid="batch-coverage">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('coverageAfter')}</h2>
      <dl className="mt-5 grid gap-6 sm:grid-cols-2">
        <CoverageFigure coverage={coverage.spoken} gain={gain.spoken} label={t('spokenLabel')} />
        <CoverageFigure coverage={coverage.written} gain={gain.written} label={t('writtenLabel')} />
      </dl>
    </Card>
  )
}

/** A batch page; with a learner's `progress`, how many of its words are in their vocabulary. */
export function BatchPageContent({
  page,
  progress,
}: {
  page: BatchPageViewModel
  progress?: BatchProgressViewModel | null
}) {
  const t = useTranslations('Batches')
  const wordType = useTranslations('WordTypes')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      <Link className={buttonStyles({ className: 'mb-7', variant: 'ghost' })} href="/batches">
        <ArrowLeft aria-hidden="true" size={17} />
        {t('backToBatches')}
      </Link>

      <article data-testid={`batch-${page.batch}`}>
        <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_28rem] lg:items-stretch">
          <Card className="border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 dark:border-t-brand-300">
            <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
              <span className="h-px w-8 bg-accent-500" />
              {t('eyebrow')}
            </p>
            <h1 className="mt-6 font-display text-5xl font-semibold tracking-[-0.04em] text-foreground sm:text-6xl">
              {t('batchName', { batch: page.batch })}
            </h1>
            <p className="mt-5 text-lg text-muted">
              {t('wordsDescription', { count: page.wordCount })}
            </p>
            {progress ? (
              <p
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold tabular-nums text-brand-900 dark:bg-brand-950 dark:text-brand-100"
                data-testid="batch-progress"
              >
                {t('progressInVocabulary', {
                  inVocabulary: progress.inVocabulary,
                  total: progress.total,
                })}
              </p>
            ) : null}
            {page.cefrLevelsReached.length > 0 ? (
              <p className="mt-4 flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                {t('levelsReached', { levels: page.cefrLevelsReached.join(', ') })}
              </p>
            ) : null}
            <Link
              className={buttonStyles({ className: 'mt-6', variant: 'secondary' })}
              href={`/batches/${page.batch}/reading`}
            >
              <BookOpenText aria-hidden="true" size={18} />
              {t('readingLink', { batch: page.batch })}
            </Link>
          </Card>
          <Coverage coverage={page.coverage} gain={page.gain} />
        </header>

        <section aria-labelledby="batch-words-title" className="mt-12">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-950">
              <ListOrdered aria-hidden="true" size={18} strokeWidth={1.8} />
            </span>
            <h2
              className="font-display text-3xl font-semibold tracking-tight text-foreground"
              id="batch-words-title"
            >
              {t('wordsTitle')}
            </h2>
          </div>
          {page.hiddenWords > 0 ? (
            <p className="mt-4 text-sm text-muted" data-testid="batch-hidden-words">
              {t('hiddenWords', { count: page.hiddenWords })}{' '}
              <Link className="font-semibold text-foreground underline underline-offset-4" href="/settings">
                {t('changeLearningOptions')}
              </Link>
            </p>
          ) : null}
          <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="batch-words">
            {page.words.map((word) => (
              <li data-rank={word.rank} key={word.slug}>
                <Card className="group relative flex h-full items-start gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
                  <span className="w-12 shrink-0 font-mono text-sm font-semibold tabular-nums text-muted">
                    <span className="sr-only">{t('rankLabel', { rank: word.rank })}</span>
                    <span aria-hidden="true">{word.rank}</span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-xl font-semibold text-foreground" lang="de">
                      <Link
                        className="rounded-md underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                        href={`/words/${word.slug}`}
                      >
                        {word.article ? (
                          <span className="mr-1.5 text-base font-medium italic text-accent-700 dark:text-accent-300">
                            {word.article}
                          </span>
                        ) : null}
                        {word.headword}
                      </Link>
                    </p>
                    <p className="mt-1 text-sm text-muted" lang="en">
                      {word.support.english ?? <span className="italic">{t('noMeaning')}</span>}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <CefrBadge estimated={word.cefrEstimated} level={word.cefrLevel} />
                      <Badge>{wordType(word.wordType)}</Badge>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <nav
          aria-label={t('batchNavigation')}
          className="mt-12 flex items-center justify-between gap-4 border-t border-border pt-6"
        >
          {page.previous ? (
            <Link className={buttonStyles({ variant: 'secondary' })} href={`/batches/${page.previous}`} rel="prev">
              <ArrowLeft aria-hidden="true" size={18} />
              {t('previousBatch', { batch: page.previous })}
            </Link>
          ) : (
            <span />
          )}
          {page.next ? (
            <Link className={buttonStyles({ variant: 'secondary' })} href={`/batches/${page.next}`} rel="next">
              {t('nextBatch', { batch: page.next })}
              <ArrowRight aria-hidden="true" size={18} />
            </Link>
          ) : null}
        </nav>
      </article>
    </PageContainer>
  )
}
