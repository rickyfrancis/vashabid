import { Filter, NotebookPen, SquareStack } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Select,
  buttonStyles,
} from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { GrammarCard } from './grammar-card'
import type { GrammarBrowsePageViewModel } from './types'

export function GrammarBrowsePageContent({
  browse,
}: {
  browse: GrammarBrowsePageViewModel
}) {
  const t = useTranslations('Grammar')
  const tPath = useTranslations('GrammarPath')

  return (
    <PageContainer className="flex-1 py-12 sm:py-16 lg:py-20">
      <div className="grid gap-10 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-12">
        <header className="relative border-b border-border pb-8 lg:col-start-2 lg:row-start-1">
          <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
            <span className="h-px w-8 bg-accent-500" />
            {t('eyebrow')}
          </p>
          <h1 className="mt-5 max-w-3xl text-balance font-display text-5xl font-semibold leading-[0.98] tracking-[-0.035em] text-foreground sm:text-6xl">
            {t('title')}
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-lg leading-8 text-muted">
            {t('description')}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Badge className="gap-2" tone="accent">
              <SquareStack aria-hidden="true" size={14} />
              {t('resultCount', { count: browse.count })}
            </Badge>
            <span className="text-sm text-muted">{t('supportHint')}</span>
          </div>
          {browse.topics.some((topic) => topic.mark) ? (
            <p className="mt-4 max-w-2xl text-sm leading-6 text-muted">{tPath('listNote')}</p>
          ) : null}
        </header>

        <aside className="lg:sticky lg:top-8 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start">
          <Card className="relative overflow-hidden border-t-4 border-t-accent-500 p-5 shadow-sm sm:p-6">
            <div
              aria-hidden="true"
              className="absolute -right-12 -top-14 size-32 rounded-full border border-accent-200/60 bg-accent-50/50 dark:border-accent-800/50 dark:bg-accent-950/20"
            />
            <form className="relative" method="get">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-950">
                  <Filter aria-hidden="true" size={18} strokeWidth={1.8} />
                </span>
                <div>
                  <h2 className="font-display text-2xl font-semibold text-foreground">
                    {t('filtersTitle')}
                  </h2>
                  <p className="mt-1 text-xs font-bold uppercase tracking-[0.15em] text-muted">
                    {t('filtersEyebrow')}
                  </p>
                </div>
              </div>

              <div className="mt-7 space-y-5">
                <div>
                  <label
                    className="mb-2 block text-sm font-semibold text-foreground"
                    htmlFor="grammar-filter-level"
                  >
                    {t('levelLabel')}
                  </label>
                  <Select
                    defaultValue={browse.filters.level ?? ''}
                    id="grammar-filter-level"
                    name="level"
                    size="lg"
                  >
                    <option value="">{t('allLevels')}</option>
                    {browse.options.levels.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label
                    className="mb-2 block text-sm font-semibold text-foreground"
                    htmlFor="grammar-filter-topic"
                  >
                    {t('topicLabel')}
                  </label>
                  <Select
                    defaultValue={browse.filters.topic ?? ''}
                    id="grammar-filter-topic"
                    name="topic"
                    size="lg"
                  >
                    <option value="">{t('allTopics')}</option>
                    {browse.options.topics.map((topic) => (
                      <option key={topic.slug} value={topic.slug}>
                        {topic.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <Button className="w-full" type="submit">
                  {t('applyFilters')}
                </Button>
                <Link
                  className={buttonStyles({
                    className: 'w-full',
                    variant: 'secondary',
                  })}
                  href="/grammar"
                >
                  {t('clearFilters')}
                </Link>
              </div>
            </form>
          </Card>
        </aside>

        <div className="min-w-0 lg:col-start-2 lg:row-start-2">
          {browse.topics.length > 0 ? (
            <div
              className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3"
              data-testid="grammar-browse-grid"
            >
              {browse.topics.map((topic) => (
                <GrammarCard
                  key={topic.slug}
                  testIdPrefix="browse-grammar"
                  topic={topic}
                />
              ))}
            </div>
          ) : (
            <div className="mt-8">
              <EmptyState
                action={
                  <Link
                    className={buttonStyles({ variant: 'secondary' })}
                    href="/grammar"
                  >
                    {t('clearFilters')}
                  </Link>
                }
                description={t('emptyDescription')}
                headingLevel={2}
                icon={NotebookPen}
                title={t('emptyTitle')}
              />
            </div>
          )}
        </div>
      </div>
    </PageContainer>
  )
}
