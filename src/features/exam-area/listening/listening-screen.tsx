'use client'

import { X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Badge, buttonStyles } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { Link, useRouter } from '@/features/i18n/navigation'
import { askServer } from '../item-tasks/ask-server'
import { AttemptClock, EndAttempt } from '../item-tasks/attempt-controls'
import { CheckedItemCard } from '../item-tasks/checked-item'
import { ItemField, type MatchTargets } from '../item-tasks/item-fields'
import { letterOf, notCounted, type Changes, type GivenAnswers } from '../item-tasks/rules'
import type { AttemptReply } from '../item-tasks/types'
import { useAttempt } from '../item-tasks/use-attempt'
import { passageOf, ReadingTexts } from '../reading/reading-text'
import { ExamPlayer, PracticePlayer, type Phase } from './player'
import { useOwnAudioPolicy } from './use-own-audio-policy'
import type { ListeningAttemptView, ListeningResult } from './types'
import { examPath } from '@/features/exams/paths'

type Open = Extract<ListeningAttemptView, { kind: 'open' }>
type Finished = Extract<ListeningAttemptView, { kind: 'finished' }>

const RETRY_MS = 3000
const TICK_MS = 250

export const attemptUrl = (locale: string, id: number, what: 'answers' | 'audio') => `/${locale}${examPath('dtz-b1', 'practise', 'listening', 'attempt', id, what)}`
/** This device has begun to play it, whether or not the server heard of it yet. */
const PLAYED_PREFIX = 'vashabid:listening-played:'
const playedKey = (id: number) => `${PLAYED_PREFIX}${id}`
/** Longer than any listening task under exam conditions lasts: a mark this old is of an attempt long over. */
const PLAYED_MARK_KEPT_MS = 24 * 60 * 60 * 1000

/** Marks of attempts long over, that the server never heard of because the page was not opened again. */
export function forgetOldPlayedMarks(now: number) {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(PLAYED_PREFIX)) continue
    const at = Number(localStorage.getItem(key))
    if (!Number.isFinite(at) || now - at > PLAYED_MARK_KEPT_MS) localStorage.removeItem(key)
  }
}

/**
 * An attempt at a listening task (#146): the items with the recording, then what was right and why, with the transcript.
 * The result comes as the answer to handing in, so the page stays, with what it knows of answers that did not arrive.
 */
export function ListeningScreen(page: ListeningResult) {
  const t = useTranslations('ExamListening')
  useEffect(() => forgetOldPlayedMarks(Date.now()), [])
  const [ended, setEnded] = useState<{ late: GivenAnswers; result: ListeningResult } | null>(null)
  const [sawItOpen] = useState(page.attempt.kind === 'open')
  const { attempt, nextTaskId } = ended?.result ?? page
  useOwnAudioPolicy()

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground" lang="de">{examParts[attempt.part].label}</h1>
        <Link className={buttonStyles({ size: 'md', variant: 'ghost' })} href={examPath('dtz-b1', 'practise')}>
          <X aria-hidden="true" size={16} />
          {t('leave')}
        </Link>
      </div>
      {attempt.kind === 'open' ? (
        <OpenAttempt attempt={attempt} onResult={(result, unconfirmed) => setEnded({ late: notCounted(unconfirmed, result.attempt), result })} />
      ) : (
        <FinishedAttempt attempt={attempt} hasJustEnded={sawItOpen} late={ended?.late ?? {}} nextTaskId={nextTaskId} />
      )}
    </div>
  )
}

/** Hören 4: the statements, `a` to `f`. */
function useTargets({ part, statements }: ListeningAttemptView): MatchTargets | undefined {
  return part === 'hoeren-4' ? { labels: statements } : undefined
}

/**
 * Under exam conditions: reading, playing, played. Once this device has begun to play it, it says so to the server until
 * the server has heard it, and the recording is not offered again, also after the page is loaded anew.
 */
export function useExamPhase(attempt: Open): { onEnded: () => void; onPlay: () => void; phase: Phase; readingLeft: number } {
  const locale = useLocale()
  const [readingLeft, setReadingLeft] = useState(attempt.readingMsLeft ?? 0)
  const [phase, setPhase] = useState<Phase>(() => (attempt.played ? 'played' : attempt.readingMsLeft ? 'reading' : 'ready'))
  const [telling, setTelling] = useState(false)

  useEffect(() => {
    if (attempt.played) return localStorage.removeItem(playedKey(attempt.id))
    if (localStorage.getItem(playedKey(attempt.id)) === null) return
    // What this device remembers is only known in the browser, after the page is there.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase('played')
    setTelling(true)
  }, [attempt.id, attempt.played])

  useEffect(() => {
    // Another tab of this browser began to play it: this one may not too.
    const otherTab = ({ key, newValue }: StorageEvent) => {
      if (key === playedKey(attempt.id) && newValue !== null) setPhase((now) => (now === 'reading' || now === 'ready' ? 'played' : now))
    }
    window.addEventListener('storage', otherTab)
    return () => window.removeEventListener('storage', otherTab)
  }, [attempt.id])

  useEffect(() => {
    if (phase !== 'reading') return
    const endsAt = Date.now() + (attempt.readingMsLeft ?? 0)
    const timer = setInterval(() => {
      const left = Math.max(0, endsAt - Date.now())
      setReadingLeft(left)
      if (left === 0) setPhase('ready')
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [phase, attempt.readingMsLeft])

  useEffect(() => {
    if (!telling) return
    let over = false
    let timer: ReturnType<typeof setTimeout> | undefined
    async function tell() {
      const reply = await askServer<AttemptReply<ListeningResult>>(attemptUrl(locale, attempt.id, 'answers'), {
        body: JSON.stringify({ answers: {}, played: true }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      }).catch(() => null)
      if (over) return
      if (reply && reply.kind !== 'signed-out' && reply.kind !== 'switched-off') {
        // The server has it now: the browser need not keep it.
        localStorage.removeItem(playedKey(attempt.id))
        return setTelling(false)
      }
      timer = setTimeout(() => void tell(), RETRY_MS)
    }
    void tell()
    return () => {
      over = true
      clearTimeout(timer)
    }
  }, [telling, locale, attempt.id])

  return {
    onEnded: () => setPhase('played'),
    onPlay: () => {
      localStorage.setItem(playedKey(attempt.id), String(Date.now()))
      setPhase('playing')
      setTelling(true)
    },
    phase,
    readingLeft,
  }
}

function OpenAttempt({ attempt, onResult }: { attempt: Open; onResult: (result: ListeningResult, unconfirmed: Changes) => void }) {
  const t = useTranslations('ExamListening')
  const locale = useLocale()
  const router = useRouter()
  const targets = useTargets(attempt)
  const exam = useExamPhase(attempt)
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

  return (
    <>
      <div className="space-y-2 leading-7">
        <p className="text-muted">{t(`instructions.${attempt.part}`)}</p>
        <p className="text-sm text-muted">{t(attempt.mode === 'exam' ? 'examHint' : 'practiceHint')}</p>
        {attempt.situation ? <p className="font-semibold text-foreground" lang="de">{attempt.situation}</p> : null}
      </div>
      <section aria-label={t('recording')} className="sticky top-[env(safe-area-inset-top,0px)] z-20 -mx-1 space-y-2 border-b border-border bg-background px-1 pb-3 pt-2">
        {left === null ? null : <div className="flex justify-end"><AttemptClock left={left} /></div>}
        {attempt.mode === 'exam' ? (
          <ExamPlayer onEnded={exam.onEnded} onPlay={exam.onPlay} phase={exam.phase} readingLeft={exam.readingLeft} url={url} />
        ) : (
          <PracticePlayer seconds={attempt.recording.seconds} url={url} />
        )}
      </section>
      {attempt.part === 'hoeren-4' ? <Statements attempt={attempt} /> : null}
      <div className="space-y-3">
        {attempt.items.map((item) => (
          <ItemField
            answer={answers[item.index] ?? null}
            disabled={isLocked}
            item={item}
            key={item.index}
            onAnswer={(given) => answer(item.index, given)}
            targets={targets}
          />
        ))}
        <EndAttempt
          answered={attempt.items.filter(({ index }) => answers[index]).length}
          ending={ending}
          isTimeUp={isTimeUp}
          mayBeLate={mayBeLate}
          mode={attempt.mode}
          onEnd={end}
          sending={sending}
          total={attempt.items.length}
        />
      </div>
    </>
  )
}

/** Hören 4: what the people could say, with the one the example says. */
function Statements({ attempt }: { attempt: ListeningAttemptView }) {
  const t = useTranslations('ExamListening')
  const appLocale = useLocale()
  return (
    <ul aria-label={t('statements')} className="grid gap-2 rounded-2xl border border-border bg-surface-raised p-4" lang="de">
      {attempt.statements.map((statement, index) => (
        <li className="leading-7 text-foreground" key={index}>
          <span className="font-semibold">{letterOf(index)}</span>: {statement}
          {attempt.example?.statement === letterOf(index) ? <Badge className="ml-2" lang={appLocale}>{t('example')}</Badge> : null}
        </li>
      ))}
    </ul>
  )
}

function FinishedAttempt({ attempt, hasJustEnded, late, nextTaskId }: { attempt: Finished; hasJustEnded: boolean; late: GivenAnswers; nextTaskId: null | number }) {
  const t = useTranslations('ExamListening')
  const items = useTranslations('ExamItems')
  const appLocale = useLocale()
  const targets = useTargets(attempt)
  const result = useRef<HTMLHeadingElement>(null)
  const checked = attempt.items.map((item) => ({ checked: attempt.checked[item.index], item }))
  const proven = new Set(attempt.transcript.turns.flatMap(({ pieces }) => pieces.flatMap(({ proves }) => proves ?? [])))

  useEffect(() => {
    if (hasJustEnded) result.current?.focus()
  }, [hasJustEnded])

  function showPassage(number: number) {
    const passage = passageOf(number)
    passage?.focus({ preventScroll: true })
    passage?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <>
      <div className="space-y-1">
        <h2 className="scroll-mt-4 font-display text-3xl font-semibold tracking-tight text-foreground focus:outline-none" ref={result} tabIndex={-1}>
          {items('result', { right: checked.filter(({ checked: { isRight } }) => isRight).length, total: checked.length })}
        </h2>
        {attempt.timeUp ? <p>{items('timeUp')}</p> : null}
        {Object.keys(late).length > 0 ? <p className="font-semibold text-error dark:text-accent-300">{items(attempt.timeUp ? 'notCounted' : 'notCountedUntimed', { count: Object.keys(late).length })}</p> : null}
        {checked.some(({ checked: { isRight } }) => !isRight) ? <p>{t('comesBack')}</p> : null}
        {attempt.repetition ? <p className="text-muted">{t('repetition')}</p> : null}
      </div>
      {attempt.recording ? (
        <section aria-label={t('recording')} className="sticky top-[env(safe-area-inset-top,0px)] z-20 -mx-1 border-b border-border bg-background px-1 pb-3 pt-2">
          <PracticePlayer seconds={attempt.recording.seconds} url={attemptUrl(appLocale, attempt.id, 'audio')} />
        </section>
      ) : null}
      {attempt.part === 'hoeren-4' ? <Statements attempt={attempt} /> : null}
      <div className="space-y-3">
        {checked.map(({ checked: each, item }) => (
          <CheckedItemCard checked={each} item={item} key={item.index} late={late[item.index]} onShowInText={proven.has(item.number) ? () => showPassage(item.number) : undefined} targets={targets} />
        ))}
      </div>
      <section aria-labelledby="transcript-heading" className="space-y-2 rounded-2xl border border-border bg-surface-raised p-4">
        <h2 className="font-semibold text-foreground" id="transcript-heading">{t('transcript')}</h2>
        {attempt.transcript.place ? <p className="text-sm text-muted" lang="de">{attempt.transcript.place}</p> : null}
        <ReadingTexts lettered={false} texts={attempt.transcript.turns.map(({ pieces, speaker }) => ({ heading: speaker, pieces }))} />
      </section>
      <div className="grid gap-2">
        {attempt.dictation ? (
          <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise', 'dictation', attempt.task)}>{t('toDictation')}</Link>
        ) : null}
        {nextTaskId === null ? null : <Link className={buttonStyles({ size: 'lg' })} href={examPath('dtz-b1', 'practise', 'listening', nextTaskId)}>{t('nextTask')}</Link>}
        <Link className={buttonStyles({ size: 'lg', variant: 'secondary' })} href={examPath('dtz-b1', 'practise')}>{t('toPractise')}</Link>
      </div>
    </>
  )
}
