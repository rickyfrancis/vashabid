'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef } from 'react'

import { Button } from '@/components/ui'
import { useRouter } from '@/features/i18n/navigation'
import { useAttempt } from '../../item-tasks/use-attempt'
import { asksOf, verdictOf, type Statement } from '../check'
import type { SheetLook } from '../looks'
import { unmarked } from '../pen'
import { questionsOf, type SheetQuestion } from '../table'
import type { SheetResult, SheetView } from '../types'
import { JudgedRow } from './judged-row'
import { Paper } from './paper'
import { LetterTasks, SchreibenPage } from './schreiben-page'
import { sendTo } from './save'
import { UnsentWords } from './unsent-words'
import { Refusal, SaveState, SheetLayout, StepHeading } from './sheet-layout'

type Checking = Extract<SheetView, { state: 'checking' }>

const sameStatement = (one: null | Statement, other: null | Statement) => one?.right === other?.right && one?.wrong === other?.wrong

/**
 * The check against the source's solutions: every answer is right until marked wrong, and then the right box can be
 * chosen. What the key of the test knows is scored already and can not be changed here.
 *
 * `hasKeyChanged`: the server did not end the check because the key had changed under the page.
 */
export function CheckingSheet({ hasKeyChanged, look, onKeyChanged, view }: { hasKeyChanged: boolean; look: SheetLook; onKeyChanged: () => void; view: Checking }) {
  const t = useTranslations('ExamSheets')
  const locale = useLocale()
  const router = useRouter()
  const markOf = (number: number) => view.marks.answers[number] ?? unmarked
  /** What this page asks about, sent with the end of the check: the key may have changed since it was loaded. */
  const asked = asksOf(view.parts, Object.fromEntries(questionsOf(view.parts).map(({ number }) => [number, markOf(number).answer])), view.key)
  const note = useRef<HTMLParagraphElement>(null)
  useEffect(() => note.current?.focus({ preventScroll: true }), [])
  const { answer, answers: said, end, ending, sending } = useAttempt<SheetResult, null | Statement>({
    ask: sendTo<null | Statement>(locale, view.id, 'check', { asked }),
    kept: view.said,
    msLeft: null,
    onResult: ({ state }) => {
      if (state === 'checking') onKeyChanged()
      router.refresh()
    },
    onTimed: () => {},
    same: sameStatement,
  })
  const isEnding = ending === 'running'
  const verdicts = questionsOf(view.parts).map(({ kind, number }) => ({ kind, number, verdict: verdictOf(markOf(number).answer, view.key[number], said[number] ?? undefined) }))
  const wrong = verdicts.filter(({ verdict }) => verdict.wrong).length
  const missing = verdicts.filter(({ kind, verdict }) => verdict.asked && verdict.wrong && !verdict.right && kind !== 'rf').length

  const row = (question: SheetQuestion) => {
    const { number } = question
    const entry = view.key[number]
    const verdict = verdictOf(markOf(number).answer, entry, said[number] ?? undefined)
    const isKnown = entry !== undefined && 'right' in entry
    return (
      <JudgedRow
        follows={verdict.asked}
        knownWrong={entry}
        mark={markOf(number)}
        onRight={isKnown || isEnding ? undefined : (letter) => answer(number, letter === null && !verdict.asked ? null : { right: letter, wrong: true })}
        onToggle={!verdict.asked || isEnding ? undefined : () => answer(number, verdict.wrong ? null : { right: null, wrong: true })}
        question={question}
        right={verdict.right}
        tone={verdict.wrong ? 'wrong' : undefined}
        wrong={verdict.wrong}
      />
    )
  }

  const info = (
    <>
      <StepHeading>{t('checking.title')}</StepHeading>
      <p className="leading-7 text-muted">{t('checking.how')}</p>
      {Object.keys(view.key).length > 0 ? <p className="leading-7 text-muted">{t('checking.known')}</p> : null}
    </>
  )
  const dock = (
    <>
      <div className="as-dock-line">
        <span className="font-semibold">{t('checking.wrong', { count: wrong })}</span>
        <SaveState sending={sending} />
      </div>
      {/* The room for it is always there, so that a tap moves nothing. */}
      <p className="min-h-10 text-sm text-muted">{missing > 0 ? t('checking.missing', { count: missing }) : null}</p>
      <Refusal sending={sending} />
      {hasKeyChanged ? <p className="text-sm font-semibold text-foreground" ref={note} role="alert" tabIndex={-1}>{t('checking.keyChanged')}</p> : null}
      <Button className="w-full" disabled={isEnding} onClick={end} size="lg">{t(isEnding ? 'checking.showing' : 'checking.show')}</Button>
      {ending === 'failed' ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('answering.failed')}</p> : null}
    </>
  )

  const page = view.writing ? { chosen: view.writing.chosen, tasks: view.writing.tasks.length, text: view.writing.letter.text } : null
  const writing = view.writing && page ? { above: <LetterTasks tasks={view.writing.tasks} />, page: <SchreibenPage {...page} />, printed: <SchreibenPage {...page} isPrinted /> } : undefined

  return (
    <SheetLayout dock={dock} info={info}>
      {view.writing ? <UnsentWords account={view.writing.account} letter={view.writing.letter} /> : null}
      <Paper header={view.header} look={look} number={view.number} parts={view.parts} row={row} signedAt={view.signedAt} writing={writing} />
    </SheetLayout>
  )
}
