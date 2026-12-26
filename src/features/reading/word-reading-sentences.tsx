'use client'

import { ArrowRight, BookOpenText } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { Card, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { RecordingCredit } from '@/features/recordings/recording-credit'
import { ComprehensibleInputNote, ComprehensionBadge } from '@/features/words/comprehension'
import { LinkedSentence } from '@/features/words/linked-sentence'
import type { WordReadingSentenceViewModel } from './word-reading-sentences-service'

/**
 * Up to three reading sentences that contain a word page's word (#228), each
 * with its translation, its recording and credit as on the reading page, and
 * a link to its batch's reading page. Left out without a sentence.
 */
export function WordReadingSentences({
  noteShownAbove = false,
  sentences,
}: {
  /** The page already says that comprehensible input is on (under the examples): not said twice. */
  noteShownAbove?: boolean
  sentences: readonly WordReadingSentenceViewModel[]
}) {
  const t = useTranslations('WordReadingSentences')
  const words = useTranslations('WordExamples')
  const hintID = useId()

  if (sentences.length === 0) return null

  return (
    <section aria-labelledby="word-reading-sentences-title">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-950">
          <BookOpenText aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('eyebrow')}</p>
          <h2
            className="font-display text-3xl font-semibold tracking-tight text-foreground"
            id="word-reading-sentences-title"
          >
            {t('title')}
          </h2>
        </div>
      </div>
      {!noteShownAbove && sentences.some((sentence) => sentence.comprehension) ? <ComprehensibleInputNote /> : null}
      <p className="sr-only" id={hintID}>
        {words('linksHint')}
      </p>
      <Card className="mt-6 px-6 py-2">
        <ul>
          {sentences.map((sentence) => (
            <li className="border-b border-border py-4 last:border-b-0" key={sentence.id}>
              {sentence.comprehension ? (
                <div className="mb-2">
                  <ComprehensionBadge comprehension={sentence.comprehension} />
                </div>
              ) : null}
              <LinkedSentence
                className="break-words font-display text-lg font-semibold leading-8 text-foreground"
                describedBy={hintID}
                segments={sentence.segments}
              />
              {sentence.englishTranslation ? (
                <p className="mt-1 text-sm leading-6 text-muted" lang="en">
                  {sentence.englishTranslation}
                </p>
              ) : null}
              {sentence.recordingUrl ? (
                <div className="mt-3 grid gap-1.5">
                  <audio
                    aria-label={words('recordingLabel', { sentence: sentence.germanSentence })}
                    className="h-11 w-full max-w-sm"
                    controls
                    preload="none"
                    src={sentence.recordingUrl}
                  />
                  <RecordingCredit credit={sentence.recordingCredit} />
                </div>
              ) : null}
              <Link
                className={buttonStyles({ className: 'mt-2 -ml-4', variant: 'ghost' })}
                href={`/batches/${sentence.batch}/reading`}
              >
                {t('readingLink', { batch: sentence.batch })}
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}
