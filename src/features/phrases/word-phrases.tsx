'use client'

import { ArrowRight, Quote } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { Translation } from '@/features/i18n/translation'
import { german } from './german'
import { PhraseCard } from './phrase-card'
import type { WordPhrasesViewModel } from './types'

type MainPhrase = NonNullable<WordPhrasesViewModel['mainPhrase']>

/**
 * A word's main phrase (#26) as the word page's H1: the phrase it is mostly
 * learnt in, linked to the phrase page when one exists, with its English;
 * the word itself (`headword`, with its article) follows as secondary
 * information. The page's title stays the word.
 */
export function WordMainPhrase({ headword, mainPhrase }: { headword: string; mainPhrase: MainPhrase }) {
  const t = useTranslations('Phrases')

  return (
    <div data-testid="word-main-phrase">
      <h1
        className="mt-8 font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-foreground sm:text-5xl lg:text-6xl"
        lang="de"
      >
        {mainPhrase.slug ? (
          <Link
            className="underline-offset-8 hover:underline focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            href={`/phrases/${mainPhrase.slug}`}
          >
            {mainPhrase.phrase}
          </Link>
        ) : (
          mainPhrase.phrase
        )}
      </h1>
      <Translation bangla={mainPhrase.banglaMeaning} className="mt-3 text-xl text-muted" english={mainPhrase.english} />
      <p
        className="mt-5 flex flex-wrap items-center gap-2 text-sm font-semibold text-accent-800 dark:text-accent-200"
        data-testid="word-main-phrase-headword"
      >
        <Quote aria-hidden="true" size={14} />
        <span>{t.rich('mainPhraseOf', { de: german, word: headword })}</span>
      </p>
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
