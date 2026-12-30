'use client'

import { ExternalLink } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { useRouter } from '@/features/i18n/navigation'
import { useEndQuestion } from '../../item-tasks/attempt-controls'
import { useAttempt } from '../../item-tasks/use-attempt'
import { UnsavedGuard } from '../../player/unsaved-guard'
import { countWords, isTooShort } from '../../writing/letter'
import { NotChosen, OfferedText, TwoTexts } from '../../writing/letter-texts'
import { beginSheetClock, chooseSheetTask, signSheet } from '../actions'
import type { ClockedPart } from '../clock'
import type { LetterChoice } from '../letter-task'
import type { SheetLook } from '../looks'
import { boxState, tapBox, UNDO_MS, unmarked, type Mark } from '../pen'
import { questionsOf, type SheetQuestion } from '../table'
import type { ClocksLeft, SheetResult, SheetView } from '../types'
import { pagesOf, Paper } from './paper'
import { QuestionRow } from './question-row'
import { sendTo } from './save'
import { LetterTasks, SchreibenPage } from './schreiben-page'
import { SheetClocks, useSheetClocks } from './sheet-clocks'
import { Refusal, SaveState, SheetLayout, StepHeading } from './sheet-layout'
import { UnsentWords } from './unsent-words'
import { useSheetLetter } from './use-sheet-letter'

type Answering = Extract<SheetView, { state: 'answering' }>
/** Why a tap on "Hand in" did not hand in, or a box is not as it was tapped. */
type Problem = 'choiceChanged' | 'choiceNotSaved' | 'chooseTask' | 'letterNotSaved' | 'wordsNotSent'

const sameMark = (one: Mark, other: Mark) => one.answer === other.answer && one.unsure === other.unsure && one.filled.join() === other.filled.join()

/**
 * Answering on the sheet. Every tap is shown at once and sent; nothing here waits for the server. `moment`: where the
 * video stands at a tap, kept with the answer (#257). `onAnew`: the server has not handed in, as a letter another device
 * wrote has no box crossed yet (#260); the page is then built anew, with `wasRefused`, to say so.
 */
export function AnsweringSheet({ look, moment, onAnew, view, wasRefused }: { look: SheetLook; moment: () => null | number; onAnew: () => void; view: Answering; wasRefused: boolean }) {
  const t = useTranslations('ExamSheets')
  const keep = useTranslations('ExamWriting.keep')
  const app = useTranslations('InstallableApp')
  const locale = useLocale()
  const router = useRouter()
  const [signedAt, setSignedAt] = useState(view.signedAt)
  const [isNotSigned, setIsNotSigned] = useState(false)
  /** A box was filled in: the mark as it was, for the few seconds in which that can be taken back. */
  const [undo, setUndo] = useState<null | { before: Mark; letter: string; message: string; number: number }>(null)
  const clocks = useSheetClocks(view.clocks)
  const send = sendTo<Mark>(locale, view.id, 'answers')
  const { answer, answers, end, ending, sending } = useAttempt<SheetResult, Mark>({
    // With what is kept, the server says what is left of the clocks.
    ask: async (changes, isEnd, signal) => {
      const reply = await send(changes, isEnd, signal)
      if (reply.kind === 'open') clocks.take((reply as { clocks?: ClocksLeft }).clocks)
      return reply
    },
    kept: view.marks,
    msLeft: null,
    onResult: ({ state }) => {
      if (state === 'choose') onAnew()
      router.refresh()
    },
    onTimed: () => {},
    same: sameMark,
  })
  const [chosen, setChosen] = useState(view.writing?.chosen ?? null)
  const [problem, setProblem] = useState<null | Problem>(wasRefused ? 'chooseTask' : null)
  const [isFlushing, setIsFlushing] = useState(false)
  /** The box on its way to the server: the hand-in waits for it. */
  const choosing = useRef<Promise<boolean>>(Promise.resolve(true))
  const isChoosing = useRef(false)
  const taps = useRef(0)
  /** The box as the server is known to have it: where a tap that fails goes back to. */
  const onServer = useRef(chosen)
  const hasToldUnsent = useRef(false)
  // Another device's box is taken over, but not over one that is on its way from here.
  const letter = useSheetLetter(view.id, view.writing, () => {
    const before = taps.current
    return (choice) => {
      // An answer that a tap has overtaken, or that comes while one is on its way, says nothing new.
      if (isChoosing.current || taps.current !== before) return
      onServer.current = choice
      setChosen(choice)
    }
  })
  const [page, setPage] = useState(() => pagesOf(view.parts, Boolean(view.writing))[0])
  const tasks = view.writing?.tasks ?? []
  const text = letter?.state.letter.text ?? ''
  const isLesenOver = clocks.isOver('lesen')
  const isSchreibenOver = clocks.isOver('schreiben')
  const questions = questionsOf(view.parts)
  const total = questions.length
  const answered = questions.filter(({ number }) => answers[number]?.answer).length
  const isEnding = ending === 'running' || isFlushing
  const isLocked = (number: number) => isLesenOver && questions.some((question) => question.number === number && question.area === 'lesen')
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
    if (!next || isEnding || isLocked(number)) return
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

  async function choose(choice: LetterChoice) {
    if (isEnding || (isSchreibenOver && chosen !== null)) return
    taps.current += 1
    setChosen(choice)
    setProblem(null)
    const sent = chooseSheetTask(view.id, choice).catch(() => false)
    choosing.current = sent
    isChoosing.current = true
    const isKept = await sent
    // A later tap has its own answer.
    if (choosing.current !== sent) return
    isChoosing.current = false
    if (isKept) {
      onServer.current = choice
      return
    }
    // The box is back to the one the server has: the hand-in has nothing to wait for.
    choosing.current = Promise.resolve(true)
    setChosen(onServer.current)
    setProblem('choiceNotSaved')
  }

  const beginClock = async (part: ClockedPart) => {
    const left = await beginSheetClock(view.id, part)
    clocks.take(left ?? undefined)
    return left !== null
  }

  /** A written letter of two tasks needs its box before anything is handed in. */
  function askToHandIn() {
    if (tasks.length > 1 && chosen === null && !isTooShort(text)) return setProblem('chooseTask')
    setProblem(null)
    ask(true)
  }

  /** The sheet's hand-in takes the letter as the server has it: what stands in its way, or null. */
  async function holdUp({ hasUnsent, keeper, readChosen }: NonNullable<typeof letter>): Promise<null | Problem> {
    if (!(await choosing.current)) return 'choiceNotSaved'
    if (!(await keeper.flush())) return 'letterNotSaved'
    if (tasks.length > 1) {
      let theirs: LetterChoice | null | undefined
      try {
        theirs = await readChosen()
      } catch {
        return 'letterNotSaved'
      }
      if (theirs !== undefined && theirs !== chosen) {
        onServer.current = theirs
        setChosen(theirs)
        return 'choiceChanged'
      }
    }
    // Said once: the next hand-in goes on without them.
    if (keeper.current().status === 'closed' && !hasToldUnsent.current && hasUnsent()) {
      hasToldUnsent.current = true
      return 'wordsNotSent'
    }
    return null
  }

  async function handIn() {
    setProblem(null)
    if (letter) {
      setIsFlushing(true)
      const why = await holdUp(letter)
      setIsFlushing(false)
      if (why) return setProblem(why)
    }
    end()
  }

  const row = (each: SheetQuestion) => {
    const mark = markOf(each.number)
    const isShut = isEnding || isLocked(each.number)
    return (
      <QuestionRow
        box={(letter) => ({ disabled: isShut || mark.filled.includes(letter), state: boxState(mark, letter) })}
        flag={{
          on: mark.unsure,
          toggle: () => {
            if (!isShut) answer(each.number, { ...mark, unsure: !mark.unsure })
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
      <StepHeading>{t('answering.title')}</StepHeading>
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

  const state = letter?.state
  /** Of the marks and the letter, what has to be said. */
  const letterSending = !state ? 'saved' : state.status === 'saving' || state.status === 'unsaved' ? 'saving' : state.isUnsaved ? 'failed' : 'saved'
  const kept = sending === 'saved' || letterSending === 'failed' ? letterSending : sending
  const words = <span className="font-semibold">{total > 0 ? t('answering.progress', { answered, total }) : t('answering.words', { count: countWords(text) })}</span>

  const dock = (
    <>
      <p className="sr-only" role="status">{undo?.message ?? ''}</p>
      <SheetClocks left={clocks.left} onBegin={beginClock} page={page} />
      {undo && !isLocked(undo.number) ? (
        <div className="as-dock-line">
          <span aria-hidden="true" className="font-semibold">{undo.message}</span>
          {/* That a mark is not kept can't wait for the five seconds to be over. */}
          {sending === 'failed' ? <SaveState sending={sending} /> : null}
          <Button className="shrink-0" onClick={takeBack} variant="secondary">{t('answering.undo')}</Button>
        </div>
      ) : (
        <div className="as-dock-line">
          {words}
          <SaveState sending={kept} />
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
            <Button disabled={isEnding} onClick={handIn} size="lg">{t(isEnding ? 'answering.handingIn' : 'answering.yes')}</Button>
            <Button onClick={() => ask(false)} size="lg" variant="secondary">{t('answering.no')}</Button>
          </div>
        </div>
      ) : (
        <Button className="w-full" onClick={askToHandIn} ref={button} size="lg">{t(total > 0 ? 'answering.handIn' : 'answering.handInOnly')}</Button>
      )}
      {problem ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t(`answering.${problem}`)}</p> : null}
      {ending === 'failed' ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('answering.failed')}</p> : null}
    </>
  )

  const isOtherAccount = state?.status === 'other-account'
  const isCalm = !state || ['handed-in', 'opening', 'saved', 'saving', 'unsaved'].includes(state.status)
  // Another account's page shows nothing of the letter.
  const written = !letter || !state || isOtherAccount || state.status === 'other-copy' ? null : state.status === 'closed' ? (letter.closed?.text ?? state.letter.text) : state.letter.text
  const writing = letter && state ? {
    above: (
      <>
        <LetterTasks tasks={tasks} />
        {/* What is wrong with keeping the letter, as on the pages of writing. */}
        <div className="space-y-2 font-semibold text-warning dark:text-accent-300" role="status">
          {isCalm || state.status === 'other-copy' ? null : <p>{keep(state.status)}</p>}
          {state.isUnsaved && !isCalm && state.status !== 'closed' && !letter.wasQueued ? <p>{keep(state.isKept ? 'inBrowser' : 'notInBrowser')}</p> : null}
          {letter.wasQueued ? <p>{app(state.isUnsaved ? 'outbox.saved' : 'outbox.sent')}</p> : null}
          {['other-account', 'signed-out', 'switched-off', 'unreachable'].includes(state.status) ? (
            <Button onClick={() => letter.keeper.tryNow()} size="sm" variant="secondary">{keep('tryAgain')}</Button>
          ) : null}
          {isOtherAccount || state.status === 'signed-out' ? <SignInInNewTab /> : null}
        </div>
        {state.offered ? <OfferedText offered={state.offered} onForget={() => letter.keeper.forgetOffered()} onTake={() => letter.keeper.takeOffered()} /> : null}
        {state.status === 'other-copy' ? <TwoTexts choose={(which) => letter.keeper.choose(which)} state={state} /> : null}
        {state.notChosen ? <NotChosen letter={state.notChosen} onForget={() => letter.keeper.forgetNotChosen()} /> : null}
      </>
    ),
    page: (
      <SchreibenPage
        chosen={chosen}
        isBusy={!state.isRead || state.status === 'closed' || isEnding || isSchreibenOver}
        onChoose={choose}
        onType={(next) => letter.keeper.change({ ...state.letter, text: next })}
        tasks={tasks.length}
        text={written}
      />
    ),
    printed: <SchreibenPage chosen={chosen} isPrinted tasks={tasks.length} text={written} />,
  } : undefined

  return (
    <SheetLayout dock={dock} info={info}>
      {/* Only where the browser can not keep it either. */}
      <UnsavedGuard active={Boolean(state?.isUnsaved && !state.isKept)} what="letter" />
      {letter?.closed && view.writing && !isOtherAccount ? <UnsentWords account={view.writing.account} letter={letter.closed} /> : null}
      <Paper header={view.header} look={look} number={view.number} onPage={setPage} onSign={sign} parts={view.parts} row={row} signedAt={signedAt} writing={writing} />
    </SheetLayout>
  )
}
