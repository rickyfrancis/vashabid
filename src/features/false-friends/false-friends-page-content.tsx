'use client'

import { ArrowRight, Drama } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout'
import { Badge, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { FalseFriendViewModel, FalseFriendsPageViewModel } from './types'

function FalseFriendCard({ falseFriend }: { falseFriend: FalseFriendViewModel }) {
  const t = useTranslations('FalseFriends')

  return (
    <article className="h-full rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <h2 className="font-display text-2xl font-semibold text-foreground">
        {falseFriend.wordSlug ? (
          <Link
            className="underline-offset-4 hover:underline focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            href={`/words/${falseFriend.wordSlug}`}
            lang="de"
          >
            {falseFriend.german}
          </Link>
        ) : (
          <span lang="de">{falseFriend.german}</span>
        )}
      </h2>
      <dl className="mt-4 grid gap-3 text-base">
        {falseFriend.means ? (
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-muted">{t('meansLabel')}</dt>
            <dd className="mt-1 text-foreground" lang="en">
              {falseFriend.means}
            </dd>
          </div>
        ) : null}
        {falseFriend.notMeans ? (
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-muted">{t('notMeansLabel')}</dt>
            <dd className="mt-1 text-foreground line-through decoration-error decoration-2" lang="en">
              {falseFriend.notMeans}
            </dd>
          </div>
        ) : null}
        {falseFriend.englishWordGerman && falseFriend.notMeans ? (
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-muted">
              {t('englishWordGermanLabel', { english: falseFriend.notMeans })}
            </dt>
            <dd className="mt-1 font-semibold text-foreground" lang="de">
              {falseFriend.englishWordGerman}
            </dd>
          </div>
        ) : null}
        {falseFriend.example ? (
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-muted">{t('exampleLabel')}</dt>
            <dd className="mt-1 italic text-foreground" lang="de">
              {falseFriend.example}
            </dd>
          </div>
        ) : null}
      </dl>
    </article>
  )
}

/** The false friends page (#33): German words that look like English ones but mean something else. */
export function FalseFriendsPageContent({ page }: { page: FalseFriendsPageViewModel }) {
  const t = useTranslations('FalseFriends')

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
        <div className="mt-7">
          <Badge className="gap-2" tone="accent">
            <Drama aria-hidden="true" size={14} />
            {t('count', { count: page.falseFriends.length })}
          </Badge>
        </div>
      </header>

      {page.falseFriends.length === 0 ? (
        <p className="mt-10 text-muted">{t('empty')}</p>
      ) : (
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="false-friends">
          {page.falseFriends.map((falseFriend) => (
            <li key={falseFriend.id}>
              <FalseFriendCard falseFriend={falseFriend} />
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  )
}

/** The word list's link to the false friends page. */
export function FalseFriendsLink() {
  const t = useTranslations('FalseFriends')

  return (
    <Link className={buttonStyles({ variant: 'secondary' })} href="/false-friends">
      <Drama aria-hidden="true" size={17} />
      {t('linkFromWords')}
      <ArrowRight aria-hidden="true" size={17} />
    </Link>
  )
}
