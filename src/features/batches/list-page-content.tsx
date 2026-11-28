import { Flag, Layers } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout'
import { Badge, Card, EmptyState } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { usePercent } from './coverage-format'
import type { BatchListPageViewModel, CefrMilestoneViewModel } from './types'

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

export function BatchListPageContent({ page }: { page: BatchListPageViewModel }) {
  const t = useTranslations('Batches')
  const percent = usePercent()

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
        <Badge className="mt-7 gap-2" tone="accent">
          <Layers aria-hidden="true" size={14} />
          {t('batchCount', { count: page.batches.length })}
        </Badge>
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
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">{t('tableCaption')}</caption>
              <thead className="bg-surface-muted/70 text-xs font-bold uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th className="px-4 py-3" scope="col">{t('batchColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('wordsColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('spokenColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('gainColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('writtenColumn')}</th>
                  <th className="px-4 py-3 text-right" scope="col">{t('gainColumn')}</th>
                  <th className="px-4 py-3" scope="col">{t('levelsColumn')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {page.batches.map((batch) => (
                  <tr data-testid={`batch-row-${batch.batch}`} key={batch.batch}>
                    <th className="px-4 py-3" scope="row">
                      <Link className={linkStyles} href={`/batches/${batch.batch}`}>
                        {t('batchName', { batch: batch.batch })}
                      </Link>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageContainer>
  )
}
