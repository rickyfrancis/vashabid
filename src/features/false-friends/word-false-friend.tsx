'use client'

import { ArrowRight, Drama } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Link } from '@/features/i18n/navigation'
import { german } from '@/features/phrases/german'
import type { FalseFriendViewModel } from './types'

const english = (chunks: ReactNode) => <span lang="en">{chunks}</span>

/** One entry as whole sentences, whichever of its parts Wörter left out. */
function Entry({ falseFriend }: { falseFriend: FalseFriendViewModel }) {
  const t = useTranslations('WordFalseFriend')
  const { englishWordGerman, means, notMeans } = falseFriend
  const words = { de: german, en: english, german: falseFriend.german }

  return (
    <p data-testid="word-false-friend-entry">
      {means && notMeans
        ? t.rich('meansNot', { ...words, means, notMeans })
        : means
          ? t.rich('means', { ...words, means })
          : notMeans
            ? t.rich('notMeans', { ...words, notMeans })
            : t.rich('lookAlike', words)}
      {notMeans && englishWordGerman ? (
        <>
          {' '}
          {t.rich('inGerman', { ...words, notMeans, word: englishWordGerman })}
        </>
      ) : null}
    </p>
  )
}

/** A word page's warning (#225): the word looks like an English word but means something else. */
export function WordFalseFriend({ falseFriends }: { falseFriends: FalseFriendViewModel[] }) {
  const t = useTranslations('WordFalseFriend')
  if (falseFriends.length === 0) return null

  return (
    <div
      aria-labelledby="word-false-friend-title"
      className="mt-4 rounded-2xl border border-warning/30 bg-warning/10 p-5 sm:p-6"
      role="note"
    >
      <h3
        className="flex items-center gap-2 font-display text-xl font-semibold text-warning"
        id="word-false-friend-title"
      >
        <Drama aria-hidden="true" className="shrink-0" size={20} />
        {t('title')}
      </h3>
      <div className="mt-3 space-y-2 text-base leading-7 text-foreground [overflow-wrap:anywhere]">
        {falseFriends.map((falseFriend) => (
          <Entry falseFriend={falseFriend} key={falseFriend.id} />
        ))}
      </div>
      <Link
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-md font-semibold text-brand-800 underline underline-offset-4 hover:text-brand-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-200"
        href="/false-friends"
      >
        {t('allLink')}
        <ArrowRight aria-hidden="true" className="shrink-0" size={16} />
      </Link>
    </div>
  )
}
