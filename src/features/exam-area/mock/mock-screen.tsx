'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { Badge, Button, Card } from '@/components/ui'
import { examParts } from '@/features/exam/parts'
import { useRouter } from '@/features/i18n/navigation'
import { EndAttempt } from '../item-tasks/attempt-controls'
import { askServer } from '../item-tasks/ask-server'
import { GapField, ItemField, type MatchTargets } from '../item-tasks/item-fields'
import { GRACE_MS, letterOf } from '../item-tasks/rules'
import type { AttemptReply } from '../item-tasks/types'
import { useAttempt } from '../item-tasks/use-attempt'
import type { SheetLook } from '../sheets/looks'
import { ExamPlayer, type Phase } from '../listening/player'
import { useOwnAudioPolicy } from '../listening/use-own-audio-policy'
import { ReadingTexts } from '../reading/reading-text'
import { useArrival } from '../speaking/use-arrival'
import { LetterEditor } from '../writing/letter-editor'
import { mockConnection } from '../writing/requests'
import type { GradingOffer } from '../writing/types'
import { LeaveGuard } from './leave-guard'
import { MockClock, useCountdown } from './mock-clock'
import { sectionNames } from './names'
import { mockSections, type HoerenStep } from './rules'
import type { MockSectionView, MockTask } from './types'
import { WithAnswerSheet } from './with-answer-sheet'
import { examPath } from '@/features/exams/paths'

export type ItemSection = Extract<MockSectionView, { section: 'hoeren' | 'lesen' }>
export type Hoeren = Extract<MockSectionView, { section: 'hoeren' }>
export type Schreiben = Extract<MockSectionView, { section: 'schreiben' }>

/**
 * The open section of a mock exam (#151). The server holds the clock; when a section ends, by the learner or by the time,
 * the page reads what follows. There is no way back.
 */
export function MockScreen({ look, offer, view }: { look: SheetLook; offer: GradingOffer; view: MockSectionView }) {
  const t = useTranslations('ExamMock')
  useOwnAudioPolicy()
  const heading = useArrival<HTMLHeadingElement>()
  return (
    <div className="as-mock space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-muted" lang="de">{view.form.title}</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground focus:outline-none" lang="de" ref={heading} tabIndex={-1}>
          {sectionNames[view.section]}
        </h1>
        <ol aria-label={t('stepsLabel')} className="flex flex-wrap gap-2 text-sm" lang="de">
          {mockSections.map((section) => (
            <li aria-current={section === view.section ? 'step' : undefined} className={section === view.section ? 'font-semibold text-foreground' : 'text-muted'} key={section}>
              {sectionNames[section]}
            </li>
          ))}
        </ol>
        <p className="leading-7 text-muted">{t(`sectionIntro.${view.section}`)}</p>
      </div>
      {view.section === 'hoeren' ? null : <ForgetHoeren mock={view.id} />}
      {view.section === 'schreiben' ? <SchreibenSection key={view.id} offer={offer} view={view} /> : <ItemsSection key={`${view.id}-${view.section}`} look={look} view={view} />}
    </div>
  )
}

/** Hören or Lesen: every item of the section, answered in any order until it ends. */
function ItemsSection({ look, view }: { look: SheetLook; view: ItemSection }) {
  const locale = useLocale()
  const router = useRouter()
  const { answer, answers, end, ending, isTimeUp, left, mayBeLate, sending } = useAttempt<null>({
    ask: (changes, isEnd, signal) =>
      askServer<AttemptReply<null>>(
        `/${locale}${examPath('dtz-b1', 'mock', view.id, 'answers')}`,
        {
          body: JSON.stringify({ answers: changes, end: isEnd, section: view.section }),
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
        },
        signal,
      ),
    kept: view,
    msLeft: view.msLeft,
    onResult: () => {
      if (view.section === 'hoeren') forgetPlayed(view.id)
      router.refresh()
    },
    onTimed: () => {},
  })
  const isLocked = isTimeUp || ending === 'running'
  const items = view.tasks.flatMap(({ items: each }) => each)
  const field = (number: number) => ({ answer: answers[number] ?? null, disabled: isLocked, onAnswer: (given: null | string) => answer(number, given) })

  return (
    <>
      <div className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex justify-end bg-background py-2">
        <MockClock left={left ?? view.msLeft} section={view.section} />
      </div>
      {view.section === 'hoeren' ? <Recordings view={view} /> : null}
      <WithAnswerSheet answers={answers} disabled={isLocked} look={look} onAnswer={answer} tasks={view.tasks}>
        {view.tasks.map((task) => (
          <TaskCard field={field} key={task.id} task={task} />
        ))}
      </WithAnswerSheet>
      <EndAttempt
        answered={items.filter(({ number }) => answers[number]).length}
        ending={ending}
        isTimeUp={isTimeUp}
        mayBeLate={mayBeLate}
        mode="exam"
        onEnd={end}
        sending={sending}
        total={items.length}
      />
    </>
  )
}

type Field = (number: number) => { answer: null | string; disabled: boolean; onAnswer: (given: null | string) => void }

function TaskCard({ field, task }: { field: Field; task: MockTask }) {
  const listening = useTranslations('ExamListening')
  const reading = useTranslations('ExamReading')
  const isListening = task.part.startsWith('hoeren')
  const targets: MatchTargets | undefined =
    task.part === 'hoeren-4'
      ? { labels: task.statements }
      : task.part === 'lesen-2'
        ? { labels: task.texts.map(({ heading, pieces }) => heading ?? pieces.map(({ text }) => text).join('').slice(0, 30)), none: reading('noAdFits') }
        : undefined
  const hasGaps = task.part === 'lesen-5'
  const titleId = `task-${task.id}`

  return (
    <Card aria-labelledby={titleId} className="space-y-3 p-4" role="region">
      <h2 className="text-lg font-semibold text-foreground" id={titleId} lang="de">{examParts[task.part].label}</h2>
      <p className="text-muted">{isListening ? listening(`instructions.${task.part as 'hoeren-1'}`) : reading(`instructions.${task.part as 'lesen-1'}`)}</p>
      {task.situation ? <p className="font-semibold text-foreground" lang="de">{task.situation}</p> : null}
      {task.part === 'hoeren-4' ? (
        <ul aria-label={listening('statements')} className="grid gap-2 rounded-2xl border border-border bg-surface-raised p-4" lang="de">
          {task.statements.map((statement, index) => (
            <li key={index}>
              <span className="mr-1 font-semibold">{letterOf(index)}</span> {statement}
              {task.example?.statement === letterOf(index) ? <Badge className="ml-2">{listening('example')}</Badge> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {task.texts.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface-raised p-4">
          <ReadingTexts
            gap={
              hasGaps
                ? (number) => {
                    const item = task.items.find(({ index }) => index === number - 1)
                    return item ? <GapField item={item} {...field(item.number)} /> : <span>{`(${number}) …`}</span>
                  }
                : undefined
            }
            lettered={task.part === 'lesen-2'}
            texts={task.texts}
          />
        </section>
      ) : null}
      {hasGaps ? null : <div className="space-y-3">{task.items.map((item) => <ItemField item={item} key={item.number} targets={targets} {...field(item.number)} />)}</div>}
    </Card>
  )
}

/** Where this page keeps the recordings that began here, until the server has it: a reload never plays one again. */
const playedKey = (mock: number) => `vashabid-mock-played-${mock}`
function parsePlayed(kept: null | string): number[] {
  try {
    const tasks: unknown = JSON.parse(kept ?? '[]')
    return Array.isArray(tasks) ? tasks.filter((task): task is number => Number.isInteger(task)) : []
  } catch {
    return []
  }
}
const readPlayed = (mock: number) => parsePlayed(localStorage.getItem(playedKey(mock)))
/**
 * Where this page keeps the recording that is playing, until it ends here (#166): one that is still there when the page
 * opens again played while the learner was away, which the page then says, once.
 */
const awayKey = (mock: number) => `vashabid-mock-away-${mock}`
/** Forgotten once Hören has ended. */
export function forgetPlayed(mock: number) {
  localStorage.removeItem(playedKey(mock))
  localStorage.removeItem(awayKey(mock))
}
/**
 * Once Hören is over, on any page of the mock exam: what this browser kept of it goes (#166), also the recording that
 * played while the learner was away, which is no longer said then.
 */
export function ForgetHoeren({ mock }: { mock: number }) {
  useEffect(() => forgetPlayed(mock), [mock])
  return null
}
function onStorage(changed: () => void) {
  window.addEventListener('storage', changed)
  return () => window.removeEventListener('storage', changed)
}

/**
 * Which recording of Hören is up and how far it is: `step` is its phase, null before the first one begins. What began to
 * play is kept, also over a reload.
 */
export function useRecordings(view: Hoeren) {
  const locale = useLocale()
  // What began here or in another window counts even before the server has it.
  const kept = useSyncExternalStore(onStorage, () => localStorage.getItem(playedKey(view.id)) ?? '[]', () => '[]')
  const [playedHere, setPlayed] = useState<number[]>([])
  const played = new Set([...view.played, ...parsePlayed(kept), ...playedHere])
  const [now, setNow] = useState(() => Date.now())
  const [at, setStep] = useState<{ at: number; phase: 'answering' | 'playing' | 'reading'; task: number } | null>(null)
  const [away, setAway] = useState<null | number>(null)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [view.id])

  const current: HoerenStep | undefined = at && at.phase !== 'reading' ? view.run.find(({ task }) => task === at.task) : view.run.find(({ task }) => !played.has(task))
  // The next recording's time to read begins when it becomes the current one.
  if (current && at?.task !== current.task) setStep({ at: now, phase: 'reading', task: current.task })
  if (at?.phase === 'answering' && current && now - at.at >= current.answeringMs) setStep(null)
  const readingLeft = at?.phase === 'reading' && current ? Math.max(0, current.readingMs - (now - at.at)) : 0
  const index = current ? view.run.indexOf(current) : view.run.length

  function play(task: number) {
    localStorage.setItem(playedKey(view.id), JSON.stringify([...readPlayed(view.id), task]))
    localStorage.setItem(awayKey(view.id), String(task))
    setPlayed((known) => [...known, task])
    setStep({ at: Date.now(), phase: 'playing', task })
    tellPlayed(task)
  }

  /** Until the server has it, the next reload tells it again. */
  function tellPlayed(task: number) {
    const body = JSON.stringify({ answers: {}, played: task, section: 'hoeren' })
    void askServer(`/${locale}${examPath('dtz-b1', 'mock', view.id, 'answers')}`, { body, headers: { 'Content-Type': 'application/json' }, method: 'POST' })
      // Once the site has it, this browser forgets it, as the privacy policy says.
      .then(() => {
        setPlayed((known) => [...known, task])
        const left = readPlayed(view.id).filter((each) => each !== task)
        if (left.length > 0) localStorage.setItem(playedKey(view.id), JSON.stringify(left))
        else localStorage.removeItem(playedKey(view.id))
      })
      .catch(() => {})
  }
  useEffect(() => {
    for (const task of readPlayed(view.id)) if (!view.played.includes(task)) tellPlayed(task)
    const playedAway = view.run.findIndex(({ task }) => String(task) === localStorage.getItem(awayKey(view.id)))
    localStorage.removeItem(awayKey(view.id))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what the browser kept is known only once the page runs there
    if (playedAway >= 0) setAway(playedAway + 1)
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const step: null | Phase = !at ? null : at.phase === 'reading' ? (readingLeft > 0 ? 'reading' : 'ready') : at.phase === 'playing' ? 'playing' : 'played'
  function ended() {
    if (!current) return
    localStorage.removeItem(awayKey(view.id))
    setStep({ at: Date.now(), phase: 'answering', task: current.task })
  }
  return { away, current, ended, index, play, readingLeft, step, url: `/${locale}${examPath('dtz-b1', 'mock', view.id, 'recording', current?.task ?? '')}` }
}

/**
 * The recordings of Hören in order, each as in listening's exam conditions: time to read its items, one tap plays it once
 * with nothing to stop it, then time to answer before the next one. One that began before a reload does not play again.
 */
function Recordings({ view }: { view: Hoeren }) {
  const t = useTranslations('ExamMock')
  const { away, current, ended, index, play, readingLeft, step, url } = useRecordings(view)

  return (
    <Card aria-label={t('recordings')} className="space-y-3 p-4" role="region">
      {away === null ? null : (
        <p className="rounded-xl border border-warning p-3 leading-7 text-foreground" role="status">{t('playedAway', { number: away, total: view.run.length })}</p>
      )}
      <p className="font-semibold text-foreground">{t('recordingOf', { number: Math.min(index + 1, view.run.length), total: view.run.length })}</p>
      <LeaveGuard playing={current && step === 'playing' ? { number: index + 1, total: view.run.length } : null} />
      {current && step ? (
        <ExamPlayer
          key={current.task}
          onEnded={ended}
          onPlay={() => play(current.task)}
          phase={step}
          readingLeft={readingLeft}
          url={url}
        />
      ) : (
        <p className="text-muted" role="status">{t('allPlayed')}</p>
      )}
    </Card>
  )
}

/** Choosing the letter task, and the end of the section's time. */
export function useSchreiben(view: Schreiben) {
  const locale = useLocale()
  const router = useRouter()
  const [choosing, setChoosing] = useState<null | number>(null)
  const [failed, setFailed] = useState(false)
  const left = useCountdown(view.msLeft)

  // At the end of the time the server hands the letter in as it was saved; the page then reads the result.
  useEffect(() => {
    const timer = setTimeout(() => router.refresh(), view.msLeft + GRACE_MS + 1000)
    return () => clearTimeout(timer)
  }, [router, view.msLeft])

  async function choose(task: number) {
    setChoosing(task)
    setFailed(false)
    try {
      const body = JSON.stringify({ answers: {}, choose: task, section: 'schreiben' })
      const reply = await askServer<{ kind: 'chosen' | 'failed' }>(`/${locale}${examPath('dtz-b1', 'mock', view.id, 'answers')}`, { body, headers: { 'Content-Type': 'application/json' }, method: 'POST' })
      // Not taken: too late, or the page is of another version. The time is up soon or the page is read anew.
      if (reply.kind === 'failed') throw new Error('not chosen')
      router.refresh()
    } catch {
      setFailed(true)
      setChoosing(null)
    }
  }
  return { choose, choosing, failed, left }
}

/** Schreiben: task A or B, then the letter, kept as it is written. Handing it in ends the written exam. */
function SchreibenSection({ offer, view }: { offer: GradingOffer; view: Schreiben }) {
  const t = useTranslations('ExamMock')
  const router = useRouter()
  const { choose, choosing, failed, left } = useSchreiben(view)

  if (view.letter) {
    const task = view.tasks.find(({ id }) => id === view.letterTask) ?? view.tasks[0]
    return (
      <div className="space-y-4">
        <MockClock left={left} section="schreiben" shown={false} />
        <Card className="space-y-2 p-4">
          <p className="font-semibold text-foreground" lang="de">{task.situation}</p>
          <ul className="list-disc pl-5" lang="de">{task.points.map((point) => <li key={point}>{point}</li>)}</ul>
        </Card>
        <LetterEditor
          account={view.account}
          arrives
          connection={mockConnection(view.account, view.id, task.id)}
          draft={view.letter}
          offer={offer}
          onAgreed={() => {}}
          onView={() => router.refresh()}
          secondsLeft={Math.floor(view.msLeft / 1000)}
          task={task}
        />
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <div className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex justify-end bg-background py-2">
        <MockClock left={left} section="schreiben" />
      </div>
      <p className="font-semibold text-foreground">{t('chooseHint')}</p>
      {view.tasks.map((task, index) => (
        <Card aria-labelledby={`letter-${task.id}`} className="space-y-3 p-4" key={task.id} role="region">
          <h2 className="text-lg font-semibold text-foreground" id={`letter-${task.id}`}>{t(index === 0 ? 'taskA' : 'taskB')}</h2>
          <p lang="de">{task.situation}</p>
          <ul className="list-disc pl-5" lang="de">{task.points.map((point) => <li key={point}>{point}</li>)}</ul>
          <Button className="w-full" disabled={choosing !== null} onClick={() => void choose(task.id)} size="lg">
            {t(index === 0 ? 'writeA' : 'writeB')}
          </Button>
        </Card>
      ))}
      {view.tasks.length === 0 ? <p>{t('noSchreiben')}</p> : null}
      {failed ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('chooseFailed')}</p> : null}
    </div>
  )
}
