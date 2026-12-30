'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useId, useState } from 'react'

import { areaLevel, levelAreaPoints } from '@/features/exam/scoring'
import { useRouter } from '@/features/i18n/navigation'
import { Corrections, LetterGrade, TooShort } from '../../writing/letter-grade'
import { LetterWithoutGrade } from '../../writing/letter-without-grade'
import { ForAPerson } from '../../writing/person/for-a-person'
import type { WritingView } from '../../writing/types'
import type { SheetWriting } from '../types'
import { german } from './german'
import { sheetLetterConnection } from './save'

/** How often the page asks whether the grade has come. */
const ASK_MS = 3_000

const isAwaited = (state: string) => state === 'waiting' || state === 'running'
/** The reasons for no grade that speak of a model letter or a second version on the pages of writing: a sheet has neither. */
const ownReasons = ['not-allowed', 'not-available', 'no-consent', 'refused', 'too-large'] as const

/** The letter of a sheet that is handed in (#260), as it is now: asked for while its grade is on the way. */
export function useLetterResult(sheet: number, writing: SheetWriting | undefined) {
  const [newer, setNewer] = useState<null | WritingView>(null)
  const [asked, setAsked] = useState(0)
  const letter = newer?.first ?? writing?.letter ?? null
  const isWaiting = letter !== null && isAwaited(letter.state)
  const account = writing?.account
  useEffect(() => {
    if (!isWaiting || account === undefined) return
    let isThere = true
    const timer = setTimeout(async () => {
      // Without an answer the page asks again.
      const view = await sheetLetterConnection(account, sheet).load().catch(() => null)
      if (!isThere) return
      if (view?.first) setNewer(view)
      setAsked((count) => count + 1)
    }, ASK_MS)
    return () => {
      isThere = false
      clearTimeout(timer)
    }
  }, [account, asked, isWaiting, sheet])
  return {
    letter,
    onView: (view: null | WritingView) => {
      if (view?.first) setNewer(view)
    },
    topics: newer?.topics ?? writing?.topics ?? [],
  }
}

type Result = ReturnType<typeof useLetterResult>

/** Schreiben in the score: its points of 20 and its own level, never added to those of Hören and Lesen. */
export function LetterScore({ letter }: { letter: NonNullable<Result['letter']> }) {
  const t = useTranslations('ExamSheets.score')
  const roles = useTranslations('ExamWriting.forPerson.roles')
  const { max } = levelAreaPoints.schreiben
  const { grade, personPoints, state } = letter
  // A person's points stand before the AI's.
  const points = personPoints?.points ?? grade?.points
  if (points === undefined) return <p className="font-semibold">{t(isAwaited(state) ? 'writingWaiting' : 'writingNone')}</p>
  const level = personPoints?.level ?? grade?.level ?? areaLevel('schreiben', points)
  return (
    <div className="space-y-1">
      <p className="font-display text-2xl font-semibold tabular-nums">{t('writing', { max, points })}</p>
      <p className="font-semibold">{t('writingLevel', { level: level === 'below-A2' ? 'below' : level })}</p>
      {personPoints ? <p className="text-muted">{t('byPerson', { role: roles(personPoints.role) })}</p> : null}
      {personPoints && grade && grade.zero !== 'too-short' ? <p className="text-muted">{t('aiBeside', { max, points: grade.points })}</p> : null}
      {/* A letter too short to judge was sent to nobody. */}
      {!personPoints && grade?.zero !== 'too-short' ? <p className="text-muted">{t('byAi')}</p> : null}
    </div>
  )
}

/** Under the sheet: the grade with its corrections, or why there is none, and what a person can do. */
export function LetterDetails({ result: { letter, onView, topics }, writing }: { result: Result; writing: SheetWriting }) {
  const t = useTranslations('ExamSheets.grade.reasons')
  const consent = useTranslations('ExamSheets.consent')
  const router = useRouter()
  const titleId = useId()
  if (!letter || (letter.state !== 'done' && letter.state !== 'failed')) return null
  const { account, chosen, offer, tasks } = writing
  const task = tasks[chosen === 'b' ? 1 : 0]
  const own = ownReasons.find((reason) => reason === letter.failure)
  const { grade } = letter
  return (
    <section aria-labelledby={titleId} className="space-y-4 pt-4 text-foreground">
      <h2 className="font-display text-2xl font-semibold" id={titleId} lang="de">{german.writing}</h2>
      {grade?.zero === 'too-short' ? <TooShort arrives={false} /> : null}
      {grade && grade.zero !== 'too-short' ? (
        <>
          <LetterGrade grade={grade} />
          <Corrections corrections={grade.corrections} practice={{ account, letter: letter.id, onView, practice: letter.practice, task: 0, topics }} />
        </>
      ) : null}
      {letter.state === 'failed' && letter.failure ? (
        <LetterWithoutGrade account={account} arrives={false} consentWords={{ what: consent('what'), why: consent('why') }} failure={letter.failure} letter={letter.id} offer={offer} onAgreed={() => {}} onView={onView} reason={own ? t(own) : undefined} task={0} />
      ) : null}
      {/* Points can make a letter one that counts, which the server says in the score above: asked again once they are saved. */}
      <ForAPerson account={account} canGive={tasks.length === 1 || chosen !== null} letter={letter} onView={(view) => { onView(view); router.refresh() }} task={{ id: 0, points: task.points, situation: task.situation, topic: 'wohnen' }} />
    </section>
  )
}
