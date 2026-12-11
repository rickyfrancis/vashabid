'use client'

import { Shuffle } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Link } from '@/features/i18n/navigation'
import { german } from '@/features/phrases/german'
import { MistakeCard } from './mistake-card'
import type { ConfusableWordLink, WordConfusablesViewModel } from './types'

function WordLinks({ words }: { words: ConfusableWordLink[] }) {
  return words.map((word, index) => (
    <span key={word.slug}>
      {index > 0 ? ' / ' : null}
      <Link
        className="text-brand-800 underline underline-offset-4 hover:text-brand-950 dark:text-brand-200"
        href={`/words/${word.slug}`}
        lang="de"
      >
        {word.headword}
      </Link>
    </span>
  ))
}

/**
 * A word page's confusable words (#33): the mistakes in which the word gets
 * mixed up with another (*schön* / *schon*), grouped by the other word,
 * linked to its page, each with its English explanation.
 */
export function WordConfusables({ confusables }: { confusables: WordConfusablesViewModel }) {
  const t = useTranslations('Mistakes')
  if (confusables.groups.length === 0) return null
  const word = confusables.headword

  return (
    <section aria-labelledby="word-confusables-title" data-testid="word-confusables">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
        {t('confusablesEyebrow')}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-error/10 text-error">
          <Shuffle aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id="word-confusables-title">
          {t('confusablesTitle')}
        </h2>
      </div>
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted">
        {t.rich('confusablesDescription', { de: german, word })}
      </p>
      <div className="mt-6 grid gap-6">
        {confusables.groups.map((group) => (
          <div key={group.words.map((other) => other.slug).join(' ') || 'other'}>
            <h3 className="font-display text-xl font-semibold text-foreground">
              {group.words.length > 0
                ? t.rich('confusedWith', { de: german, link: () => <WordLinks words={group.words} />, word })
                : t.rich('otherMistakes', { de: german, word })}
            </h3>
            <ul className="mt-3 grid gap-3">
              {group.mistakes.map((mistake) => (
                <li key={mistake.id}>
                  <MistakeCard mistake={mistake} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
