'use client'

import { Quote } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { Link } from '@/features/i18n/navigation'
import { RecordingCredit } from '@/features/recordings/recording-credit'
import { ShadowSentenceLink } from '@/features/shadowing/shadowing-link'
import { LinkedSentence } from '@/features/words/linked-sentence'
import type { GrammarTopicExampleViewModel } from './view-model'

/**
 * A grammar topic's own example sentences (#31), in Wörter's order, each with
 * its translation and a plain audio element for its recording link (Vashabid
 * stores no audio) with the recording's credit (#54) and the way to shadow it
 * (#87). Every linked word opens its word page (#24), a sentence being one tab stop. When the learning options hide sentences, it says how
 * many, with a link to the settings. Nothing when the topic has none.
 */
export function GrammarTopicExamples({
  examples,
  hidden = 0,
}: {
  examples: readonly GrammarTopicExampleViewModel[]
  hidden?: number
}) {
  const t = useTranslations('GrammarExamples')
  const words = useTranslations('WordExamples')
  const hintID = useId()

  if (examples.length === 0 && hidden === 0) return null

  return (
    <section aria-labelledby="grammar-topic-examples">
      <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
        <span className="h-px w-8 bg-accent-500" />
        {t('eyebrow')}
      </p>
      <h2
        className="mt-4 font-display text-3xl font-semibold tracking-tight text-foreground"
        id="grammar-topic-examples"
      >
        {t('title')}
      </h2>
      <p className="mt-3 text-sm text-muted">{t('description')}</p>
      {hidden > 0 ? (
        <p className="mt-4 text-sm text-muted" data-testid="grammar-hidden-examples">
          {words('hiddenExamples', { count: hidden })}{' '}
          <Link className="font-semibold text-foreground underline underline-offset-4" href="/settings">
            {words('changeLearningOptions')}
          </Link>
        </p>
      ) : null}
      {examples.length > 0 ? (
        <p className="sr-only" id={hintID}>
          {words('linksHint')}
        </p>
      ) : null}
      {examples.length > 0 ? (
        <ol className="mt-6 space-y-4">
          {examples.map((example, index) => (
            <li
              className="relative rounded-2xl border border-border bg-surface p-5 pl-14 sm:p-6 sm:pl-16"
              key={`${example.germanSentence}-${index}`}
            >
              <span
                aria-hidden="true"
                className="absolute left-5 top-5 grid size-7 place-items-center rounded-full bg-brand-800 font-mono text-xs font-bold text-white dark:bg-brand-300 dark:text-brand-950 sm:left-6 sm:top-6"
              >
                {index + 1}
              </span>
              <Quote aria-hidden="true" className="mb-2 text-accent-500" size={16} />
              <LinkedSentence
                className="font-display text-xl font-medium leading-8 text-foreground"
                describedBy={hintID}
                segments={example.segments}
              />
              {example.englishTranslation ? (
                <p className="mt-2 text-sm leading-6 text-muted" lang="en">
                  {example.englishTranslation}
                </p>
              ) : null}
              {example.recordingUrl ? (
                <div className="mt-3 grid gap-1.5">
                  <audio
                    aria-label={t('recordingLabel', { sentence: example.germanSentence })}
                    className="h-10 w-full max-w-sm"
                    controls
                    preload="none"
                    src={example.recordingUrl}
                  />
                  <RecordingCredit credit={example.recordingCredit} />
                  <ShadowSentenceLink germanSentence={example.germanSentence} sentence={`example-${example.id}`} />
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}
