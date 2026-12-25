'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { Badge, buttonClass } from '@/components/ds'
import { PlayerFrame } from '@/components/player/player-frame'
import { ResultHeader } from '@/components/player/result-header'
import { examParts } from '@/features/exam/parts'
import { Link, useRouter } from '@/features/i18n/navigation'
import { askServer } from '../item-tasks/ask-server'
import type { MatchTargets } from '../item-tasks/item-fields'
import { letterOf, notCounted, type Changes, type GivenAnswers } from '../item-tasks/rules'
import type { AttemptReply } from '../item-tasks/types'
import { useAttempt } from '../item-tasks/use-attempt'
import { AnswerBar, AttemptSaveState } from '../player/answer-bar'
import { TaskClock } from '../player/clock'
import { CheckedQuestion, Question } from '../player/question'
import { passageOf, ReadingTexts } from '../reading/reading-text'
import { attemptUrl, forgetOldPlayedMarks, useExamPhase } from './listening-screen'
import { ExamControls, PracticeControls } from './recording-controls'
import { useOwnAudioPolicy } from './use-own-audio-policy'
import type { ListeningAttemptView, ListeningResult } from './types'
import { examPath } from '@/features/exams/paths'

type Open = Extract<ListeningAttemptView, { kind: 'open' }>
type Finished = Extract<ListeningAttemptView, { kind: 'finished' }>

const WAY_OUT = examPath('dtz-b1', 'practise')

/** The same attempt as `ListeningScreen`, in the player of the new design (#177). */
export function ListeningPlayer(page: ListeningResult) {
  useEffect(() => forgetOldPlayedMarks(Date.now()), [])
  const [ended, setEnded] = useState<{ late: GivenAnswers; result: ListeningResult } | null>(null)
  const [sawItOpen] = useState(page.attempt.kind === 'open')
  const { attempt, nextTaskId } = ended?.result ?? page
  useOwnAudioPolicy()

  return attempt.kind === 'open' ? (
    <OpenAttempt attempt={attempt} onResult={(result, unconfirmed) => setEnded({ late: notCounted(unconfirmed, result.attempt), result })} />
  ) : (
    <FinishedAttempt attempt={attempt} hasJustEnded={sawItOpen} late={ended?.late ?? {}} nextTaskId={nextTaskId} />
  )
}

/** Hören 4: the statements, `a` to `f`. */
const targetsOf = ({ part, statements }: ListeningAttemptView): MatchTargets | undefined => (part === 'hoeren-4' ? { labels: statements } : undefined)

/** The recording on one side, the questions on the other; one below the other on narrow screens. */
const Sides = ({ children, side }: { children: ReactNode; side: ReactNode }) => (
  <div className="ds-pl-split" data-pane="both">
    <div className="ds-pl-pane ds-pl-source">{side}</div>
    <div className="ds-pl-pane ds-pl-questions">{children}</div>
  </div>
)

/** Hören 4: what the people could say, with the one the example says. */
function Statements({ attempt }: { attempt: ListeningAttemptView }) {
  const t = useTranslations('ExamListening')
  const appLocale = useLocale()
  return (
    <ul aria-label={t('statements')} className="ds-pl-statements" lang="de">
      {attempt.statements.map((statement, index) => (
        <li key={index}>
          <strong>{letterOf(index)}</strong>: {statement}
          {attempt.example?.statement === letterOf(index) ? <Badge className="ds-pl-example" lang={appLocale}>{t('example')}</Badge> : null}
        </li>
      ))}
    </ul>
  )
}

function OpenAttempt({ attempt, onResult }: { attempt: Open; onResult: (result: ListeningResult, unconfirmed: Changes) => void }) {
  const t = useTranslations('ExamListening')
  const items = useTranslations('ExamItems')
  const locale = useLocale()
  const router = useRouter()
  const targets = targetsOf(attempt)
  const exam = useExamPhase(attempt)
  const [isWaiting, setIsWaiting] = useState(false)
  const { answer, answers, end, ending, isTimeUp, left, mayBeLate, sending } = useAttempt<ListeningResult>({
    ask: (changes, end, signal) =>
      askServer<AttemptReply<ListeningResult>>(
        attemptUrl(locale, attempt.id, 'answers'),
        { body: JSON.stringify({ answers: changes, end }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
        signal,
      ),
    kept: attempt,
    msLeft: attempt.msLeft,
    onResult,
    onTimed: () => router.refresh(),
  })
  const isLocked = isTimeUp || ending === 'running'
  const url = attemptUrl(locale, attempt.id, 'audio')
  const answered = attempt.items.filter(({ index }) => answers[index]).length
  const total = attempt.items.length

  return (
    <PlayerFrame
      answerBar={<AnswerBar answered={answered} ending={ending} isBarTelling isTimeUp={isTimeUp} mayBeLate={mayBeLate} mode={attempt.mode} notice={isWaiting ? t('pressPlay') : null} onEnd={end} sending={sending} total={total} />}
      area="hoeren"
      onLeave={WAY_OUT}
      progress={{ done: answered, label: items('answered', { answered, total }), total }}
      timer={
        <>
          <AttemptSaveState isTimeUp={isTimeUp} sending={sending} />
          {left === null ? null : <TaskClock left={left} />}
        </>
      }
      title={examParts[attempt.part].label}
    >
      <Sides
        side={
          <>
            <div className="ds-pl-instructions">
              <p>{t(`instructions.${attempt.part}`)}</p>
              <p className="ds-t-meta">{t(attempt.mode === 'exam' ? 'examHint' : 'practiceHint')}</p>
              {attempt.situation ? <p lang="de"><strong>{attempt.situation}</strong></p> : null}
            </div>
            <section aria-label={t('recording')} className="ds-pl-rec">
              {attempt.mode === 'exam' ? (
                <ExamControls onEnded={exam.onEnded} onPlay={exam.onPlay} onRefused={setIsWaiting} phase={exam.phase} readingLeft={exam.readingLeft} url={url} />
              ) : (
                <PracticeControls seconds={attempt.recording.seconds} url={url} />
              )}
            </section>
            {attempt.part === 'hoeren-4' ? <Statements attempt={attempt} /> : null}
          </>
        }
      >
        {attempt.items.map((item) => (
          <Question answer={answers[item.index] ?? null} disabled={isLocked} item={item} key={item.index} onAnswer={(given) => answer(item.index, given)} targets={targets} />
        ))}
      </Sides>
    </PlayerFrame>
  )
}

function FinishedAttempt({ attempt, hasJustEnded, late, nextTaskId }: { attempt: Finished; hasJustEnded: boolean; late: GivenAnswers; nextTaskId: null | number }) {
  const t = useTranslations('ExamListening')
  const items = useTranslations('ExamItems')
  const appLocale = useLocale()
  const targets = targetsOf(attempt)
  const result = useRef<HTMLHeadingElement>(null)
  const checked = attempt.items.map((item) => ({ checked: attempt.checked[item.index], item }))
  const right = checked.filter(({ checked: { isRight } }) => isRight).length
  const proven = new Set(attempt.transcript.turns.flatMap(({ pieces }) => pieces.flatMap(({ proves }) => proves ?? [])))

  useEffect(() => {
    if (hasJustEnded) result.current?.focus()
  }, [hasJustEnded])

  function showPassage(number: number) {
    const passage = passageOf(number)
    passage?.focus({ preventScroll: true })
    passage?.scrollIntoView({ block: 'center' })
  }

  return (
    <PlayerFrame
      answerBar={
        <div className="ds-pl-end-row">
          <Link className={buttonClass({ size: 'lg', variant: 'secondary' })} href={WAY_OUT}>{t('toPractise')}</Link>
          {nextTaskId === null ? null : <Link className={buttonClass({ size: 'lg' })} href={examPath('dtz-b1', 'practise', 'listening', nextTaskId)}>{t('nextTask')}</Link>}
        </div>
      }
      area="hoeren"
      onLeave={WAY_OUT}
      title={examParts[attempt.part].label}
    >
      <Sides
        side={
          <>
            {attempt.recording ? (
              <section aria-label={t('recording')} className="ds-pl-rec">
                <PracticeControls seconds={attempt.recording.seconds} url={attemptUrl(appLocale, attempt.id, 'audio')} />
              </section>
            ) : null}
            {attempt.part === 'hoeren-4' ? <Statements attempt={attempt} /> : null}
            <section aria-labelledby="transcript-heading" className="ds-pl-text ds-t-reading">
              <h2 className="ds-t-title2" id="transcript-heading">{t('transcript')}</h2>
              {attempt.transcript.place ? <p className="ds-t-meta" lang="de">{attempt.transcript.place}</p> : null}
              <ReadingTexts lettered={false} texts={attempt.transcript.turns.map(({ pieces, speaker }) => ({ heading: speaker, pieces }))} />
            </section>
          </>
        }
      >
        <ResultHeader headingRef={result} right={right} title={items('result', { right, total: checked.length })} total={checked.length}>
          {attempt.timeUp ? <p>{items('timeUp')}</p> : null}
          {Object.keys(late).length > 0 ? <p className="ds-pl-alert">{items(attempt.timeUp ? 'notCounted' : 'notCountedUntimed', { count: Object.keys(late).length })}</p> : null}
          {right < checked.length ? <p>{t('comesBack')}</p> : null}
          {attempt.repetition ? <p className="ds-t-meta">{t('repetition')}</p> : null}
        </ResultHeader>
        {checked.map(({ checked: each, item }) => (
          <CheckedQuestion checked={each} item={item} key={item.index} late={late[item.index]} onShowInText={proven.has(item.number) ? () => showPassage(item.number) : undefined} targets={targets} />
        ))}
        {attempt.dictation ? (
          <Link className={buttonClass({ block: true, size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'dictation', attempt.task)}>{t('toDictation')}</Link>
        ) : null}
      </Sides>
    </PlayerFrame>
  )
}
