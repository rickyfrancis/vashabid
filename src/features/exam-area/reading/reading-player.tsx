'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { buttonClass } from '@/components/ds'
import { PlayerFrame } from '@/components/player/player-frame'
import { ResultHeader } from '@/components/player/result-header'
import { SplitPanes, type Pane } from '@/components/player/split-panes'
import { examParts } from '@/features/exam/parts'
import { Link, useRouter } from '@/features/i18n/navigation'
import { askServer } from '../item-tasks/ask-server'
import { GapField, type MatchTargets } from '../item-tasks/item-fields'
import { letterOf, notCounted, type Changes, type GivenAnswers } from '../item-tasks/rules'
import type { AttemptReply } from '../item-tasks/types'
import { useAttempt } from '../item-tasks/use-attempt'
import { AnswerBar, AttemptSaveState } from '../player/answer-bar'
import { TaskClock } from '../player/clock'
import { CheckedQuestion, Question } from '../player/question'
import { passageOf, ReadingTexts } from './reading-text'
import type { ReadingAttemptView, ReadingResult } from './types'
import { WordPanel } from './word-panel'
import { examPath } from '@/features/exams/paths'

type Open = Extract<ReadingAttemptView, { kind: 'open' }>
type Finished = Extract<ReadingAttemptView, { kind: 'finished' }>

const WAY_OUT = examPath('dtz-b1', 'practise')

/** The same attempt as `ReadingScreen`, in the player of the new design (#177). */
export function ReadingPlayer(page: ReadingResult) {
  const [ended, setEnded] = useState<{ late: GivenAnswers; result: ReadingResult } | null>(null)
  const [sawItOpen] = useState(page.attempt.kind === 'open')
  const { attempt, nextTaskId } = ended?.result ?? page

  return attempt.kind === 'open' ? (
    <OpenAttempt attempt={attempt} onResult={(result, unconfirmed) => setEnded({ late: notCounted(unconfirmed, result.attempt), result })} />
  ) : (
    <FinishedAttempt attempt={attempt} hasJustEnded={sawItOpen} late={ended?.late ?? {}} nextTaskId={nextTaskId} />
  )
}

/** The ads to choose from, by their headings. */
function useTargets({ part, texts }: ReadingAttemptView): MatchTargets | undefined {
  const t = useTranslations('ExamReading')
  if (part !== 'lesen-2') return undefined
  return { labels: texts.map(({ heading, pieces }) => heading ?? pieces.map(({ text }) => text).join('').slice(0, 30)), none: t('noAdFits') }
}

/** The text, with what a tapped word means. */
function Source({ attempt, gap, instructions }: { attempt: ReadingAttemptView; gap?: (number: number) => ReactNode; instructions?: ReactNode }) {
  const t = useTranslations('ExamReading')
  const [tapped, setTapped] = useState<{ element: HTMLElement; slug: string } | null>(null)
  const hasWords = attempt.texts.some(({ pieces }) => pieces.some(({ word }) => word))
  const name = t(attempt.part === 'lesen-2' ? 'ads' : 'text')
  return (
    <>
      {instructions}
      {hasWords ? (
        <p className="ds-t-meta">
          {t('wordsHint')}
          <span className="ds-sr-only"> {t('wordsHintKeyboard')}</span>
        </p>
      ) : null}
      {/* The pane around it takes the keyboard where it scrolls. */}
      <section aria-label={name} className="ds-pl-text ds-t-reading">
        <ReadingTexts gap={gap} lettered={attempt.part === 'lesen-2'} onWord={hasWords ? (slug, element) => setTapped({ element, slug }) : undefined} texts={attempt.texts} />
      </section>
      {tapped ? (
        <WordPanel
          key={tapped.slug}
          onClose={() => {
            tapped.element.focus()
            setTapped(null)
          }}
          slug={tapped.slug}
        />
      ) : null}
    </>
  )
}

function OpenAttempt({ attempt, onResult }: { attempt: Open; onResult: (result: ReadingResult, unconfirmed: Changes) => void }) {
  const t = useTranslations('ExamReading')
  const items = useTranslations('ExamItems')
  const locale = useLocale()
  const router = useRouter()
  const targets = useTargets(attempt)
  const [pane, setPane] = useState<Pane>('source')
  const { answer, answers, end, ending, isTimeUp, left, mayBeLate, sending } = useAttempt<ReadingResult>({
    ask: (changes, end, signal) =>
      askServer<AttemptReply<ReadingResult>>(
        `/${locale}${examPath('dtz-b1', 'practise', 'reading', 'attempt', attempt.id, 'answers')}`,
        { body: JSON.stringify({ answers: changes, end }), headers: { 'Content-Type': 'application/json' }, method: 'POST' },
        signal,
      ),
    kept: attempt,
    msLeft: attempt.msLeft,
    onResult,
    onTimed: () => router.refresh(),
  })
  const isLocked = isTimeUp || ending === 'running'
  const field = (index: number) => ({ answer: answers[index] ?? null, disabled: isLocked, onAnswer: (given: null | string) => answer(index, given) })
  const hasGaps = attempt.part === 'lesen-5'
  const answered = attempt.items.filter(({ index }) => answers[index]).length
  const total = attempt.items.length

  const instructions = (
    <div className="ds-pl-instructions">
      <p>{t(attempt.part === 'lesen-2' && !attempt.isWhole ? 'instructions.lesen-2-again' : `instructions.${attempt.part}`)}</p>
      {attempt.situation ? <p lang="de"><strong>{attempt.situation}</strong></p> : null}
    </div>
  )

  return (
    <PlayerFrame
      answerBar={<AnswerBar answered={answered} ending={ending} isBarTelling isTimeUp={isTimeUp} mayBeLate={mayBeLate} mode={attempt.mode} onEnd={end} sending={sending} total={total} />}
      area="lesen"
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
      {hasGaps ? (
        <div className="ds-pl-column">
          <Source
            attempt={attempt}
            gap={(number) => {
              const item = attempt.items.find((asked) => asked.number === number)
              return item ? <GapField item={item} {...field(item.index)} /> : <span>{`(${number}) …`}</span>
            }}
            instructions={instructions}
          />
        </div>
      ) : (
        <SplitPanes count={`${answered}/${total}`} onPane={setPane} pane={pane} source={<Source attempt={attempt} instructions={instructions} />} sourceName={t(attempt.part === 'lesen-2' ? 'ads' : 'text')}>
          {attempt.items.map((item) => <Question item={item} key={item.index} targets={targets} {...field(item.index)} />)}
        </SplitPanes>
      )}
    </PlayerFrame>
  )
}

function FinishedAttempt({ attempt, hasJustEnded, late, nextTaskId }: { attempt: Finished; hasJustEnded: boolean; late: GivenAnswers; nextTaskId: null | number }) {
  const t = useTranslations('ExamReading')
  const items = useTranslations('ExamItems')
  const targets = useTargets(attempt)
  const result = useRef<HTMLHeadingElement>(null)
  const [pane, setPane] = useState<Pane>('questions')
  const checked = attempt.items.map((item) => ({ checked: attempt.checked[item.index], item }))
  const right = checked.filter(({ checked: { isRight } }) => isRight).length

  useEffect(() => {
    if (hasJustEnded) result.current?.focus()
  }, [hasJustEnded])

  const proven = new Set(attempt.texts.flatMap(({ pieces }) => pieces.flatMap(({ proves }) => proves ?? [])))
  function showPassage(number: number) {
    // The text has to be on the screen before it can take the focus.
    flushSync(() => setPane('source'))
    const passage = passageOf(number)
    passage?.focus({ preventScroll: true })
    passage?.scrollIntoView({ block: 'center' })
  }

  const rightWord = ({ checked, item }: { checked: Finished['checked'][string]; item: Finished['items'][number] }) => item.options.find((_, index) => letterOf(index) === checked.right)
  const hasGaps = attempt.part === 'lesen-5'
  const source = (
    <Source
      attempt={attempt}
      gap={
        hasGaps
          ? (number) => {
              const found = checked.find(({ item }) => item.number === number)
              return found ? <strong>({number}) {rightWord(found)}</strong> : <span>{`(${number}) …`}</span>
            }
          : undefined
      }
    />
  )
  const list = (
    <>
      <ResultHeader headingRef={result} right={right} title={items('result', { right, total: checked.length })} total={checked.length}>
        {attempt.timeUp ? <p>{items('timeUp')}</p> : null}
        {Object.keys(late).length > 0 ? <p className="ds-pl-alert">{items(attempt.timeUp ? 'notCounted' : 'notCountedUntimed', { count: Object.keys(late).length })}</p> : null}
        {right < checked.length ? <p>{t('comesBack')}</p> : null}
        {attempt.repetition ? <p className="ds-t-meta">{t('repetition')}</p> : null}
      </ResultHeader>
      {hasGaps ? source : null}
      {checked.map(({ checked: each, item }) => (
        <CheckedQuestion checked={each} item={item} key={item.index} late={late[item.index]} onShowInText={proven.has(item.number) ? () => showPassage(item.number) : undefined} targets={targets} />
      ))}
    </>
  )

  return (
    <PlayerFrame
      answerBar={
        <div className="ds-pl-end-row">
          <Link className={buttonClass({ size: 'lg', variant: 'secondary' })} href={WAY_OUT}>{t('toPractise')}</Link>
          {nextTaskId === null ? null : <Link className={buttonClass({ size: 'lg' })} href={examPath('dtz-b1', 'practise', 'reading', nextTaskId)}>{t('nextTask')}</Link>}
        </div>
      }
      area="lesen"
      onLeave={WAY_OUT}
      title={examParts[attempt.part].label}
    >
      {hasGaps ? (
        <div className="ds-pl-column">{list}</div>
      ) : (
        <SplitPanes onPane={setPane} pane={pane} source={source} sourceName={t(attempt.part === 'lesen-2' ? 'ads' : 'text')}>
          {list}
        </SplitPanes>
      )}
    </PlayerFrame>
  )
}
