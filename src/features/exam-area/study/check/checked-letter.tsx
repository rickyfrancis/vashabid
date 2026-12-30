'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { Fragment, useId, useState } from 'react'

import { Badge, Button, SegmentedControl } from '@/components/ds'
import { levelAreaPoints } from '@/features/exam/scoring'
import { SITE_TIME_ZONE } from '../../days'
import { useArrival } from '../../speaking/use-arrival'
import { germanCriteria, IS_CALIBRATED } from '../../writing/grade'
import { numbered, piecesOf, type NumberedCorrection } from './mark'
import type { AttemptView } from './types'
import type { StudyGrade } from './verdict'

/** An explanation in English and in simple German, whatever the language of the page. */
function Explained({ english, german }: { english: string; german: string }) {
  return (
    <>
      <p lang="en">{english}</p>
      <p className="study-check-german" lang="de">{german}</p>
    </>
  )
}

/** A checked letter: does it reach B1, the text with its mistakes marked and put right, and why; then the next try. */
export function CheckedLetter({ arrives, attempt, before, onAnew, onEdit }: {
  arrives: boolean
  attempt: AttemptView
  /** The one checked before it, to say what has changed. */
  before?: AttemptView
  onAnew: (checked: string) => void
  onEdit: (checked: string) => void
}) {
  const t = useTranslations('ExamStudy.check')
  const heading = useArrival<HTMLHeadingElement>(arrives)
  const titleId = useId()
  const grade = attempt.grade!
  const change = before?.grade ? grade.points - before.grade.points : null
  return (
    <section aria-labelledby={titleId} className="study-check-result">
      <div className="study-mode-block">
        <h3 className="ds-t-section" id={titleId} ref={heading} tabIndex={-1}>{t(grade.zero ? 'result.otherTopic' : grade.level === 'B1' ? 'result.reached' : 'result.notYet')}</h3>
        <p className="study-check-points">
          <strong>{t('result.points', { max: grade.max, points: grade.points })}</strong>
          <Badge tone={grade.level === 'B1' ? 'success' : 'warning'}>{t(`result.levels.${grade.level}`)}</Badge>
          <span className="ds-t-meta">{t('result.from', { points: levelAreaPoints.schreiben.B1 })}</span>
        </p>
        {change === null ? null : <p>{t(change > 0 ? 'result.better' : change < 0 ? 'result.worse' : 'result.same', { points: Math.abs(change) })}</p>}
        {IS_CALIBRATED ? null : <p className="ds-t-meta">{t('result.estimate')}</p>}
        <h4 className="study-mode-head">{t('good')}</h4>
        <Explained {...grade.good} />
        <h4 className="study-mode-head">{t('next')}</h4>
        <Explained {...grade.next} />
      </div>
      <Corrected grade={grade} text={attempt.text} />
      <Criteria grade={grade} />
      <div className="study-mode-block">
        <h4 className="study-mode-head">{t('write.title')}</h4>
        <p>{t('write.text')}</p>
        <div className="study-mode-actions">
          <Button onClick={() => onAnew(attempt.text)}>{t('write.anew')}</Button>
          <Button onClick={() => onEdit(attempt.text)} variant="secondary">{t('write.edit')}</Button>
        </div>
      </div>
    </section>
  )
}

/** Stays on one line with the number of its mistake. */
const LAST_WORD = /\S+$/

/** The learner's letter as a teacher gives it back, and each mistake with what is right and why. */
function Corrected({ grade, text }: { grade: StudyGrade; text: string }) {
  const t = useTranslations('ExamStudy.check')
  const id = useId()
  const [shows, setShows] = useState('marked')
  const corrections = numbered(text, grade.corrections)
  const isMarked = shows === 'marked'
  return (
    <>
      <div className="study-mode-block">
        <h4 className="study-mode-head">{t('text.title')}</h4>
        {corrections.length === 0 ? <p>{t('text.none')}</p> : (
          <SegmentedControl
            label={t('text.label')}
            name={`${id}-text`}
            onValueChange={setShows}
            options={[{ label: t('text.marked'), value: 'marked' }, { label: t('text.corrected'), value: 'corrected' }]}
            value={shows}
          />
        )}
        <p className="study-write-yours" lang="de">
          {piecesOf(text, corrections).map((piece, index) =>
            !piece.correction ? <Fragment key={index}>{piece.text}</Fragment> : isMarked ? (
              <mark className="study-check-mistake" key={index}>
                {piece.text.replace(LAST_WORD, '')}
                <span className="study-check-last">
                  {LAST_WORD.exec(piece.text)?.[0]}
                  <a aria-label={t('text.toMistake', { n: piece.correction.number })} className="study-check-number" href={`#${id}-${piece.correction.number}`}>{piece.correction.number}</a>
                </span>
              </mark>
            ) : <ins className="study-check-better" key={index}>{piece.correction.better}</ins>,
          )}
        </p>
      </div>
      {corrections.length > 0 ? (
        <div className="study-mode-block">
          <h4 className="study-mode-head" id={`${id}-list`}>{t('mistakes.title', { count: corrections.length })}</h4>
          <ol aria-labelledby={`${id}-list`} className="study-check-list" role="list">
            {corrections.map((correction) => <Mistake correction={correction} id={`${id}-${correction.number}`} key={correction.number} />)}
          </ol>
        </div>
      ) : null}
    </>
  )
}

function Mistake({ correction: { better, importance, number, quote, why }, id }: { correction: NumberedCorrection; id: string }) {
  const t = useTranslations('ExamStudy.check.mistakes')
  return (
    <li id={id} tabIndex={-1}>
      <p className="study-check-pair">
        <span aria-hidden="true" className="study-check-number">{number}</span>
        <span>
          <span className="ds-sr-only">{t('yours')} </span>
          <del lang="de">{quote}</del>
        </span>
        {importance === 'high' ? <Badge tone="warning">{t('important')}</Badge> : null}
      </p>
      <p>
        <span className="ds-sr-only">{t('better')} </span>
        <ins className="study-check-better" lang="de">{better}</ins>
      </p>
      <Explained {...why} />
    </li>
  )
}

/** The four criteria of the exam, folded: what the points come from. */
function Criteria({ grade }: { grade: StudyGrade }) {
  const t = useTranslations('ExamStudy.check')
  const w = useTranslations('ExamWriting.grade')
  if (grade.zero) return null
  return (
    <details className="study-mode-block study-check-more">
      <summary>{t('criteria')}</summary>
      <dl className="study-criteria">
        {grade.criteria.map(({ criterion, level, points, reason }) => (
          <div key={criterion}>
            <dt>{w(`criteria.${criterion}`)} <span className="ds-t-meta" lang="de">{germanCriteria[criterion]}</span></dt>
            <dd>
              <p><strong>{w(`levels.${level}`)}</strong> · {w('points', { max: 5, points })}</p>
              {reason ? <Explained {...reason} /> : null}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

/** What the learner had checked before, the latest first. */
export function EarlierAttempts({ attempts }: { attempts: AttemptView[] }) {
  const t = useTranslations('ExamStudy.check')
  const format = useFormatter()
  return (
    <section aria-label={t('earlier.title')} className="study-check-earlier">
      <h3 className="ds-t-section">{t('earlier.title')}</h3>
      {attempts.map(({ grade, id, sentAt, text }) => (
        <details className="study-mode-block study-check-more" key={id}>
          <summary>
            {t('earlier.one', {
              date: format.dateTime(new Date(sentAt), { dateStyle: 'medium', timeStyle: 'short', timeZone: SITE_TIME_ZONE }),
              max: grade!.max,
              points: grade!.points,
            })}
          </summary>
          <Corrected grade={grade!} text={text} />
        </details>
      ))}
    </section>
  )
}
