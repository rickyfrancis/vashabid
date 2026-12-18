'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Badge, Button, Card } from '@/components/ui'
import { CorrectionPracticeControls, type PracticeContext } from './correction-practice'
import { germanCriteria, IS_CALIBRATED, type Grade } from './grade'
import { MIN_WORDS } from './letter'
import { PartHeading } from './part-heading'

/** How many corrections are shown at first: more at once only discourage. */
const FIRST = 5

/** An explanation in English and in simple German, whatever the language of the page. */
export function Explained({ english, german }: { english: string; german: string }) {
  return (
    <>
      <p className="leading-7" lang="en">{english}</p>
      <p className="leading-7 text-muted" lang="de">{german}</p>
    </>
  )
}

/** For a letter that nobody was asked to grade, as it has too few words (`MIN_WORDS`). */
export function TooShort({ arrives }: { arrives: boolean }) {
  const t = useTranslations('ExamWriting.tooShort')
  return (
    <Card className="p-5">
      <PartHeading arrives={arrives}>{t('title')}</PartHeading>
      <p className="mt-2 leading-7">{t('text', { words: MIN_WORDS })}</p>
    </Card>
  )
}

/** Points and level, and how they come about. */
export function LetterGrade({ arrives = false, grade }: { arrives?: boolean; grade: Grade }) {
  const t = useTranslations('ExamWriting')
  const areas = useTranslations('ExamArea.results')
  return (
    <section className="space-y-4">
      <Card className="p-5">
        <PartHeading arrives={arrives}>{t('grade.title')}</PartHeading>
        <p className="mt-2 flex flex-wrap items-center gap-3">
          <span className="text-3xl font-semibold tabular-nums text-foreground">{t('grade.points', { max: grade.max, points: grade.points })}</span>
          <Badge tone={grade.level === 'B1' ? 'brand' : 'neutral'}>{areas(`levels.${grade.level}`)}</Badge>
        </p>
        {IS_CALIBRATED ? null : <p className="mt-2 text-sm leading-6 text-muted">{t('grade.estimate')}</p>}
        {grade.zero ? <p className="mt-3 font-semibold leading-7 text-warning dark:text-accent-300">{t('grade.other-topic')}</p> : null}
      </Card>
      {grade.zero ? null : grade.criteria.map((criterion) => <CriterionCard criterion={criterion} key={criterion.criterion} />)}
    </section>
  )
}

function CriterionCard({ criterion: { criterion, level, points, quotes, reason } }: { criterion: Grade['criteria'][number] }) {
  const t = useTranslations('ExamWriting.grade')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId} className="space-y-2 p-4" role="region">
      <h3 id={titleId}>
        <span className="block text-sm font-semibold text-muted" lang="de">{germanCriteria[criterion]}</span>
        <span className="block text-lg font-semibold text-foreground">{t(`criteria.${criterion}`)}</span>
      </h3>
      <p className="flex flex-wrap items-center gap-x-3 font-semibold text-foreground">
        <span>{t(`levels.${level}`)}</span>
        <span className="font-normal text-muted">{t('points', { max: 5, points })}</span>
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

/** The corrections of a grade; with `practice`, each can become a mistake card (#147). */
export function Corrections({ corrections, practice }: { corrections: Grade['corrections']; practice?: PracticeContext }) {
  const t = useTranslations('ExamWriting.corrections')
  const [all, setAll] = useState(false)
  const shown = all ? corrections : corrections.slice(0, FIRST)
  const quoteId = useId()
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('title')}</h2>
      {corrections.length === 0 ? <p className="text-muted">{t('none')}</p> : null}
      <ol className="space-y-3">
        {shown.map(({ better, quote, why }, index) => (
          <li className="space-y-1 rounded-2xl border border-border bg-surface p-4" key={index}>
            <p className="text-sm text-muted">{t('yours')}</p>
            <p className="break-words text-lg leading-7" id={`${quoteId}-${index}`} lang="de">{quote}</p>
            <p className="text-sm text-muted">{t('better')}</p>
            <p className="break-words text-lg font-semibold leading-7 text-foreground" lang="de">{better}</p>
            <Explained {...why} />
            {practice ? <CorrectionPracticeControls context={practice} describedBy={`${quoteId}-${index}`} index={index} /> : null}
          </li>
        ))}
      </ol>
      {shown.length < corrections.length ? (
        <Button onClick={() => setAll(true)} variant="secondary">{t('all', { count: corrections.length })}</Button>
      ) : null}
    </section>
  )
}
