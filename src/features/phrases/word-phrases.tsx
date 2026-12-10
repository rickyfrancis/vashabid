'use client'

import { ArrowRight, Quote } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { german } from './german'
import { PhraseCard } from './phrase-card'
import type { WordPhrasesViewModel } from './types'

type MainPhrase = NonNullable<WordPhrasesViewModel['mainPhrase']>

/**
 * A word's main phrase (#26) as the word page's headline: the phrase it is
 * mostly learnt in, with its English, linked to the phrase page when one
 * exists.
 */
export function WordMainPhrase({ mainPhrase }: { mainPhrase: MainPhrase }) {
  const t = useTranslations('Phrases')
  const phraseClass = 'font-display text-2xl font-semibold text-foreground sm:text-3xl'

  return (
    <div
      className="mt-6 rounded-2xl border border-accent-300/80 bg-accent-50/60 px-5 py-4 dark:border-accent-800 dark:bg-accent-950/30"
      data-testid="word-main-phrase"
    >
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-accent-800 dark:text-accent-200">
        <Quote aria-hidden="true" size={14} />
        {t('mainPhraseLabel')}
      </p>
      <p className="mt-2">
        {mainPhrase.slug ? (
          <Link
            className={`${phraseClass} underline-offset-4 hover:underline focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
            href={`/phrases/${mainPhrase.slug}`}
            lang="de"
          >
            {mainPhrase.phrase}
          </Link>
        ) : (
          <span className={phraseClass} lang="de">
            {mainPhrase.phrase}
          </span>
        )}
      </p>
      {mainPhrase.english ? (
        <p className="mt-1 text-base text-muted" lang="en">
          {mainPhrase.english}
        </p>
      ) : null}
    </div>
  )
}

/**
 * The word page's phrases (#26): the most frequent phrases with the word,
 * and a link to all of them on the phrase list.
 */
export function WordPhrases({ headword, phrases }: { headword: string; phrases: WordPhrasesViewModel }) {
  const t = useTranslations('Phrases')
  if (phrases.phrases.length === 0) return null

  return (
    <section aria-labelledby="word-phrases-title">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
          <Quote aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id="word-phrases-title">
          {t.rich('wordPhrasesTitle', { de: german, word: headword })}
        </h2>
      </div>
      <ol className="mt-6 grid gap-3" data-testid="word-phrases">
        {phrases.phrases.map((phrase) => (
          <li key={phrase.slug}>
            <PhraseCard phrase={phrase} />
          </li>
        ))}
      </ol>
      {phrases.total > phrases.phrases.length ? (
        <Link
          className={buttonStyles({ className: 'mt-5', variant: 'secondary' })}
          href={`/phrases?word=${encodeURIComponent(phrases.wordSlug)}`}
        >
          {t.rich('allWordPhrases', { count: phrases.total, de: german, word: headword })}
          <ArrowRight aria-hidden="true" size={18} />
        </Link>
      ) : null}
    </section>
  )
}
