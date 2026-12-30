'use client'

import { Play } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

import { Button, buttonStyles } from '@/components/ui'
import { useRouter } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'
import { siteDay } from '../../days'
import { correctSheet } from '../actions'
import { judge, shownOf, type Said } from '../check'
import type { SheetLook } from '../looks'
import { unmarked } from '../pen'
import { clockOf, replayFrom } from '../replay'
import { questionsOf, type SheetQuestion } from '../table'
import type { SheetView } from '../types'
import { german } from './german'
import { longDay } from './long-day'
import { JudgedRow } from './judged-row'
import { toldOfTries } from '../first-tries'
import { partsSummary } from '../parts-summary'
import { LetterDetails, LetterScore, useLetterResult } from './letter-result'
import { Paper } from './paper'
import { LetterTasks, SchreibenPage } from './schreiben-page'
import { LeaveOut, NotKept, ReasonChips, ReasonTable, useSaidAbout } from './score-mistakes'
import { SheetLayout, StepHeading } from './sheet-layout'
import { UnsentWords } from './unsent-words'
import { SheetLink } from './sheet-link'

type Finished = Extract<SheetView, { state: 'finished' }>

/**
 * A finished sheet with its score; the check can be corrected, and the key of the test follows. `onReplay`: plays the
 * test's video from a moment, where it can be played here (#257).
 */
export function FinishedSheet({ look, onReplay, view }: { look: SheetLook; onReplay?: (seconds: number) => void; view: Finished }) {
  const t = useTranslations('ExamSheets')
  const format = useFormatter()
  const locale = useLocale()
  const router = useRouter()
  /** The statements changed in a correction; null when none is going on. */
  const [changes, setChanges] = useState<null | Said>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const [isSaving, startSaving] = useTransition()
  const result = useLetterResult(view.id, view.writing)
  const about = useSaidAbout(view)
  const { grade, personPoints } = result.letter ?? {}
  // A letter too short to be read counts for nothing, unless a person gave it points.
  const hasPoints = Boolean(personPoints ?? (grade && grade.zero !== 'too-short'))
  const { isLetterCounted, told } = toldOfTries(view.parts, view.firstParts, view.schreibenFirst ?? null, hasPoints)

  const markOf = (number: number) => view.marks.answers[number] ?? unmarked
  const shown = (number: number) => shownOf(markOf(number).answer, view.results[number], view.key[number], view.said[number])

  /** Says something else than the page shows. */
  const isChange = (number: number, { right, wrong }: Said[string]) => right !== shown(number).right || wrong !== shown(number).wrong

  const row = (question: SheetQuestion) => {
    const { number } = question
    const mark = markOf(number)
    const entry = view.key[number]
    const statement = changes?.[number] ?? shown(number)
    const { prepared } = view.test
    // A prepared test's key stands: only what it does not decide is the learner's to say.
    const isDecided = prepared && judge(mark.answer, entry) !== 'ask'
    const change = (next: { right: null | string; wrong: boolean }) => setChanges((current) => ({ ...current, [number]: next }))
    return (
      <JudgedRow
        follows={changes?.[number] !== undefined && isChange(number, changes[number])}
        knownWrong={prepared ? entry : undefined}
        mark={mark}
        onRight={changes && !(prepared && entry && 'right' in entry) ? (letter) => change({ right: letter, wrong: true }) : undefined}
        // A cross tapped off and on again has the right letter it had, or saving would take that from the key.
        onToggle={changes && mark.answer !== null && !isDecided ? () => change(statement.wrong ? { right: null, wrong: false } : { right: shown(number).right, wrong: true }) : undefined}
        question={question}
        right={statement.right}
        tone={statement.wrong ? 'wrong' : 'good'}
        wrong={statement.wrong}
      />
    )
  }

  const save = () =>
    startSaving(async () => {
      // Only what differs from what this page shows: it may be older than the key, and nothing else was said.
      const said = Object.entries(changes ?? {}).filter(([number, statement]) => isChange(Number(number), statement))
      // With the right letter shown: what the key has learned since is not taken back by this page.
      const withShown = said.map(([number, statement]) => [number, { ...statement, showed: shown(Number(number)).right }])
      const kept = await correctSheet(view.id, Object.fromEntries(withShown)).catch(() => false)
      setHasFailed(!kept)
      if (!kept) return
      setChanges(null)
      about.forget()
      router.refresh()
    })

  const { level, right, teile, total } = view.score
  const questions = questionsOf(view.parts)
  const missed = questions.filter(({ number }) => !view.results[number])
  const lucky = questions.filter(({ number }) => view.results[number] && markOf(number).unsure).map(({ number }) => number)
  // Sure and yet wrong: only said where the flag was used at all, or it would be every wrong answer once more.
  const sureWrong = questions.some(({ number }) => markOf(number).unsure) ? missed.filter(({ number }) => markOf(number).answer && !markOf(number).unsure).map(({ number }) => number) : []
  const listOf = (numbers: number[]) => numbers.map((number) => format.number(number)).join(', ')
  const moments = Object.fromEntries(questions.flatMap(({ number }) => (markOf(number).videoAt === undefined ? [] : [[number, markOf(number).videoAt!]])))

  const score = (
    <>
      <StepHeading key="score">{t('score.title')}</StepHeading>
      {/* Always there, so that it is heard when it comes. */}
      <p className={about.leftOut ? 'font-semibold' : 'sr-only'} role="status">{about.leftOut ? t('score.leftOut') : ''}</p>
      {/* Of Hören and Lesen; a sheet with Schreiben alone has none. */}
      {total > 0 ? (
        <>
          <p className="as-big">{t('score.of', { right, total })}</p>
          <p className="leading-7">{t('score.share', { percent: Math.floor((right * 100) / total) })}</p>
          {view.keyCorrectedAt ? <p className="font-semibold">{t('score.keyCorrected', { date: longDay(siteDay(new Date(view.keyCorrectedAt)), locale) })}</p> : null}
          {level ? <p className="font-semibold">{t('score.level', { level: level === 'below-A2' ? 'below' : level })}</p> : null}
        </>
      ) : null}
      {/* The first sheet of a test can count nowhere too: its Teile were done under another test of the same video (#261). */}
      {told === 'repeat' ? <p className="text-muted">{view.attemptNumber > 1 ? t('score.attempt', { number: view.attemptNumber }) : t('results.repeat')}</p> : null}
      {told === 'partly' && !about.leftOut ? (
        <p className="text-muted">{t.rich('score.counted', { de: (chunks) => <span lang="de">{chunks}</span>, parts: partsSummary(view.firstParts, isLetterCounted) })}</p>
      ) : null}
      {total > 0 ? (
        <>
          <div>
            <h3 className="font-semibold">{t('score.teile')}</h3>
            {teile.map((each) => (
              <div className="as-track-line" key={`${each.area}-${each.teil}`}>
                <span lang="de">{german.areas[each.area].slice(2)} {each.teil}</span>
                <span aria-hidden="true" className="as-track"><i style={{ width: `${(each.right / each.total) * 100}%` }} /><b /></span>
                <span className="font-semibold tabular-nums">{format.number(each.right)}/{format.number(each.total)}</span>
              </div>
            ))}
          </div>
          <div>
            <h3 className="font-semibold">{t('score.missed')}</h3>
            {missed.length === 0 ? <p>{t('score.allRight')}</p> : null}
            <ul className="divide-y divide-border">
              {missed.map(({ number }) => {
                const given = markOf(number).answer
                const known = shown(number).right
                const from = onReplay ? replayFrom(number, moments) : null
                return (
                  <li className="py-2" key={number}>
                    <b>{t('score.question', { number })}</b>
                    {' · '}
                    {t('score.you', { letter: given ?? t('score.empty') })}
                    {known ? ` · ${t('score.right', { letter: known })}` : ''}
                    {from === null ? null : (
                      <div className="pt-1">
                        <Button aria-label={t('score.replayName', { number, time: clockOf(from) })} onClick={() => onReplay!(from)} variant="secondary">
                          <Play aria-hidden="true" size={16} />
                          {t('score.replay', { time: clockOf(from) })}
                        </Button>
                      </div>
                    )}
                    <ReasonChips chosen={about.reasons[number] ?? null} number={number} onChoose={(reason) => about.choose(number, reason)} />
                    {about.unsaved(number) ? <NotKept how={about.unsaved(number)!} /> : null}
                  </li>
                )
              })}
            </ul>
          </div>
          {lucky.length > 0 ? <p>{t('score.unsure', { numbers: listOf(lucky) })}</p> : null}
          {sureWrong.length > 0 ? <p>{t('score.sureWrong', { numbers: listOf(sureWrong) })}</p> : null}
          <ReasonTable all={about.counted} leftOut={about.leftOut} sheet={about.reasons} />
        </>
      ) : null}
      {result.letter ? <LetterScore letter={result.letter} /> : null}
      <LeaveOut leftOut={about.leftOut} onLeave={about.leave} />
      {about.leftOutUnsaved ? <NotKept how={about.leftOutUnsaved} /> : null}
      <div className="grid gap-2">
        {view.test.unlisted ? null : <SheetLink className={buttonStyles({ size: 'lg' })} href={`${examPath('dtz-b1', 'practise', 'sheets')}?again=${view.id}`}>{t('score.repeat')}</SheetLink>}
        {total > 0 ? <Button onClick={() => setChanges({})} size="lg" variant="secondary">{t('score.correct')}</Button> : null}
        <SheetLink className={buttonStyles({ size: 'lg', variant: 'ghost' })} href={examPath('dtz-b1', 'practise', 'sheets')}>{t('score.all')}</SheetLink>
      </div>
    </>
  )

  const info = changes ? (
    <>
      <StepHeading key="correcting">{t('correcting.title')}</StepHeading>
      <p className="leading-7 text-muted">{t('correcting.how')}</p>
    </>
  ) : score

  const dock = changes ? (
    <>
      <div className="flex flex-wrap gap-2">
        <Button disabled={isSaving} onClick={save} size="lg">{t(isSaving ? 'correcting.saving' : 'correcting.save')}</Button>
        <Button disabled={isSaving} onClick={() => setChanges(null)} size="lg" variant="secondary">{t('correcting.cancel')}</Button>
      </div>
      {hasFailed ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('correcting.failed')}</p> : null}
    </>
  ) : null

  const page = view.writing && result.letter ? { chosen: view.writing.chosen, tasks: view.writing.tasks.length, text: result.letter.text } : null
  const writing = view.writing && page ? { above: <LetterTasks tasks={view.writing.tasks} />, page: <SchreibenPage {...page} />, printed: <SchreibenPage {...page} isPrinted /> } : undefined

  return (
    <SheetLayout dock={dock} info={info}>
      {view.writing && result.letter ? <UnsentWords account={view.writing.account} letter={result.letter} /> : null}
      <Paper
        header={view.header}
        look={look}
        number={view.number}
        parts={view.parts}
        row={row}
        signedAt={view.signedAt}
        writing={writing}
      />
      {view.writing ? <LetterDetails result={result} writing={view.writing} /> : null}
    </SheetLayout>
  )
}
