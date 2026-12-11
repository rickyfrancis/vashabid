import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Filter,
  LibraryBig,
} from 'lucide-react'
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
import { cn } from '@/lib/cn'
import { toWordBrowseQuery } from './service'
import type {
  WordBrowseFilters,
  WordBrowsePageViewModel,
} from './types'
import { WordCard } from './word-card'
import { FalseFriendsLink } from '@/features/false-friends/false-friends-page-content'

function browseHref(filters: WordBrowseFilters, page: number) {
  const query = toWordBrowseQuery({ ...filters, page })
  const search = new URLSearchParams(query).toString()
  return `/words${search ? `?${search}` : ''}`
}

function Pagination({ browse }: { browse: WordBrowsePageViewModel }) {
  const t = useTranslations('Words')
  const { filters, pagination } = browse

  if (pagination.totalPages <= 1) return null

  const previous = pagination.page - 1
  const next = pagination.page + 1

  return (
    <nav
      aria-label={t('paginationLabel')}
      className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-border pt-6 sm:flex-row"
    >
      {pagination.hasPrevPage ? (
        <Link
          className={buttonStyles({ variant: 'secondary' })}
          href={browseHref(filters, previous)}
          rel="prev"
        >
          <ArrowLeft aria-hidden="true" size={18} />
          {t('previousPage')}
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className={cn(
            buttonStyles({ variant: 'secondary' }),
            'cursor-not-allowed opacity-45',
          )}
        >
          <ArrowLeft aria-hidden="true" size={18} />
          {t('previousPage')}
        </span>
      )}

      <p className="text-sm font-semibold text-muted">
        {t('pagePosition', {
          page: pagination.page,
          totalPages: pagination.totalPages,
        })}
      </p>

      {pagination.hasNextPage ? (
        <Link
          className={buttonStyles({ variant: 'secondary' })}
          href={browseHref(filters, next)}
          rel="next"
        >
          {t('nextPage')}
          <ArrowRight aria-hidden="true" size={18} />
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className={cn(
            buttonStyles({ variant: 'secondary' }),
            'cursor-not-allowed opacity-45',
          )}
        >
          {t('nextPage')}
          <ArrowRight aria-hidden="true" size={18} />
        </span>
      )}
    </nav>
  )
}

export function WordBrowsePageContent({
  browse,
}: {
  browse: WordBrowsePageViewModel
}) {
  const t = useTranslations('Words')
  const wordType = useTranslations('WordTypes')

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
              <LibraryBig aria-hidden="true" size={14} />
              {t('resultCount', { count: browse.pagination.totalDocs })}
            </Badge>
            <span className="text-sm text-muted">
              {t('supportHint')}
            </span>
          </div>
          {/* The false friends page (#33). */}
          <div className="mt-5">
            <FalseFriendsLink />
          </div>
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
                    htmlFor="word-filter-level"
                  >
                    {t('levelLabel')}
                  </label>
                  <Select
                    defaultValue={browse.filters.level ?? ''}
                    id="word-filter-level"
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
                    htmlFor="word-filter-type"
                  >
                    {t('typeLabel')}
                  </label>
                  <Select
                    defaultValue={browse.filters.type ?? ''}
                    id="word-filter-type"
                    name="type"
                    size="lg"
                  >
                    <option value="">{t('allTypes')}</option>
                    {browse.options.wordTypes.map((type) => (
                      <option key={type} value={type}>
                        {wordType(type)}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label
                    className="mb-2 block text-sm font-semibold text-foreground"
                    htmlFor="word-filter-topic"
                  >
                    {t('topicLabel')}
                  </label>
                  <Select
                    defaultValue={browse.filters.topic ?? ''}
                    id="word-filter-topic"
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
                  href="/words"
                >
                  {t('clearFilters')}
                </Link>
              </div>
            </form>
          </Card>
        </aside>

        <div className="min-w-0 lg:col-start-2 lg:row-start-2">
          {browse.words.length > 0 ? (
            <div
              className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3"
              data-testid="word-browse-grid"
            >
              {browse.words.map((word) => (
                <WordCard
                  key={word.slug}
                  testIdPrefix="browse-word"
                  word={word}
                />
              ))}
            </div>
          ) : (
            <div className="mt-8">
              <EmptyState
                action={
                  <Link
                    className={buttonStyles({ variant: 'secondary' })}
                    href="/words"
                  >
                    {t('clearFilters')}
                  </Link>
                }
                description={t('emptyDescription')}
                headingLevel={2}
                icon={BookOpenText}
                title={t('emptyTitle')}
              />
            </div>
          )}

          <Pagination browse={browse} />
        </div>
      </div>
    </PageContainer>
  )
}
