import { Flag, Layers, Radio } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useId } from 'react'

import { PageContainer } from '@/components/layout'
import { Badge, Card, EmptyState, ScrollRegion, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { usePercent } from './coverage-format'
import type {
  BatchListPageViewModel,
  BatchListProgressViewModel,
  CefrMilestoneViewModel,
} from './types'

const linkStyles =
  'rounded-md font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function Milestone({ milestone }: { milestone: CefrMilestoneViewModel }) {
  const t = useTranslations('Batches')
  const format = useFormatter()
  const reachedAt = t('milestoneReachedAt', { batch: milestone.batch })

  return (
    <li data-testid={`cefr-milestone-${milestone.cefrLevel}`}>
      <Card className="h-full border-t-4 border-t-brand-700 p-5 dark:border-t-brand-300">
        <Badge tone="brand">{milestone.cefrLevel}</Badge>
        <p className="mt-3 font-display text-xl font-semibold text-foreground">
          {milestone.batchListed ? (
            <Link className={linkStyles} href={`/batches/${milestone.batch}`}>
              {reachedAt}
            </Link>
          ) : (
            reachedAt
          )}
        </p>
        <p className="mt-2 text-sm text-muted">
          {t('milestoneWords', {
            learnt: milestone.learntWords,
            rated: milestone.ratedWords,
            share: format.number(milestone.share, { maximumFractionDigits: 1, style: 'percent' }),
          })}
        </p>
      </Card>
    </li>
  )
}

/**
 * The batch list; with a learner's `progress`, each batch's "64/100" and the
 * current batch. A visitor sees the plain list.
 */
export function BatchListPageContent({
  page,
  progress,
}: {
  page: BatchListPageViewModel
  progress?: BatchListProgressViewModel | null
}) {
  const captionID = useId()
  const t = useTranslations('Batches')
  const gradedInput = useTranslations('GradedInput')
  const percent = usePercent()
  const progressOf = new Map((progress?.batches ?? []).map((entry) => [entry.batch, entry]))

  return (
    <PageContainer className="flex-1 py-12 sm:py-16 lg:py-20">
      <header className="border-b border-border pb-8">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-5 max-w-3xl text-balance font-display text-5xl font-semibold leading-[0.98] tracking-[-0.035em] text-foreground sm:text-6xl">
          {t('title')}
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-lg leading-8 text-muted">{t('description')}</p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Badge className="gap-2" tone="accent">
            <Layers aria-hidden="true" size={14} />
            {t('batchCount', { count: page.batches.length })}
          </Badge>
          <Link className={buttonStyles({ variant: 'secondary' })} href="/graded-input">
            <Radio aria-hidden="true" size={17} />
            {gradedInput('listLink')}
          </Link>
        </div>
      </header>

      <section aria-labelledby="cefr-milestones-title" className="mt-10" data-testid="cefr-milestones">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
            <Flag aria-hidden="true" size={18} strokeWidth={1.8} />
          </span>
          <h2
            className="font-display text-3xl font-semibold tracking-tight text-foreground"
            id="cefr-milestones-title"
          >
            {t('milestonesTitle')}
          </h2>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">{t('milestonesDescription')}</p>
        {page.milestones.length > 0 ? (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {page.milestones.map((milestone) => (
              <Milestone key={milestone.cefrLevel} milestone={milestone} />
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-sm italic text-muted">{t('milestonesEmpty')}</p>
        )}
      </section>

      <section className="mt-12">
        {page.batches.length === 0 ? (
          <EmptyState description={t('emptyDescription')} headingLevel={2} title={t('emptyTitle')} />
        ) : (
          <ScrollRegion className="rounded-2xl border border-border bg-surface shadow-sm" labelledBy={captionID}>
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only" id={captionID}>{t('tableCaption')}</caption>
              <thead className="bg-surface-muted/70 text-xs font-bold uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="px-4 py-3" scope="col">{t('batchColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('wordsColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('spokenColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('gainColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('writtenColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('gainColumn')}</th>
                  <th className="px-4 py-3" scope="col">{t('levelsColumn')}</th>
                  {progress ? (
                    <th className="px-4 py-3 text-right" scope="col">{t('progressColumn')}</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {page.batches.map((batch) => (
                  <tr data-testid={`batch-row-${batch.batch}`} key={batch.batch}>
                    <th className="px-4 py-3" scope="row">
                      <span className="flex flex-wrap items-center gap-2">
                        <Link className={linkStyles} href={`/batches/${batch.batch}`}>
                          {t('batchName', { batch: batch.batch })}
                        </Link>
                        {progress?.currentBatch === batch.batch ? (
                          <Badge tone="accent">{t('currentBatch')}</Badge>
                        ) : null}
                      </span>
                    </th>
                    <td className="px-4 py-3 text-right tabular-nums">{batch.words}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {percent(batch.coverage.spoken)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted">
                      {percent(batch.gain.spoken, 2, true)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {percent(batch.coverage.written)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted">
                      {percent(batch.gain.written, 2, true)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex flex-wrap gap-1">
                        {batch.cefrLevelsReached.map((level) => (
                          <Badge key={level} tone="brand">
                            {level}
                          </Badge>
                        ))}
                      </span>
                    </td>
                    {progress ? (
                      <td
                        className="px-4 py-3 text-right font-semibold tabular-nums"
                        data-testid="batch-progress"
                      >
                        {progressOf.has(batch.batch)
                          ? t('progressFraction', {
                              inVocabulary: progressOf.get(batch.batch)?.inVocabulary ?? 0,
                              total: progressOf.get(batch.batch)?.total ?? 0,
                            })
                          : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
      </section>
    </PageContainer>
  )
}
