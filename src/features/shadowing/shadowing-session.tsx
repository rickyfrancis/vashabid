'use client'

import { ChevronRight, Languages, Mic, Play, Repeat1, RotateCcw, SkipForward, Square, Users } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

import { Button, Card, buttonStyles } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { Link } from '@/features/i18n/navigation'
import { RecordingCredit } from '@/features/recordings/recording-credit'
import { SupportSnippet } from '@/features/words/support-snippet'
import { cn } from '@/lib/cn'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { BrowserRecorder } from './browser-recorder'
import { ShadowingPlayer } from './player'
import { shadowingRatings, type ShadowingRating } from './ratings'
import { canGoOn, effectOf, isRecording, isShadowed, shadowingSpeeds, shadowingSteps, type ShadowingState } from './session'
import { sessionKeys, useSessionKeys } from './session-keys'
import { moreShadowingSentences } from './shadowing-actions'
import type { ShadowingSentence, ShadowingSentences } from './types'
import { useKeptSentences } from './use-kept-sentences'

/** Where loading more sentences stands; `signed-out` on a site for members only, once the session has ended. */
type Loading = 'failed' | 'idle' | 'loading' | 'signed-out'

const neverChanges = () => () => {}

const linkStyles = 'font-semibold text-foreground underline underline-offset-4'

/**
 * A shadowing session (#87): an introduction with the button that starts it
 * (browsers play sound only after a click), the sentences, and a summary.
 * `ShadowingPlayer` plays and records; this shows its state and passes on
 * what the learner does.
 */
export function ShadowingSession({ initial, signedIn }: { initial: ShadowingSentences; signedIn: boolean }) {
  const kept = useKeptSentences()
  const [player] = useState(
    () =>
      new ShadowingPlayer<ShadowingSentence>(initial.sentences, {
        clock: {
          clearTimeout: (id) => window.clearTimeout(id as number | undefined),
          setTimeout: (run, ms) => window.setTimeout(run, ms),
        },
        createAudio: () => new Audio(),
        objectUrls: { create: (recording) => URL.createObjectURL(recording), revoke: (url) => URL.revokeObjectURL(url) },
        onShadowed: ({ ref }) => {
          if (signedIn) kept.keep(ref)
        },
        recorder: new BrowserRecorder(),
      }),
  )
  const state = useSyncExternalStore(player.subscribe, player.getState, player.getState)
  const [more, setMore] = useState(initial.more)
  const [loading, setLoading] = useState<Loading>('idle')
  const [seen, setSeen] = useState(() => initial.sentences.map(({ ref }) => ref))

  // No sound and no microphone once the learner is elsewhere, also when the browser keeps the page for "back".
  useEffect(() => {
    window.addEventListener('pagehide', player.leave)
    return () => {
      window.removeEventListener('pagehide', player.leave)
      player.leave()
    }
  }, [player])

  const goOn = async () => {
    const { run } = player.getState()
    setLoading('loading')
    const next = await moreShadowingSentences(seen).catch((error: unknown) => (isSessionEnded(error) ? ('signed-out' as const) : null))
    if (next === 'signed-out' || next === null) {
      setLoading(next ?? 'failed')
      return
    }
    setLoading('idle')
    // Not if the learner has left the page meanwhile: back on it, they can ask again.
    if (next.sentences.length > 0 && !player.goOnWith(next.sentences, run)) return
    setMore(next.more)
    setSeen((current) => [...current, ...next.sentences.map(({ ref }) => ref)])
  }

  if (state.phase === 'intro') return <Introduction count={state.total} signedIn={signedIn} start={() => player.send({ type: 'start' })} />

  const saving = <SavingNotices kept={kept} />
  if (state.phase === 'summary') {
    return (
      <Summary goOn={goOn} loading={loading} more={more} signedIn={signedIn} state={state}>
        {saving}
      </Summary>
    )
  }
  return (
    <SentenceCard
      player={player}
      rate={signedIn ? (rating) => kept.rate(player.sentence.ref, rating) : null}
      rating={kept.ratings[player.sentence.ref]}
      sentence={player.sentence}
      state={state}
    >
      {saving}
    </SentenceCard>
  )
}

function Introduction({ count, signedIn, start }: { count: number; signedIn: boolean; start: () => void }) {
  const t = useTranslations('Shadowing')
  // Before React has taken over the server's page, a click would be lost.
  const answers = useSyncExternalStore(neverChanges, () => true, () => false)

  return (
    <Card className="p-6 sm:p-8">
      <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground">{t('stepsTitle')}</h2>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {shadowingSteps.map((step, index) => (
          <li className="flex gap-3 rounded-xl border border-border bg-surface-muted/60 p-4" key={step}>
            <StepNumber>{index + 1}</StepNumber>
            <div>
              <p className="font-semibold text-foreground">{t(`steps.${step}`)}</p>
              <p className="mt-1 text-sm leading-6 text-muted">{t(`stepDescriptions.${step}`)}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm leading-6 text-muted">{t('microphoneNote')}</p>
      {signedIn ? null : (
        <p className="mt-2 text-sm leading-6 text-muted" data-testid="shadowing-visitor">
          {t('visitorNote')}{' '}
          <Link className={linkStyles} href="/login">
            {t('signIn')}
          </Link>
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button disabled={!answers} onClick={start} size="lg">
          <Play aria-hidden="true" size={18} />
          {t('start')}
        </Button>
        <p className="text-sm font-semibold text-muted">{t('sentenceCount', { count })}</p>
      </div>
    </Card>
  )
}

function StepNumber({ children }: { children: number }) {
  const format = useFormatter()
  return (
    <span
      aria-hidden="true"
      className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-800 font-mono text-xs font-bold text-white dark:bg-brand-300 dark:text-brand-950"
    >
      {format.number(children)}
    </span>
  )
}

/** What the learner is to do now, as a text of `Shadowing.doing`. */
function doing(state: ShadowingState) {
  const { phase, step } = state
  switch (phase) {
    case 'intro':
    case 'summary':
      return 'waiting'
    case 'playing':
      return isShadowed(state) || step === 'repeat' || step === 'repeat-hidden' ? 'replay' : step
    default:
      return phase
  }
}

/** The sentence the session is at, its steps and the controls. */
function SentenceCard({
  children,
  player,
  rate,
  rating,
  sentence,
  state,
}: {
  children: ReactNode
  player: ShadowingPlayer<ShadowingSentence>
  /** Null for a visitor: nothing is kept, so nothing is rated. */
  rate: ((rating: ShadowingRating) => void) | null
  rating: ShadowingRating | undefined
  sentence: ShadowingSentence
  state: ShadowingState
}) {
  const t = useTranslations('Shadowing')
  const region = useRef<HTMLElement>(null)
  const [translated, setTranslated] = useState<null | string>(null)
  const showsTranslation = translated === sentence.ref
  const finished = isShadowed(state)
  const recording = isRecording(state)
  const { send } = player

  const toggleTranslation = () => setTranslated(showsTranslation ? null : sentence.ref)
  const record = () => {
    if (state.phase === 'recording') send({ type: 'stop-recording' })
    else send({ type: 'record' })
  }
  useSessionKeys(true, {
    [sessionKeys.loop]: () => send({ type: 'toggle-loop' }),
    [sessionKeys.next]: () => send({ type: 'next' }),
    [sessionKeys.record]: record,
    [sessionKeys.replay]: () => send({ type: 'replay' }),
    [sessionKeys.skip]: () => send({ type: 'skip' }),
    [sessionKeys.translation]: toggleTranslation,
    ...Object.fromEntries(shadowingSpeeds.map((speed, index) => [sessionKeys.speeds[index], () => send({ speed, type: 'set-speed' })])),
  })

  // The focus stays where it is; when what had it is gone, it comes here, not to the top of the page.
  useLayoutEffect(() => {
    if (document.activeElement === document.body) region.current?.focus({ preventScroll: true })
  }, [state.index, finished, state.hasAttempt])

  const number = state.index + 1
  const last = number === state.total
  const effect = effectOf(state)
  const status = [
    t('sentencePosition', { number, total: state.total }),
    t('stepPosition', { number: shadowingSteps.indexOf(state.step) + 1, step: t(`steps.${state.step}`), total: shadowingSteps.length }),
  ]

  return (
    <section
      aria-label={t('session')}
      className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      data-phase={state.phase}
      data-testid="shadowing-session"
      ref={region}
      tabIndex={-1}
    >
      <Card className="p-6 sm:p-8">
        <p aria-hidden="true" className="text-sm font-semibold tabular-nums text-muted">
          {status[0]}
        </p>
        <ol aria-hidden="true" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shadowingSteps.map((step, index) => {
            const isCurrent = step === state.step
            const isDone = finished || index < shadowingSteps.indexOf(state.step)
            return (
              <li
                className={cn('text-sm font-semibold', isCurrent && !finished ? 'text-foreground' : 'text-muted')}
                key={step}
              >
                <span
                  className={cn(
                    'mb-2 block h-1 rounded-full',
                    isDone ? 'bg-brand-700 dark:bg-brand-300' : isCurrent ? 'bg-accent-500' : 'bg-surface-muted',
                  )}
                />
                <StepLabel number={index + 1}>{t(`steps.${step}`)}</StepLabel>
              </li>
            )
          })}
        </ol>

        {/* Only what changed is read out: within a step not the sentence and the step again. */}
        <p aria-atomic="false" className="mt-6 font-semibold text-brand-800 dark:text-brand-200" data-testid="shadowing-status" role="status">
          {status.map((part, index) => (
            <span className="sr-only" key={index}>
              {part}
              {t('fullStop')}{' '}
            </span>
          ))}
          <span>{t(`doing.${doing(state)}`)}</span>
        </p>
        <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-surface-muted" data-testid="shadowing-pause">
          {effect.kind === 'pause' ? (
            <div className="shadowing-pause h-full rounded-full bg-accent-500" key={state.run} style={{ animationDuration: `${effect.ms}ms` }} />
          ) : null}
        </div>

        <div className="mt-6 min-h-24">
          {state.step === 'repeat-hidden' && !finished ? (
            <p className="rounded-xl border border-dashed border-border-strong p-5 text-muted">{t('textHidden')}</p>
          ) : (
            <p className="font-display text-3xl font-semibold leading-snug text-foreground sm:text-4xl" lang="de">
              {sentence.germanSentence}
            </p>
          )}
          <div className="mt-3">
            <RecordingCredit credit={sentence.recordingCredit} />
          </div>
        </div>

        <div className="mt-4">
          <ControlButton
            aria-expanded={showsTranslation}
            icon={<Languages aria-hidden="true" size={16} />}
            keyName={sessionKeys.translation}
            onClick={toggleTranslation}
          >
            {t('translation')}
          </ControlButton>
          {showsTranslation ? <SupportSnippet className="mt-3" support={sentence.translation} /> : null}
        </div>

        {state.notice ? (
          <div className="mt-5">
            {/* Another notice of the same kind is announced too. */}
            <FormAlert key={`${state.notice}-${state.failed}`} testId="shadowing-notice">
              {t(`notices.${state.notice}`)}
            </FormAlert>
          </div>
        ) : null}

        {finished && rate ? (
          <div aria-labelledby="shadowing-rating" className="mt-5 flex flex-wrap items-center gap-2" role="group">
            <p className="mr-1 text-sm font-semibold text-foreground" id="shadowing-rating">
              {t('rating')}
            </p>
            {shadowingRatings.map((value) => (
              <ControlButton key={value} onClick={() => rate(value)} pressed={rating === value}>
                {t(`ratings.${value}`)}
              </ControlButton>
            ))}
          </div>
        ) : null}

        <div aria-label={t('controls')} className="mt-6 flex flex-wrap gap-2 border-t border-border pt-5" role="group">
          <ControlButton
            icon={state.phase === 'blocked' ? <Play aria-hidden="true" size={16} /> : <RotateCcw aria-hidden="true" size={16} />}
            keyName={sessionKeys.replay}
            onClick={() => send({ type: 'replay' })}
            variant={state.phase === 'blocked' ? 'primary' : 'secondary'}
          >
            {state.phase === 'blocked' ? t('play') : t('replay')}
          </ControlButton>
          <ControlButton
            icon={<Repeat1 aria-hidden="true" size={16} />}
            keyName={sessionKeys.loop}
            onClick={() => send({ type: 'toggle-loop' })}
            pressed={state.loop}
          >
            {t('loop')}
          </ControlButton>
          <ControlButton icon={<SkipForward aria-hidden="true" size={16} />} keyName={sessionKeys.skip} onClick={() => send({ type: 'skip' })}>
            {t('skip')}
          </ControlButton>
          {/* Not `disabled`, which would take the focus away from it at every sentence. */}
          <ControlButton
            aria-disabled={!canGoOn(state)}
            icon={<ChevronRight aria-hidden="true" size={16} />}
            keyName={sessionKeys.next}
            onClick={() => send({ type: 'next' })}
            variant="primary"
          >
            {finished ? (last ? t('finish') : t('nextSentence')) : t('next')}
          </ControlButton>
        </div>

        <div className="mt-4 flex flex-wrap gap-x-8 gap-y-4">
          <div aria-labelledby="shadowing-speed" className="flex flex-wrap items-center gap-2" role="group">
            <p className="mr-1 text-sm font-semibold text-foreground" id="shadowing-speed">
              {t('speed')}
            </p>
            {shadowingSpeeds.map((speed, index) => (
              <ControlButton
                key={speed}
                keyName={sessionKeys.speeds[index]}
                onClick={() => send({ speed, type: 'set-speed' })}
                pressed={state.speed === speed}
              >
                {t('speedOption', { speed })}
              </ControlButton>
            ))}
          </div>
          <div aria-labelledby="shadowing-attempt" className="flex flex-wrap items-center gap-2" role="group">
            <p className="mr-1 text-sm font-semibold text-foreground" id="shadowing-attempt">
              {t('attempt')}
            </p>
            <ControlButton
              aria-disabled={recording && state.phase !== 'recording'}
              icon={state.phase === 'recording' ? <Square aria-hidden="true" size={16} /> : <Mic aria-hidden="true" size={16} />}
              keyName={sessionKeys.record}
              onClick={record}
              variant={state.phase === 'recording' ? 'danger' : 'secondary'}
            >
              {state.phase === 'recording' ? t('stop') : t('record')}
            </ControlButton>
            {state.hasAttempt ? (
              <ControlButton
                aria-disabled={recording}
                icon={<Users aria-hidden="true" size={16} />}
                onClick={() => send({ type: 'compare' })}
              >
                {t('compare')}
              </ControlButton>
            ) : null}
          </div>
        </div>
        {children}
      </Card>
    </section>
  )
}

function StepLabel({ children, number }: { children: ReactNode; number: number }) {
  const format = useFormatter()
  return (
    <>
      {format.number(number)}. {children}
    </>
  )
}

/** A control of the session, with its shortcut on it. */
function ControlButton({
  children,
  icon,
  keyName,
  pressed: isPressed,
  variant = 'secondary',
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'className' | 'size'> & { icon?: ReactNode; keyName?: string; pressed?: boolean }) {
  return (
    <Button
      {...props}
      aria-keyshortcuts={keyName}
      aria-pressed={isPressed}
      className="min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      size="sm"
      variant={isPressed ? 'primary' : variant}
    >
      {icon}
      {children}
      {keyName ? (
        <kbd aria-hidden="true" className="rounded border border-current/30 px-1.5 font-mono text-xs opacity-70">
          {keyName}
        </kbd>
      ) : null}
    </Button>
  )
}

/** What could not be saved of the sentences shadowed. */
function SavingNotices({ kept }: { kept: ReturnType<typeof useKeptSentences> }) {
  const t = useTranslations('Shadowing')
  if (kept.signedOut) {
    return (
      <div className="mt-5 space-y-2">
        <FormAlert testId="shadowing-signed-out">{t('signedOut')}</FormAlert>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={kept.retry} size="sm" variant="secondary">
            {t('tryAgain')}
          </Button>
          <SignInInNewTab />
        </div>
      </div>
    )
  }
  if (kept.unsaved === 0) return null
  return (
    <div className="mt-5 space-y-2">
      <FormAlert testId="shadowing-unsaved">{t('saveFailed', { count: kept.unsaved })}</FormAlert>
      <Button onClick={kept.retry} size="sm" variant="secondary">
        {t('tryAgain')}
      </Button>
    </div>
  )
}

function Summary({
  children,
  goOn,
  loading,
  more,
  signedIn,
  state,
}: {
  children: ReactNode
  goOn: () => void
  loading: Loading
  more: boolean
  signedIn: boolean
  state: ShadowingState
}) {
  const t = useTranslations('Shadowing')
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => heading.current?.focus(), [])

  return (
    <Card className="p-6 sm:p-8" data-testid="shadowing-summary">
      <h2
        className="font-display text-3xl font-semibold tracking-tight text-foreground focus-visible:outline-none"
        ref={heading}
        tabIndex={-1}
      >
        {t('summaryTitle')}
      </h2>
      <p className="mt-3 text-lg text-foreground">{t('summaryShadowed', { shadowed: state.shadowed.length, total: state.total })}</p>
      {state.failed > 0 ? <p className="mt-2 text-muted">{t('summaryFailed', { count: state.failed })}</p> : null}
      {more ? null : <p className="mt-2 text-muted">{t('noMore')}</p>}
      {loading === 'failed' ? (
        <div className="mt-4">
          <FormAlert testId="shadowing-more-failed">{t('moreFailed')}</FormAlert>
        </div>
      ) : loading === 'signed-out' ? (
        <div className="mt-4 space-y-2">
          <FormAlert testId="shadowing-more-signed-out">{t('moreSignedOut')}</FormAlert>
          <SignInInNewTab />
        </div>
      ) : null}
      {children}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {more ? (
          <Button aria-disabled={loading === 'loading'} onClick={loading === 'loading' ? undefined : goOn}>
            {loading === 'loading' ? t('loadingMore') : t('continue')}
          </Button>
        ) : null}
        {signedIn ? (
          <Link className={buttonStyles({ variant: 'secondary' })} href="/progress">
            {t('progressLink')}
          </Link>
        ) : null}
      </div>
    </Card>
  )
}
