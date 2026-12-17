'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'

import { Button, Card, Input, Textarea } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { ActionButton } from './action-button'
import { ConsentQuestion } from './consent-question'
import { countWords, MAX_NOTE_LENGTH, MAX_TEXT_LENGTH, type LetterPlan } from './letter'
import { LetterKeeper } from './letter-keeper'
import { letterPhrases } from './phrases'
import { handInLetter, readWriting, saveLetter, whyRefused } from './requests'
import type { GradingOffer, LetterView, WritingView } from './types'

/** Where a letter is written: as practice with a plan, phrases and a word count, or with only the clock of the exam. */
export function LetterEditor({ children, draft, offer, onAgreed, onView, secondsLeft, task }: {
  children?: ReactNode
  draft: LetterView
  offer: GradingOffer
  onAgreed: () => void
  onView: (view: null | WritingView) => void
  /** Null: without a clock. */
  secondsLeft: null | number
  task: WritingView['task']
}) {
  const t = useTranslations('ExamWriting')
  const [keeper] = useState(
    () =>
      new LetterKeeper(draft, {
        load: async () => {
          const view = await readWriting(task.id)
          return [view?.first, view?.second].find((letter) => letter?.id === draft.id) ?? null
        },
        save: saveLetter,
      }),
  )
  const { letter, status } = useSyncExternalStore(keeper.subscribe, keeper.current, keeper.current)
  const [step, setStep] = useState<'asking' | 'busy' | 'failed' | 'unchanged' | 'writing'>('writing')
  const left = useTimeLeft(secondsLeft)
  const isExam = secondsLeft !== null
  const isOver = left === 0
  const isClosed = status === 'closed'
  const hasNotArrived = status === 'offline' || status === 'signed-out' || status === 'switched-off'
  // Its corrections take the place of the plan.
  const isSecond = Boolean(children)

  useEffect(() => {
    keeper.start()
    return () => keeper.stop()
  }, [keeper])

  async function handIn() {
    setStep('busy')
    try {
      const { kind, view } = await keeper.send((sent) => handInLetter(task.id, sent))
      setStep(kind === 'unchanged' ? 'unchanged' : 'writing')
      // A letter that was handed in elsewhere must not take the place of the text here.
      if (kind === 'handed-in') onView(view)
    } catch (error) {
      // What is wrong with the session or the account stands below the text.
      setStep(whyRefused(error) ? 'writing' : 'failed')
    }
  }

  const changePlan = (plan: Partial<LetterPlan>) => keeper.change({ ...letter, plan: { ...letter.plan, ...plan } })
  const note = (label: string, value: string, change: (value: string) => void, isGerman = false) => (
    <label className="block text-sm font-semibold text-foreground" key={label}>
      <span lang={isGerman ? 'de' : undefined}>{label}</span>
      <Input autoComplete="off" className="mt-1 font-normal" lang="de" maxLength={MAX_NOTE_LENGTH} onChange={(event) => change(event.target.value)} value={value} />
    </label>
  )

  return (
    <div className="space-y-5">
      {isExam ? (
        <div className="sticky top-2 z-20 ml-auto w-fit rounded-xl border border-border-strong bg-surface px-3 py-1 text-3xl font-semibold tabular-nums shadow-sm" role="timer" aria-label={t('write.timeLeft')}>
          {clockOf(left ?? 0)}
        </div>
      ) : isSecond ? null : (
        <Card aria-label={t('plan.title')} className="space-y-4 p-5" role="region">
          <div>
            <h2 className="font-display text-2xl font-semibold text-foreground">{t('plan.title')}</h2>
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
        {isExam ? null : <h2 className="font-display text-2xl font-semibold text-foreground">{t(isSecond ? 'write.titleSecond' : 'write.title')}</h2>}
        {children}
        {isExam ? null : <Phrases />}
        <Textarea
          aria-label={t('write.label')}
          autoCapitalize="sentences"
          autoComplete="off"
          autoCorrect="off"
          className="min-h-80 text-lg leading-8"
          lang="de"
          maxLength={MAX_TEXT_LENGTH}
          onChange={(event) => keeper.change({ ...letter, text: event.target.value })}
          readOnly={isOver || isClosed || step === 'busy'}
          rows={12}
          spellCheck={false}
          value={letter.text}
        />
        {isExam ? null : (
          <p className="flex flex-wrap justify-between gap-x-4 text-sm text-muted">
            <span className="font-semibold text-foreground">{t('wordCount', { count: countWords(letter.text) })}</span>
            <span>{t('write.target')}</span>
          </p>
        )}
        <p className={status === 'saved' || status === 'saving' || status === 'unsaved' ? 'text-sm text-muted' : 'font-semibold text-warning dark:text-accent-300'} role="status">
          {t(`keep.${status}`)}
        </p>
        {status === 'signed-out' ? <SignInInNewTab /> : null}
        {status === 'other-copy' ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => void keeper.keepMine().catch(() => {})} variant="secondary">{t('keep.keepMine')}</Button>
            <Button onClick={() => void keeper.takeOther().catch(() => {})} variant="secondary">{t('keep.takeOther')}</Button>
          </div>
        ) : null}
      </div>

      {isOver ? <p className="font-semibold text-warning dark:text-accent-300" role="alert">{t(hasNotArrived ? 'write.timeUpNotArrived' : 'write.timeUp')}</p> : null}
      {step === 'unchanged' ? <p className="font-semibold text-warning dark:text-accent-300" role="alert">{t('write.unchanged')}</p> : null}
      {step === 'failed' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('write.handInFailed')}</p> : null}

      {isClosed ? (
        <ActionButton onAct={() => readWriting(task.id)} onView={onView}>{t('keep.showHandedIn')}</ActionButton>
      ) : step === 'asking' && offer.kind === 'ask' ? (
        <ConsentQuestion
          onAgreed={async () => {
            onAgreed()
            await handIn()
          }}
          onDecline={handIn}
          provider={offer.provider}
        />
      ) : (
        <Button
          className="w-full"
          disabled={step === 'busy' || status === 'other-copy' || (!isExam && letter.text.trim() === '')}
          onClick={() => (offer.kind === 'ask' ? setStep('asking') : void handIn())}
          size="lg"
        >
          {t(step === 'busy' ? 'write.handingIn' : 'write.handIn')}
        </Button>
      )}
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
function useTimeLeft(seconds: null | number): null | number {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    if (seconds === null) return
    const end = Date.now() + seconds * 1_000
    const timer = setInterval(() => {
      const now = Math.max(0, Math.ceil((end - Date.now()) / 1_000))
      setLeft(now)
      if (now === 0) clearInterval(timer)
    }, 500)
    return () => clearInterval(timer)
  }, [seconds])
  return left
}

/** `1:05`. */
const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
