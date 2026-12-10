'use client'

import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout'
import { Card, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { german } from './german'
import { PhraseCard } from './phrase-card'
import { toPhraseListQuery } from './query'
import type { PhraseListFilters, PhraseListPageViewModel } from './types'

function listHref(filters: PhraseListFilters, page: number): string {
  const search = new URLSearchParams(toPhraseListQuery({ ...filters, page })).toString()
  return `/phrases${search ? `?${search}` : ''}`
}

function PageLink({ direction, href }: { direction: 'next' | 'prev'; href: null | string }) {
  const t = useTranslations('Phrases')
  const content =
    direction === 'prev' ? (
      <>
        <ArrowLeft aria-hidden="true" size={18} />
        {t('previousPage')}
      </>
    ) : (
      <>
        {t('nextPage')}
        <ArrowRight aria-hidden="true" size={18} />
      </>
    )
  if (!href) {
    return (
      <span aria-disabled="true" className={cn(buttonStyles({ variant: 'secondary' }), 'cursor-not-allowed opacity-45')}>
        {content}
      </span>
    )
  }
  return (
    <Link className={buttonStyles({ variant: 'secondary' })} href={href} rel={direction}>
      {content}
    </Link>
  )
}

function Pagination({ page }: { page: PhraseListPageViewModel }) {
  const t = useTranslations('Phrases')
  const { filters, pagination } = page
  if (pagination.totalPages <= 1) return null

  return (
    <nav
      aria-label={t('paginationLabel')}
      className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-border pt-6 sm:flex-row"
    >
      <PageLink direction="prev" href={pagination.hasPrevPage ? listHref(filters, pagination.page - 1) : null} />
      <p className="text-sm font-semibold text-muted">
        {t('pagePosition', { page: pagination.page, totalPages: pagination.totalPages })}
      </p>
      <PageLink direction="next" href={pagination.hasNextPage ? listHref(filters, pagination.page + 1) : null} />
    </nav>
  )
}

/**
 * The phrase list (#26): Wörter's phrases, most frequent first, paginated;
 * filtered by a word, the phrases with that word.
 */
export function PhraseListPageContent({ page }: { page: PhraseListPageViewModel }) {
  const t = useTranslations('Phrases')

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      {page.word ? (
        <div className="mb-7 flex flex-wrap gap-2">
          <Link className={buttonStyles({ variant: 'ghost' })} href={`/words/${page.word.slug}`}>
            <ArrowLeft aria-hidden="true" size={17} />
            {t.rich('backToWord', { de: german, word: page.word.headword })}
          </Link>
          <Link className={buttonStyles({ variant: 'ghost' })} href="/phrases">
            {t('allPhrases')}
          </Link>
        </div>
      ) : null}

      <Card className="border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 dark:border-t-brand-300">
        <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
          <span className="h-px w-8 bg-accent-500" />
          {t('eyebrow')}
        </p>
        <h1 className="mt-6 font-display text-4xl font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">
          {page.word
            ? t.rich('titleForWord', { de: german, word: page.word.headword })
            : t('title')}
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-muted">{t('description')}</p>
        <p className="mt-4 text-sm font-semibold tabular-nums text-foreground">
          {t('count', { count: page.pagination.totalDocs })}
        </p>
      </Card>

      {page.phrases.length === 0 ? (
        <p className="mt-10 text-muted">{t('empty')}</p>
      ) : (
        <ol className="mt-10 grid gap-3" data-testid="phrase-list">
          {page.phrases.map((phrase) => (
            <li data-phrase={phrase.slug} key={phrase.slug}>
              <PhraseCard phrase={phrase} />
            </li>
          ))}
        </ol>
      )}

      <Pagination page={page} />
    </PageContainer>
  )
}
