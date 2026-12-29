'use client'

import { ExternalLink } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui'
import { useRouter } from '@/features/i18n/navigation'
import { useEndQuestion } from '../../item-tasks/attempt-controls'
import { useAttempt } from '../../item-tasks/use-attempt'
import { signSheet } from '../actions'
import type { SheetLook } from '../looks'
import { boxState, tapBox, UNDO_MS, unmarked, type Mark } from '../pen'
import { questionsOf, type SheetQuestion } from '../table'
import type { SheetResult, SheetView } from '../types'
import { Paper } from './paper'
import { QuestionRow } from './question-row'
import { sendTo, toTheTop } from './save'
import { Refusal, SaveState, SheetLayout } from './sheet-layout'

type Answering = Extract<SheetView, { state: 'answering' }>

const sameMark = (one: Mark, other: Mark) => one.answer === other.answer && one.unsure === other.unsure && one.filled.join() === other.filled.join()

/**
 * Answering on the sheet. Every tap is shown at once and sent; nothing here waits for the server. `moment`: where the
 * video stands at a tap, kept with the answer (#257).
 */
export function AnsweringSheet({ look, moment, view }: { look: SheetLook; moment: () => null | number; view: Answering }) {
  const t = useTranslations('ExamSheets')
  const locale = useLocale()
  const router = useRouter()
  const [signedAt, setSignedAt] = useState(view.signedAt)
  const [isNotSigned, setIsNotSigned] = useState(false)
  /** A box was filled in: the mark as it was, for the few seconds in which that can be taken back. */
  const [undo, setUndo] = useState<null | { before: Mark; letter: string; message: string; number: number }>(null)
  const { answer, answers, end, ending, sending } = useAttempt<SheetResult, Mark>({
    ask: sendTo<Mark>(locale, view.id, 'answers'),
    kept: view.marks,
    msLeft: null,
    onResult: () => {
      toTheTop()
      router.refresh()
    },
    onTimed: () => {},
    same: sameMark,
  })
  const questions = questionsOf(view.parts)
  const total = questions.length
  const answered = questions.filter(({ number }) => answers[number]?.answer).length
  const isEnding = ending === 'running'
  const { ask, asksAboutMissing, button, question } = useEndQuestion({ always: true, answered, isTimeUp: false, total })

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [undo])

  const markOf = (number: number) => answers[number] ?? unmarked

  function tap(number: number, letter: string) {
    const before = markOf(number)
    const next = tapBox(number, before, letter, moment())
    if (!next || isEnding) return
    answer(number, next)
    const filled = next.filled.find((each) => !before.filled.includes(each))
    if (!filled) return
    const message = next.answer ? t('answering.changed', { crossed: next.answer, filled, number }) : t('answering.filled', { letter: filled, number })
    setUndo({ before, letter: filled, message, number })
  }

  // While the hand-in is on its way nothing is taken: it is not in that request, and would be gone with the answer.
  function takeBack() {
    if (!undo || isEnding) return
    // The flag may have been set since: it stays.
    answer(undo.number, { ...undo.before, unsure: markOf(undo.number).unsure })
    // The button goes away: the focus goes to the box that is free again.
    document.querySelector<HTMLElement>(`[data-box="${undo.number}-${undo.letter}"]`)?.focus({ preventScroll: true })
    setUndo(null)
  }

  const sign = () => {
    setSignedAt(new Date().toISOString())
    setIsNotSigned(false)
    void signSheet(view.id)
      .catch(() => false)
      .then((kept) => {
        if (kept) return
        setSignedAt(null)
        setIsNotSigned(true)
      })
  }

  const row = (each: SheetQuestion) => {
    const mark = markOf(each.number)
    return (
      <QuestionRow
        box={(letter) => ({ disabled: isEnding || mark.filled.includes(letter), state: boxState(mark, letter) })}
        flag={{
          on: mark.unsure,
          toggle: () => {
            if (!isEnding) answer(each.number, { ...mark, unsure: !mark.unsure })
          },
        }}
        onTap={(letter) => tap(each.number, letter)}
        question={each}
      />
    )
  }

  const { address, name, source } = view.test
  const info = (
    <>
      <h2 className="text-lg font-semibold">{t('answering.title')}</h2>
      <p className="leading-7 text-muted">{t('answering.how')}</p>
      {signedAt === null ? <p className="leading-7 text-muted">{t('answering.sign')}</p> : null}
      {view.hasKey ? <p className="leading-7 text-muted">{t('answering.knownKey')}</p> : null}
      {source === 'book' ? (
        <p>{t('bar.book', { name: address })}</p>
      ) : (
        <a className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4" href={address} rel="noopener noreferrer" target="_blank">
          {t('bar.source')}
          <ExternalLink aria-hidden="true" size={16} />
          <span className="sr-only"> ({t('bar.newTab')}: {name})</span>
        </a>
      )}
    </>
  )

  const dock = (
    <>
      <p className="sr-only" role="status">{undo?.message ?? ''}</p>
      {undo ? (
        <div className="as-dock-line">
          <span aria-hidden="true" className="font-semibold">{undo.message}</span>
          {/* That a mark is not kept can't wait for the five seconds to be over. */}
          {sending === 'failed' ? <SaveState sending={sending} /> : null}
          <Button className="shrink-0" onClick={takeBack} variant="secondary">{t('answering.undo')}</Button>
        </div>
      ) : (
        <div className="as-dock-line">
          <span className="font-semibold">{t('answering.progress', { answered, total })}</span>
          <SaveState sending={sending} />
        </div>
      )}
      <Refusal sending={sending} />
      {isNotSigned ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('answering.notSigned')}</p> : null}
      {asksAboutMissing ? (
        <div className="space-y-2">
          <div className="font-semibold focus:outline-none" ref={question} tabIndex={-1}>
            {t('answering.sure')} {answered < total ? t('answering.empty', { count: total - answered }) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={isEnding} onClick={end} size="lg">{t(isEnding ? 'answering.handingIn' : 'answering.yes')}</Button>
            <Button onClick={() => ask(false)} size="lg" variant="secondary">{t('answering.no')}</Button>
          </div>
        </div>
      ) : (
        <Button className="w-full" onClick={() => ask(true)} ref={button} size="lg">{t('answering.handIn')}</Button>
      )}
      {ending === 'failed' ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('answering.failed')}</p> : null}
    </>
  )

  return (
    <SheetLayout dock={dock} info={info}>
      <Paper header={view.header} look={look} number={view.number} onSign={sign} parts={view.parts} row={row} signedAt={signedAt} />
    </SheetLayout>
  )
}
