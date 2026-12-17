'use client'

import { ArrowLeft, ArrowRight, BookOpenText } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

import { PageContainer } from '@/components/layout'
import { Badge, Card, buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { RecordingCredit } from '@/features/recordings/recording-credit'
import { ShadowSentenceLink } from '@/features/shadowing/shadowing-link'
import { ComprehensibleInputNote, ComprehensionBadge } from '@/features/words/comprehension'
import { LinkedSentence } from '@/features/words/linked-sentence'
import { ReadToggle } from './read-toggle'
import type { ReadingPageViewModel } from './types'

/**
 * A batch's reading page (#34): its reading sentences in Wörter's order,
 * each in German (marked `lang="de"`) with its translation, its kind and an
 * audio element for its recording link (Vashabid stores no audio) with the
 * recording's credit (#54), and a link to shadow it (#87). Every
 * linked word opens its word page, a sentence being one tab stop.
 * With comprehensible input on (#38) the list comes sorted, each sentence
 * says whether it is comprehensible and its new and unknown words are
 * marked. A learner marks sentences read; a visitor is asked to sign in.
 */
export function ReadingPageContent({ page }: { page: ReadingPageViewModel }) {
  const t = useTranslations('Reading')
  const words = useTranslations('WordExamples')
  const hintID = useId()

  return (
    <PageContainer className="flex-1 py-10 sm:py-14 lg:py-18">
      <Link
        className={buttonStyles({ className: 'mb-7', variant: 'ghost' })}
        href={page.batchListed ? `/batches/${page.batch}` : '/batches'}
      >
        <ArrowLeft aria-hidden="true" size={17} />
        {page.batchListed ? t('backToBatch', { batch: page.batch }) : t('allBatches')}
      </Link>

      <article data-testid={`reading-${page.batch}`}>
        <Card className="border-t-4 border-t-brand-700 p-7 shadow-md sm:p-10 dark:border-t-brand-300">
          <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-800 dark:text-brand-200">
            <span className="h-px w-8 bg-accent-500" />
            {t('eyebrow')}
          </p>
          <h1 className="mt-6 font-display text-4xl font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">
            {t('title', { batch: page.batch })}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">{t('description', { batch: page.batch })}</p>
          {page.sentences.length > 0 ? (
            <p className="mt-4 text-sm font-semibold tabular-nums text-foreground">
              {t('sentenceCount', { count: page.sentences.length })}
            </p>
          ) : null}
          {page.readCount !== null && page.sentences.length > 0 ? (
            <p className="mt-1 text-sm tabular-nums text-muted" data-testid="reading-read-count">
              {t('readCount', { read: page.readCount, total: page.sentences.length })}
            </p>
          ) : null}
          {page.comprehensibleInput && page.sentences.length > 0 ? <ComprehensibleInputNote /> : null}
          {!page.learner && page.sentences.length > 0 ? (
            <p className="mt-4 text-sm text-muted" data-testid="reading-sign-in">
              {t('signInToMarkRead')}{' '}
              <Link className="font-semibold text-foreground underline underline-offset-4" href="/login">
                {t('signIn')}
              </Link>
            </p>
          ) : null}
        </Card>

        <section aria-label={t('title', { batch: page.batch })} className="mt-10">
          {page.hidden > 0 ? (
            <p className="mb-4 text-sm text-muted" data-testid="reading-hidden-sentences">
              {t('hiddenSentences', { count: page.hidden })}{' '}
              <Link className="font-semibold text-foreground underline underline-offset-4" href="/settings">
                {t('changeLearningOptions')}
              </Link>
            </p>
          ) : null}
          {page.sentences.length === 0 ? (
            <p className="text-muted">{t('empty')}</p>
          ) : (
            <>
              <p className="sr-only" id={hintID}>
                {words('linksHint')}
              </p>
              <ol className="space-y-4" data-testid="reading-sentences">
                {page.sentences.map((sentence, index) => (
                  <li
                    className="relative rounded-2xl border border-border bg-surface p-5 pl-14 sm:p-6 sm:pl-16"
                    data-reading-sentence={sentence.id}
                    key={sentence.id}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute left-5 top-5 grid size-7 place-items-center rounded-full bg-brand-800 font-mono text-xs font-bold text-white dark:bg-brand-300 dark:text-brand-950 sm:left-6 sm:top-6"
                    >
                      {index + 1}
                    </span>
                    {sentence.comprehension ? (
                      <div className="mb-2">
                        <ComprehensionBadge comprehension={sentence.comprehension} />
                      </div>
                    ) : null}
                    <LinkedSentence
                      className="font-display text-xl font-medium leading-8 text-foreground"
                      describedBy={hintID}
                      id={`reading-sentence-${sentence.id}`}
                      segments={sentence.segments}
                    />
                    {sentence.englishTranslation ? (
                      <p className="mt-2 text-sm leading-6 text-muted" lang="en">
                        {sentence.englishTranslation}
                      </p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Badge>{t(`kinds.${sentence.kind}`)}</Badge>
                      {sentence.recordingUrl ? (
                        <audio
                          aria-label={t('recordingLabel', { sentence: sentence.germanSentence })}
                          className="h-10 w-full max-w-sm"
                          controls
                          preload="none"
                          src={sentence.recordingUrl}
                        />
                      ) : null}
                      <RecordingCredit credit={sentence.recordingCredit} />
                      {sentence.recordingUrl ? (
                        <ShadowSentenceLink germanSentence={sentence.germanSentence} sentence={`reading-${sentence.id}`} />
                      ) : null}
                    </div>
                    {sentence.read !== undefined ? (
                      <div className="mt-4">
                        <ReadToggle
                          describedBy={`reading-sentence-${sentence.id}`}
                          read={sentence.read}
                          sentenceId={sentence.id}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>

        <nav className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
          <Link className={buttonStyles({ variant: 'secondary' })} href="/graded-input">
            <BookOpenText aria-hidden="true" size={18} />
            {t('gradedInputLink')}
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </nav>
      </article>
    </PageContainer>
  )
}
