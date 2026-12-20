'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'

import { SaveState } from '@/components/player/save-state'
import { InBar, useInPlayer } from '@/components/player/task-player'
import { PlayerTimer } from '@/components/player/timer'
import { Button, Card, Input, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { useConnected } from '@/features/installable-app/connection'
import { useOutbox } from '@/features/installable-app/outbox-context'
import { UnsavedGuard } from '../player/unsaved-guard'
import { ConsentQuestion } from './consent-question'
import { countWords, MAX_NOTE_LENGTH, MAX_TEXT_LENGTH, type LetterPlan } from './letter'
import { LetterKeeper } from './letter-keeper'
import { NotChosen, OfferedText, TwoTexts } from './letter-texts'
import { PartHeading } from './part-heading'
import { letterPhrases } from './phrases'
import { handInLetter, readWriting, saveLetter, whyRefused, type LetterConnection } from './requests'
import type { GradingOffer, LetterView, WritingView } from './types'

/** Where a letter is written: as practice with a plan, phrases and a word count, or with only the clock of the exam. */
export function LetterEditor({ account, arrives, beside, children, connection, draft, offer, onAgreed, onView, secondsLeft, task }: {
  account: number
  /** It has just taken the place of another part of the page. */
  arrives: boolean
  /** The photos of a letter written by hand (#157), beside the text: then there is no plan, as it was made on paper. */
  beside?: ReactNode
  /** What helps with a second version; its place is that of the plan. */
  children?: ReactNode
  /** Where the letter is kept; practice unless a mock exam (#151) says otherwise. */
  connection?: LetterConnection
  draft: LetterView
  offer: GradingOffer
  onAgreed: () => void
  onView: (view: null | WritingView) => void
  /** Null: without a clock. */
  secondsLeft: null | number
  task: WritingView['task']
}) {
  const t = useTranslations('ExamWriting')
  const app = useTranslations('InstallableApp')
  const connected = useConnected()
  const [clock, setClock] = useState({ seconds: secondsLeft })
  const [server] = useState<LetterConnection>(
    () =>
      connection ?? {
        handIn: (sent) => handInLetter(account, task.id, sent),
        load: () => readWriting(account, task.id),
        save: (sent) => saveLetter(account, sent),
      },
  )
  const [keeper] = useState(
    () =>
      new LetterKeeper(draft, { account, task: task.id }, {
        closed: onView,
        load: async () => {
          const view = await server.load()
          // The page may be an old one, and the time goes by the server.
          if (view && secondsLeft !== null && view.secondsLeft !== null) setClock({ seconds: view.secondsLeft })
          return view
        },
        save: (sent) => server.save(sent),
      }),
  )
  const state = useSyncExternalStore(keeper.subscribe, keeper.current, keeper.current)
  const { isKept, isRead, isUnsaved, letter, notChosen, offered, status } = state
  const [step, setStep] = useState<'asking' | 'busy' | 'failed' | 'unchanged' | 'writing'>('writing')
  const left = useTimeLeft(clock)
  const inPlayer = useInPlayer()
  const isExam = secondsLeft !== null
  // The two texts have just made room for the one to go on with.
  const hasChosen = notChosen !== null
  const isOver = left === 0
  const isSecond = Boolean(children)
  // Seen, but not read out each time.
  const isCalm = ['handed-in', 'opening', 'saved', 'saving', 'unsaved'].includes(status)
  const isWaitingForSomething = ['offline', 'other-account', 'signed-out', 'switched-off'].includes(status)
  const isRefused = ['not-taken', 'other-account', 'signed-out', 'switched-off'].includes(status)
  // Tried again by itself only when the page is shown again or online: the learner can ask sooner.
  const canTryAgain = ['other-account', 'signed-out', 'switched-off', 'unreachable'].includes(status)
  // What can't be saved now also waits in the outbox of the app (#169), which sends it though this page is gone by then.
  const inApp = useOutbox()
  const [wasQueued, setWasQueued] = useState(false)
  const isStuck = isUnsaved && isKept && (!connected || status === 'offline' || status === 'unreachable')
  useEffect(() => {
    if (!inApp || !isStuck) return
    const payload = { account, id: draft.id, mock: server.mock, task: task.id }
    void inApp.outbox.add({ account: inApp.account, kind: 'text', payload, task: `letter:${draft.id}` }).then(() => setWasQueued(true), () => {})
  }, [account, draft.id, inApp, isStuck, server.mock, task.id])
  const timeUp = !isRead ? 'write.timeUpUnread' : isRefused ? 'write.timeUpRefused' : isWaitingForSomething ? 'write.timeUpNotArrived' : 'write.timeUp'

  useEffect(() => {
    keeper.start()
    return () => keeper.stop()
  }, [keeper])

  async function handIn() {
    setStep('busy')
    try {
      const answer = await keeper.send((sent) => server.handIn(sent))
      setStep(answer.kind === 'unchanged' ? 'unchanged' : 'writing')
      if ('view' in answer && answer.kind === 'handed-in') onView(answer.view)
    } catch (error) {
      // What is wrong with the session or the account stands below the text.
      setStep(whyRefused(error) ? 'writing' : 'failed')
    }
  }

  const barState = status === 'saved' ? 'saved' : status === 'saving' || status === 'unsaved' ? 'saving' : isUnsaved ? 'unsent' : null
  // In the player the bar says that the text is not sent: then what stands below is only seen. Another account has no bar.
  const isBarTelling = inPlayer && barState === 'unsent' && status !== 'other-account'
  const problem = (
    <div className="space-y-1 font-semibold text-warning dark:text-accent-300" role={isBarTelling ? undefined : 'status'}>
      {isCalm || status === 'other-copy' ? null : <p>{t(`keep.${status}`)}</p>}
      {/* That the text may be lost is read out in the player too: the bar does not say it. There before its words. */}
      <div role={inPlayer && !isKept && status !== 'other-account' ? 'status' : undefined}>
        {isUnsaved && (isWaitingForSomething || !isRead) && !wasQueued ? <p>{t(isKept ? 'keep.inBrowser' : 'keep.notInBrowser')}</p> : null}
      </div>
      {wasQueued && isUnsaved ? <p>{app('outbox.saved')}</p> : null}
      {wasQueued && status === 'saved' && !isUnsaved ? <p>{app('outbox.sent')}</p> : null}
      {canTryAgain ? (
        <Button onClick={() => keeper.tryNow()} size="sm" variant="secondary">{t('keep.tryAgain')}</Button>
      ) : null}
    </div>
  )
  // Whoever is here now is not the one who wrote it.
  if (status === 'other-account') {
    return (
      <Card className="space-y-3 p-5">
        {problem}
        <SignInInNewTab />
      </Card>
    )
  }
  if (status === 'other-copy') return <TwoTexts choose={(which) => keeper.choose(which)} state={state} />

  const said = TOLD.includes(minutesOf(left)) ? t('write.minutesLeft', { minutes: minutesOf(left) }) : ''
  const changePlan = (plan: Partial<LetterPlan>) => keeper.change({ ...letter, plan: { ...letter.plan, ...plan } })
  // Until the letter has been read, the page may be an old one.
  const isLocked = !isRead || status === 'closed' || step === 'busy'
  const note = (label: string, value: string, change: (value: string) => void, isGerman = false) => (
    <label className="block text-sm font-semibold text-foreground" key={label}>
      <span lang={isGerman ? 'de' : undefined}>{label}</span>
      <Input autoComplete="off" className="mt-1 font-normal" lang="de" maxLength={MAX_NOTE_LENGTH} onChange={(event) => change(event.target.value)} readOnly={isLocked} value={value} />
    </label>
  )

  return (
    <div className="space-y-5">
      <InBar>
        <SaveState state={barState} />
        {isExam ? <PlayerTimer label={t('write.timeLeft')} said={said} time={clockOf(left ?? 0)} /> : null}
      </InBar>
      {/* Only where the browser can not keep it either. */}
      <UnsavedGuard active={isUnsaved && !isKept} what="letter" />
      {isExam && !inPlayer ? (
        <>
          <div className="sticky top-[calc(0.5rem+env(safe-area-inset-top,0px))] z-20 ml-auto w-fit rounded-xl border border-border-strong bg-surface px-3 py-1 text-xl font-semibold tabular-nums shadow-sm sm:text-3xl" role="timer" aria-label={t('write.timeLeft')}>
            {clockOf(left ?? 0)}
          </div>
          <p className="sr-only" role="status">{said || null}</p>
        </>
      ) : isExam || isSecond || beside ? null : (
        <Card aria-label={t('plan.title')} className="space-y-4 p-5" role="region">
          <div>
            <PartHeading arrives={arrives || hasChosen}>{t('plan.title')}</PartHeading>
            <p className="mt-1 leading-7 text-muted">{t('plan.intro')}</p>
          </div>
          {note(t('plan.greeting'), letter.plan.greeting, (greeting) => changePlan({ greeting }))}
          {task.points.slice(0, letter.plan.points.length).map((point, index) =>
            note(point, letter.plan.points[index], (value) => changePlan({ points: letter.plan.points.map((note, at) => (at === index ? value : note)) }), true),
          )}
          {note(t('plan.closing'), letter.plan.closing, (closing) => changePlan({ closing }))}
        </Card>
      )}

      <div className="space-y-3">
        <PartHeading arrives={(arrives || hasChosen) && (isExam || isSecond || Boolean(beside))} className={isExam ? 'sr-only' : undefined}>
          {t(isExam ? 'write.label' : isSecond ? 'write.titleSecond' : beside ? 'byHand.editorTitle' : 'write.title')}
        </PartHeading>
        {children}
        {isExam ? null : <Phrases />}
        <div className={cn(beside ? 'grid gap-4 lg:grid-cols-2' : 'contents')}>
        {beside ? <div>{beside}</div> : null}
        <Textarea
          aria-label={t('write.label')}
          autoCapitalize="sentences"
          autoComplete="off"
          autoCorrect="off"
          className={cn('min-h-80 text-lg leading-8', isExam && 'scroll-mt-16')}
          lang="de"
          maxLength={MAX_TEXT_LENGTH}
          onChange={(event) => keeper.change({ ...letter, text: event.target.value })}
          readOnly={isOver || isLocked}
          rows={12}
          spellCheck={false}
          value={letter.text}
        />
        </div>
        {isExam ? null : (
          <p className="flex flex-wrap justify-between gap-x-4 text-sm text-muted">
            <span className="font-semibold text-foreground">{t('wordCount', { count: countWords(letter.text) })}</span>
            <span>{t('write.target')}</span>
          </p>
        )}
        {isCalm ? <p className="text-sm text-muted">{t(`keep.${status}`)}</p> : null}
        {problem}
        {status === 'signed-out' ? <SignInInNewTab /> : null}
        {offered ? <OfferedText offered={offered} onForget={() => keeper.forgetOffered()} onTake={() => keeper.takeOffered()} /> : null}
      </div>

      {isOver ? <p className="font-semibold text-warning dark:text-accent-300" role="alert">{t(timeUp)}</p> : null}
      {step === 'unchanged' ? <p className="font-semibold text-warning dark:text-accent-300" role="alert">{t('write.unchanged')}</p> : null}
      {step === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('write.handInFailed')}</p> : null}

      {status === 'closed' ? null : step === 'asking' && offer.kind === 'ask' ? (
        <ConsentQuestion
          account={account}
          arrives
          onAgreed={async () => {
            onAgreed()
            await handIn()
          }}
          onDecline={handIn}
          provider={offer.provider}
        />
      ) : (
        <Button
          aria-describedby={connected ? undefined : 'hand-in-needs-connection'}
          className="w-full"
          disabled={!connected || isLocked || (!isExam && letter.text.trim() === '')}
          onClick={() => (offer.kind === 'ask' ? setStep('asking') : void handIn())}
          size="lg"
        >
          {t(step === 'busy' ? 'write.handingIn' : 'write.handIn')}
        </Button>
      )}
      {connected ? null : <p className="text-sm text-muted" id="hand-in-needs-connection">{app('needsConnection')}</p>}
      {notChosen ? <NotChosen letter={notChosen} onForget={() => keeper.forgetNotChosen()} /> : null}
    </div>
  )
}

function Phrases() {
  const t = useTranslations('ExamWriting')
  return (
    <details className="rounded-xl border border-border px-4">
      <summary className="cursor-pointer py-3 font-semibold text-brand-700 dark:text-brand-300">{t('write.phrases')}</summary>
      <div className="space-y-4 pb-4">
        {letterPhrases.map(({ phrases, purpose }) => (
          <div key={purpose}>
            <h3 className="text-sm font-semibold text-muted">{t(`phrasePurposes.${purpose}`)}</h3>
            <dl className="mt-1 space-y-2">
              {phrases.map(([german, english]) => (
                <div key={german}>
                  <dt className="font-semibold text-foreground" lang="de">{german}</dt>
                  <dd className="text-sm text-muted" lang="en">{english}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </details>
  )
}

/** The seconds that are left, by the time of day: a page that slept does not stop the clock. */
function useTimeLeft(clock: { seconds: null | number }): null | number {
  const [left, setLeft] = useState(clock.seconds)
  useEffect(() => {
    const { seconds } = clock
    if (seconds === null) return
    const end = Date.now() + seconds * 1_000
    const tick = () => {
      const now = Math.max(0, Math.ceil((end - Date.now()) / 1_000))
      setLeft(now)
      if (now === 0) clearInterval(timer)
    }
    const timer = setInterval(tick, 500)
    return () => clearInterval(timer)
  }, [clock])
  return left
}

/** At how many minutes left the clock says so, for whoever does not see it. */
const TOLD = [10, 5, 1]
/** The full minute that has just been reached: it counts as long as it takes to say it. */
const minutesOf = (left: null | number): number => (left !== null && left % 60 > 30 ? Math.ceil(left / 60) : left !== null && left % 60 === 0 ? left / 60 : 0)

/** `1:05`. */
const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
