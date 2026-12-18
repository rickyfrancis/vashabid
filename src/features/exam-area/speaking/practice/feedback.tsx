'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId } from 'react'

import { Card } from '@/components/ui'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { IS_CALIBRATED } from '../../writing/grade'
import { Explained } from '../../writing/letter-grade'
import { PartHeading } from '../../writing/part-heading'
import { germanSpeakingCriteria, type GradedStage, type SpeakingCriterion, type SpeakingGrade } from './grade'
import { SpokenRecorder } from './recorder'
import type { FeedbackView, SaidAgainView } from './types'

const isStage = (criterion: SpeakingCriterion): criterion is GradedStage => /^\d[AB]?$/.test(criterion)

/** What every answer gets, AI or not: what was said, the checklist, the speed and possible answers. */
export function PlainFeedback({ feedback }: { feedback: FeedbackView }) {
  const t = useTranslations('ExamSpeakingPractice.feedback')
  const checklistId = useId()
  const { longestPause, longPauses, wordsPerMinute } = feedback.measures
  return (
    <section className="space-y-4">
      <Card className="space-y-2 p-5">
        <h2 className="font-display text-2xl font-semibold text-foreground">{t('measures')}</h2>
        <p className="text-lg font-semibold text-foreground">{wordsPerMinute === null ? t('tooFewWords') : t('wordsPerMinute', { count: wordsPerMinute })}</p>
        <p>{t('longPauses', { count: longPauses })}</p>
        {longestPause === null ? null : <p className="text-muted">{t('longestPause', { seconds: longestPause })}</p>}
        <p className="text-sm leading-6 text-muted">{t('measuresNote')}</p>
      </Card>
      {feedback.checklist.length > 0 ? (
        <Card className="space-y-2 p-5">
          <h2 className="font-display text-2xl font-semibold text-foreground" id={checklistId}>{t('checklist')}</h2>
          <ul aria-labelledby={checklistId} className="list-disc pl-5 leading-7" lang="de">
            {feedback.checklist.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </Card>
      ) : null}
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('yourAnswers')}</h2>
      <ol className="space-y-3">
        {feedback.steps.map(({ model, question, stage, text }, index) => (
          <li className="space-y-2 rounded-2xl border border-border bg-surface p-4" key={index}>
            <p className="font-semibold text-foreground" lang="de">{question}<span className="sr-only"> ({stage})</span></p>
            <p className="text-sm text-muted">{t('yours')}</p>
            <p className="break-words leading-7" lang="de">{text}</p>
            {model.length > 0 ? (
              <>
                <p className="text-sm text-muted">{t('model')}</p>
                {model.map((line, at) => <p className="break-words leading-7 text-foreground" key={at} lang="de">{line}</p>)}
              </>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The points of each criterion by the official scale, as an estimate for practice. */
export function SpokenGrade({ arrives, grade }: { arrives: boolean; grade: SpeakingGrade }) {
  const t = useTranslations('ExamSpeakingPractice.grade')
  const points = grade.criteria.reduce((sum, { points }) => sum + points, 0)
  const max = grade.criteria.reduce((sum, { max }) => sum + max, 0)
  return (
    <section className="space-y-4">
      <Card className="space-y-2 p-5">
        <PartHeading arrives={arrives}>{t('title')}</PartHeading>
        <p className="text-3xl font-semibold tabular-nums text-foreground">{t('points', { max, points })}</p>
        {IS_CALIBRATED ? null : <p className="text-sm leading-6 text-muted">{t('estimate')}</p>}
        <p className="text-sm leading-6 text-muted">{t('pronunciation')}</p>
        {grade.zero ? <p className="font-semibold leading-7 text-warning dark:text-accent-300">{t(grade.zero)}</p> : null}
      </Card>
      {grade.zero ? null : grade.criteria.map((criterion) => <CriterionCard criterion={criterion} key={criterion.criterion} />)}
      {grade.zero ? null : <Mistakes mistakes={grade.mistakes} />}
    </section>
  )
}

function CriterionCard({ criterion: { criterion, level, max, points, quotes, reason } }: { criterion: SpeakingGrade['criteria'][number] }) {
  const t = useTranslations('ExamSpeakingPractice.grade')
  const levels = useTranslations('ExamWriting.grade.levels')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="space-y-2 p-4" role="region">
      <h3 id={titleId}>
        <span className="block text-sm font-semibold text-muted" lang="de">{isStage(criterion) ? t('task', { stage: criterion }) : germanSpeakingCriteria[criterion]}</span>
        <span className="block text-lg font-semibold text-foreground">{t(`criteria.${criterion}`)}</span>
      </h3>
      <p className="flex flex-wrap items-center gap-x-3 font-semibold text-foreground">
        <span>{levels(level)}</span>
        <span className="font-normal text-muted">{t('points', { max, points })}</span>
      </p>
      {reason ? <Explained {...reason} /> : null}
      {quotes.length > 0 ? (
        <div className="text-sm leading-6">
          <p className="text-muted">{t('evidence')}</p>
          <ul className="border-l-2 border-border-strong pl-3" lang="de">
            {quotes.map((quote, index) => <li className="break-words" key={index}>„{quote}“</li>)}
          </ul>
        </div>
      ) : null}
    </Card>
  )
}

/** Grammar mistakes, as "at least": the speech recognition may have put some right. */
function Mistakes({ mistakes }: { mistakes: SpeakingGrade['mistakes'] }) {
  const t = useTranslations('ExamSpeakingPractice.grade')
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('mistakes')}</h2>
      <p className="leading-7">{mistakes.length === 0 ? t('noMistakes') : t('atLeast', { count: mistakes.length })}</p>
      <ol className="space-y-3">
        {mistakes.map(({ better, quote, why }, index) => (
          <li className="space-y-1 rounded-2xl border border-border bg-surface p-4" key={index}>
            <p className="text-sm text-muted">{t('yours')}</p>
            <p className="break-words text-lg leading-7" lang="de">{quote}</p>
            <p className="text-sm text-muted">{t('better')}</p>
            <p className="break-words text-lg font-semibold leading-7 text-foreground" lang="de">{better}</p>
            <Explained {...why} />
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Better ways to say three of the learner's sentences, each to be said again: not graded again. */
export function SayItBetter({ again, answer, createRecorder, onSent }: { again: SaidAgainView[]; answer: number; createRecorder: () => AttemptRecorder; onSent: () => Promise<void> }) {
  const t = useTranslations('ExamSpeakingPractice.better')
  const grade = useTranslations('ExamSpeakingPractice.grade')
  if (again.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('title')}</h2>
      <p className="leading-7">{t('intro')}</p>
      <ol className="space-y-3">
        {again.map((sentence, index) => (
          <li className="space-y-2 rounded-2xl border border-border bg-surface p-4" key={index}>
            <p className="text-sm text-muted">{grade('yours')}</p>
            <p className="break-words leading-7" lang="de">{sentence.quote}</p>
            <p className="text-sm text-muted">{grade('better')}</p>
            <p className="break-words text-lg font-semibold leading-7 text-foreground" lang="de">{sentence.better}</p>
            <Explained {...sentence.why} />
            <SpokenRecorder answer={answer} createRecorder={createRecorder} index={index} kind="again" onSent={onSent} startLabel={t('sayAgain')} />
            <SaidAgain sentence={sentence} />
          </li>
        ))}
      </ol>
    </section>
  )
}

function SaidAgain({ sentence: { difference, said, transcription } }: { sentence: SaidAgainView }) {
  const t = useTranslations('ExamSpeakingPractice')
  const locale = useLocale()
  if (transcription === 'waiting' || transcription === 'running') return <p className="text-muted">{t('transcript.waiting')}</p>
  if (transcription === 'failed') return <p className="text-error dark:text-accent-300">{t('transcript.failed')}</p>
  if (said === null) return null
  const isSame = difference.every(({ kind }) => kind === 'same')
  return (
    <div className="space-y-1">
      <p className="text-sm text-muted">{t('better.heard')}</p>
      <p className="break-words leading-7" lang="de">{said}</p>
      {isSame ? (
        <p className="font-semibold text-foreground">{t('better.same')}</p>
      ) : (
        <p className="break-words leading-8" lang="de">
          {difference.map(({ kind, word }, index) => (
            <span key={index}>
              {kind === 'same' ? word : kind === 'missing' ? (
                <mark className="rounded bg-warning/20 px-1 text-foreground">{word}<span className="sr-only" lang={locale}> ({t('better.missing')})</span></mark>
              ) : (
                <s className="text-muted">{word}<span className="sr-only" lang={locale}> ({t('better.said')})</span></s>
              )}{' '}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
