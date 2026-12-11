'use client'

import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { SentencePart } from './marked-sentence'
import type { MistakeViewModel } from './types'

/**
 * A German sentence with its wrong parts marked: underlined with a wavy line
 * (not colour alone) and named for screen readers.
 */
export function MarkedSentence({ parts, testID }: { parts: SentencePart[]; testID: string }) {
  const t = useTranslations('Mistakes')

  return (
    <span data-testid={testID} lang="de">
      {parts.map((part, index) =>
        part.marked ? (
          <mark
            className="rounded-sm bg-error/10 px-0.5 font-semibold text-error underline decoration-wavy dark:text-red-300 decoration-2 underline-offset-4"
            key={index}
          >
            <span className="sr-only">{t('wrongPart')} </span>
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </span>
  )
}

/** A grammar mistake: the wrong sentence, what is right instead, the corrected sentence and the English message. */
export function MistakeCard({ mistake }: { mistake: MistakeViewModel }) {
  const t = useTranslations('Mistakes')

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <p className="text-lg leading-relaxed text-foreground">
        <span className="sr-only">{t('wrongLabel')}: </span>
        <MarkedSentence parts={mistake.wrong} testID="mistake-wrong" />
      </p>
      {mistake.correction ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-base">
          <ArrowRight aria-hidden="true" className="text-success" size={16} />
          <span className="text-sm font-semibold uppercase tracking-wide text-muted">{t('correctionLabel')}</span>
          <span className="font-semibold text-foreground" data-testid="mistake-correction" lang="de">
            {mistake.correction}
          </span>
        </p>
      ) : null}
      {mistake.correct ? (
        <p className="mt-2 text-base text-foreground" data-testid="mistake-correct">
          <span className="text-sm font-semibold uppercase tracking-wide text-muted">{t('correctSentenceLabel')}</span>{' '}
          <span lang="de">{mistake.correct}</span>
        </p>
      ) : null}
      {mistake.englishMessage ? (
        <p className="mt-3 text-base leading-relaxed text-muted" lang="en">
          {mistake.englishMessage}
        </p>
      ) : null}
    </article>
  )
}
