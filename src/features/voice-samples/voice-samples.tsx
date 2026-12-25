'use client'

import { Mic, Send, Square } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'

import { Button, Card } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import type { AttemptRecorder } from '@/features/shadowing/attempt-recorder'
import { BrowserRecorder } from '@/features/shadowing/browser-recorder'
import { cn } from '@/lib/cn'
import { deleteVoiceSample } from './actions'
import { germanTexts } from './german-texts'
import { sendRecording, type SendFailure } from './send'
import { MAX_SAMPLE_SECONDS, voiceSampleSteps, type VoiceSampleStep } from './steps'
import type { SentSample } from './types'
import { useOwnPolicy } from './use-own-policy'
import { useRecording, type MicrophoneFailure } from './use-recording'
import { examPath } from '@/features/exams/paths'

/** Sending the same recording again would not help. */
const needsAnother: ReadonlySet<null | string> = new Set<SendFailure>(['not-audio', 'too-large', 'too-long'])

/** What the status says of a recording, by what ended it. */
const readyTexts = { away: 'stoppedAway', limit: 'stoppedAtLimit', stopped: 'recorded' } as const

const neverChanges = () => () => {}
const headingStyles = 'font-display text-2xl font-semibold tracking-tight text-foreground focus-visible:outline-none sm:text-3xl'

const firstOpen = (samples: readonly SentSample[]) => voiceSampleSteps.find((step) => !samples.some((sample) => sample.step === step)) ?? null

interface Progress {
  /**
   * When the learner agreed: null before that, `with-samples` once the server has it with a sample. Then it stands as
   * long as there are samples: deleting the last one withdraws it, also in another tab, which the server tells.
   */
  agreed: null | string
  /** A recording is made, or waits to be sent. */
  busy: boolean
  samples: readonly SentSample[]
  step: null | VoiceSampleStep
}

/** Minutes and seconds, in the digits of the interface language. */
export function useClockTime() {
  const format = useFormatter()
  return (seconds: number) =>
    `${format.number(Math.floor(seconds / 60))}:${format.number(seconds % 60, { minimumIntegerDigits: 2 })}`
}

/**
 * The guided recordings (#133): what happens to them and the agreement, then
 * one step after the other, and thanks. The sent ones are always below, to
 * play, replace and delete; while a recording is made or waits to be sent
 * they are out of the way.
 */
export function VoiceSamples({
  createRecorder = () => new BrowserRecorder(),
  initial,
}: {
  createRecorder?: () => AttemptRecorder
  initial: readonly SentSample[]
}) {
  const t = useTranslations('VoiceSamples')
  const format = useFormatter()
  // One state, changed from what it is then: a sample can be sent or deleted while the other is still under way.
  const [{ agreed, busy, samples, step }, setProgress] = useState<Progress>(() => ({
    // Whoever has sent one has agreed, and has read the rest.
    agreed: initial.length > 0 ? 'with-samples' : null,
    busy: false,
    samples: initial,
    step: firstOpen(initial),
  }))
  const [news, setNews] = useState<NewsText>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useOwnPolicy()

  // What was pressed is gone with the last step: the focus goes to the new one's heading, not to the top of the page.
  // Whoever records, or holds a recording, is asked when they send it.
  const isAgreed = agreed === 'with-samples' ? samples.length > 0 || busy : agreed !== null
  const shown = isAgreed ? (step ?? 'done') : 'agreement'
  const before = useRef(shown)
  useEffect(() => {
    if (before.current !== shown) heading.current?.focus()
    before.current = shown
  }, [shown])

  const goTo = (next: null | VoiceSampleStep) => setProgress((now) => ({ ...now, busy: false, step: next }))
  const onSent = (sample: SentSample) => {
    setNews({ text: t('sent', { number: format.number(voiceSampleSteps.indexOf(sample.step) + 1) }) })
    setProgress((now) => {
      const all = [...now.samples.filter((sent) => sent.step !== sample.step), sample]
      return { agreed: 'with-samples', busy: false, samples: all, step: firstOpen(all) }
    })
  }
  // Whoever is recording meanwhile goes on: the step stays.
  const onDeleted = (sample: SentSample) =>
    setProgress((now) => ({ ...now, samples: now.samples.filter(({ id }) => id !== sample.id), step: now.step ?? sample.step }))

  return (
    <div className="space-y-6">
      <News>{news}</News>
      {!isAgreed ? (
        <Introduction
          begin={() => {
            setNews(null)
            setProgress((now) => ({ ...now, agreed: new Date().toISOString(), step: firstOpen(now.samples) }))
          }}
          heading={heading}
        />
      ) : step ? (
        <RecordStep
          agreedAt={agreed === 'with-samples' ? null : agreed}
          createRecorder={createRecorder}
          heading={heading}
          keepSent={samples.some((sample) => sample.step === step) ? () => goTo(firstOpen(samples)) : null}
          key={step}
          onBusy={(isBusy) => {
            setProgress((now) => ({ ...now, busy: isBusy }))
            if (isBusy) setNews(null)
          }}
          onSent={onSent}
          step={step}
        />
      ) : (
        <Card className="p-5 sm:p-8">
          <h2 className={headingStyles} ref={heading} tabIndex={-1}>
            {t('doneTitle')}
          </h2>
          <p className="mt-3 text-lg leading-8 text-foreground">{t('done')}</p>
        </Card>
      )}
      {samples.length > 0 && !busy ? <SentSamples onDeleted={onDeleted} replace={goTo} samples={samples} tell={setNews} /> : null}
    </div>
  )
}

/**
 * What is left of the page for an account it is switched off for: the samples
 * the learner sent stay theirs to delete, until there are none (#133).
 */
export function KeptSamples({ initial }: { initial: readonly SentSample[] }) {
  const t = useTranslations('VoiceSamples')
  const [samples, setSamples] = useState(initial)
  const [news, setNews] = useState<NewsText>(null)
  const onDeleted = (sample: SentSample) => setSamples((now) => now.filter(({ id }) => id !== sample.id))
  return (
    <div className="space-y-6">
      <p className="mt-3 text-base leading-7 text-muted">
        {t('switchedOff')} {samples.length > 0 ? t('switchedOffKept') : null}
      </p>
      <News>{news}</News>
      {samples.length > 0 ? <SentSamples onDeleted={onDeleted} replace={null} samples={samples} tell={setNews} /> : null}
    </div>
  )
}

/** What became of sending or deleting a sample. It is above the step, as deleting can take until the learner records again. */
type NewsText = null | { failed?: boolean; text: string }

function News({ children: news }: { children: NewsText }) {
  const good = news && !news.failed ? news.text : null
  return (
    <>
      <p className={cn('font-semibold text-brand-800 dark:text-brand-200', !good && 'sr-only')} role="log">
        {good}
      </p>
      {news?.failed ? <FormAlert testId="voice-sample-delete-failed">{news.text}</FormAlert> : null}
    </>
  )
}

function Introduction({ begin, heading }: { begin: () => void; heading: RefObject<HTMLHeadingElement | null> }) {
  const t = useTranslations('VoiceSamples')
  const [agreed, setAgreed] = useState(false)
  const [reminded, setReminded] = useState(false)
  // Before React has taken over the server's page, a click would be lost.
  const answers = useSyncExternalStore(neverChanges, () => true, () => false)

  return (
    <Card className="space-y-8 p-5 sm:p-8">
      <section>
        <h2 className={headingStyles} ref={heading} tabIndex={-1}>
          {t('aboutTitle')}
        </h2>
        <Points>{[t('about.purpose'), t('about.place'), t('about.time')]}</Points>
      </section>
      <section>
        <h2 className={headingStyles}>{t('hintsTitle')}</h2>
        <Points>{[t('hints.room'), t('hints.phone'), t('hints.voice'), t('hints.mistakes'), t('hints.names')]}</Points>
      </section>
      <div className="space-y-4">
        <Agreement agreed={agreed} disabled={!answers} onChange={setAgreed} />
        {reminded && !agreed ? <FormAlert testId="voice-sample-agree">{t('agreeFirst')}</FormAlert> : null}
        <Button className="w-full sm:w-auto" disabled={!answers} onClick={() => (agreed ? begin() : setReminded(true))} size="lg">
          {t('begin')}
        </Button>
      </div>
    </Card>
  )
}

function Agreement({ agreed, disabled, onChange }: { agreed: boolean; disabled?: boolean; onChange: (agreed: boolean) => void }) {
  const t = useTranslations('VoiceSamples')
  return (
    <label className="flex cursor-pointer gap-3 rounded-xl border border-border-strong p-4 leading-7 text-foreground">
      <input
        checked={agreed}
        className="mt-1 size-5 shrink-0 accent-brand-700"
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <span>{t('agree')}</span>
    </label>
  )
}

function Points({ children }: { children: string[] }) {
  return (
    <ul className="mt-4 list-disc space-y-2 pl-5 leading-7 text-foreground">
      {children.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  )
}

/** One recording: its instruction and German text stay in view, the buttons at the bottom of the screen. */
function RecordStep({
  agreedAt,
  createRecorder,
  heading,
  keepSent,
  onBusy,
  onSent,
  step,
}: {
  agreedAt: null | string
  createRecorder: () => AttemptRecorder
  heading: RefObject<HTMLHeadingElement | null>
  /** Goes on without replacing the sample sent for this step; null when there is none. */
  keepSent: (() => void) | null
  /** A recording is made, or waits to be sent. */
  onBusy: (busy: boolean) => void
  onSent: (sample: SentSample) => void
  step: VoiceSampleStep
}) {
  const t = useTranslations('VoiceSamples')
  const format = useFormatter()
  const locale = useLocale()
  const clockTime = useClockTime()
  const [notice, setNotice] = useState<MicrophoneFailure | null | SendFailure>(null)
  const [sending, setSending] = useState(false)
  /** When the learner agreed again, after the agreement had ended. */
  const [agreedAgainAt, setAgreedAgainAt] = useState<null | string>(null)
  const mustAgree = notice === 'not-agreed' && !agreedAgainAt
  const { elapsed, phase, recording, start, stop } = useRecording(createRecorder, setNotice)
  const answers = useSyncExternalStore(neverChanges, () => true, () => false)

  const isBusy = phase !== 'idle' || recording !== null
  const report = useRef(onBusy)
  useEffect(() => void (report.current = onBusy))
  useEffect(() => report.current(isBusy), [isBusy])

  const record = () => {
    setNotice(null)
    start()
  }
  const send = async () => {
    if (!recording || sending) return
    setNotice(null)
    setSending(true)
    const result = await sendRecording({ agreedAt: agreedAgainAt ?? agreedAt, locale, recording: recording.blob, seconds: recording.seconds, step })
    setSending(false)
    if (typeof result === 'string') {
      if (result === 'not-agreed') setAgreedAgainAt(null)
      setNotice(result)
    }
    else onSent(result)
  }

  const status = sending
    ? t('sending')
    : phase !== 'idle'
      ? t(phase)
      : recording
        ? t(readyTexts[recording.ended])
        : null
  const number = voiceSampleSteps.indexOf(step) + 1

  return (
    <Card className="p-5 sm:p-8" data-testid="voice-sample-step">
      <p className="text-sm font-semibold text-muted">
        {t('position', { number: format.number(number), total: format.number(voiceSampleSteps.length) })}
      </p>
      <h2 className={cn(headingStyles, 'mt-1')} ref={heading} tabIndex={-1}>
        {t(`steps.${step}.title`)}
      </h2>
      <p className="mt-3 leading-7 text-foreground">{t(`steps.${step}.instruction`)}</p>
      <GermanText step={step} />

      <div className="sticky bottom-0 -mx-5 -mb-5 mt-6 space-y-4 rounded-b-2xl border-t border-border bg-surface-raised p-5 sm:-mx-8 sm:-mb-8 sm:px-8">
        <p className={cn('font-semibold text-foreground', !status && 'sr-only')} role="status">
          {status}
        </p>
        {phase === 'recording' ? (
          <p className="flex items-center gap-2 font-mono text-xl tabular-nums text-foreground" role="timer">
            <span aria-hidden="true" className="size-3 rounded-full bg-error motion-safe:animate-pulse" />
            {t('time', { limit: clockTime(MAX_SAMPLE_SECONDS), time: clockTime(elapsed) })}
          </p>
        ) : null}
        {recording && phase === 'idle' ? (
          <audio aria-label={t('yourRecording')} className="w-full" controls src={recording.url} />
        ) : null}
        {notice ? <FormAlert testId="voice-sample-notice">{t(`notices.${notice}`)}</FormAlert> : null}
        {notice === 'not-agreed' ? (
          <Agreement agreed={!mustAgree} onChange={(agrees) => setAgreedAgainAt(agrees ? new Date().toISOString() : null)} />
        ) : null}
        <div className="flex flex-col gap-3 sm:flex-row">
          {phase === 'recording' ? (
            <Button onClick={stop} size="lg" variant="danger">
              <Square aria-hidden="true" size={18} />
              {t('stop')}
            </Button>
          ) : (
            <>
              {recording && phase === 'idle' && !needsAnother.has(notice) ? (
                <Button disabled={sending || mustAgree} onClick={send} size="lg">
                  <Send aria-hidden="true" size={18} />
                  {notice ? t('sendAgain') : t('send')}
                </Button>
              ) : null}
              <Button disabled={!answers || sending || phase === 'asking'} onClick={record} size="lg" variant={recording ? 'secondary' : 'primary'}>
                <Mic aria-hidden="true" size={18} />
                {recording ? t('again') : t('start')}
              </Button>
              {keepSent && phase === 'idle' ? (
                <Button disabled={sending} onClick={keepSent} size="lg" variant="ghost">
                  {t('keepSent')}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

function GermanText({ step }: { step: VoiceSampleStep }) {
  const { kind, lines } = germanTexts[step]
  const box = 'mt-5 rounded-xl border border-border bg-surface-muted/60 p-4 sm:p-5'
  if (kind === 'text') {
    return (
      <p className={cn(box, 'text-xl leading-9 text-foreground')} lang="de">
        {lines[0]}
      </p>
    )
  }
  return (
    <ul className={cn(box, 'text-xl font-semibold text-foreground', kind === 'cues' ? 'flex flex-wrap gap-x-6 gap-y-3' : 'space-y-4')}>
      {lines.map((line) => (
        <li key={line} lang="de">
          {line}
        </li>
      ))}
    </ul>
  )
}

/** What the learner has sent, to play, replace and delete. */
function SentSamples({
  onDeleted,
  replace,
  samples,
  tell,
}: {
  onDeleted: (sample: SentSample) => void
  /** Null where nothing can be recorded or played any more. */
  replace: ((step: VoiceSampleStep) => void) | null
  samples: readonly SentSample[]
  /** Says what became of it. The list is away while the learner records, so it can't say it itself. */
  tell: (news: NewsText) => void
}) {
  const t = useTranslations('VoiceSamples')
  const format = useFormatter()
  const locale = useLocale()
  const clockTime = useClockTime()
  const [asked, setAsked] = useState<null | number>(null)
  const [deleting, setDeleting] = useState(false)

  const remove = async (sample: SentSample) => {
    setDeleting(true)
    tell(null)
    const outcome = await deleteVoiceSample(sample.id).catch(() => 'failed' as const)
    setDeleting(false)
    setAsked(null)
    if (outcome === 'failed' || outcome === 'signed-out') return tell({ failed: true, text: t('notices.delete-failed') })
    tell({ text: t(outcome === 'pending' ? 'deletedLater' : 'deleted') })
    onDeleted(sample)
  }

  return (
    <section aria-labelledby="voice-samples-sent" data-testid="voice-samples-sent">
      <Card className="p-5 sm:p-8">
        <h2 className="text-xl font-semibold text-foreground" id="voice-samples-sent">
          {t('sentTitle')}
        </h2>
        <ul className="mt-4 divide-y divide-border">
          {voiceSampleSteps.flatMap((step) => {
            const sample = samples.find((sent) => sent.step === step)
            if (!sample) return []
            const title = t(`steps.${step}.title`)
            return (
              <li className="space-y-3 py-5 first:pt-0 last:pb-0" key={sample.id}>
                <p className="font-semibold text-foreground">{title}</p>
                <p className="text-sm leading-6 text-muted">
                  {t('sentFacts', {
                    date: format.dateTime(new Date(sample.keptUntil), { dateStyle: 'long', timeZone: 'UTC' }),
                    time: clockTime(sample.seconds),
                  })}
                </p>
                {replace ? <SentSound address={`/${locale}${examPath('dtz-b1', 'voice-samples', 'audio', sample.id)}`} label={t('playLabel', { title })} /> : null}
                {asked === sample.id ? (
                  <Choice>
                    <p className="font-semibold text-foreground">{t('deleteQuestion')}</p>
                    <Button disabled={deleting} onClick={() => remove(sample)} variant="danger">
                      {t('deleteYes')}
                    </Button>
                    <Button disabled={deleting} onClick={() => setAsked(null)} variant="secondary">
                      {t('deleteNo')}
                    </Button>
                  </Choice>
                ) : (
                  <Choice>
                    {replace ? (
                      <Button aria-label={t('replaceLabel', { title })} onClick={() => replace(step)} variant="secondary">
                        {t('replace')}
                      </Button>
                    ) : null}
                    <Button aria-label={t('deleteLabel', { title })} onClick={() => setAsked(sample.id)} variant="secondary">
                      {t('delete')}
                    </Button>
                  </Choice>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
    </section>
  )
}

/**
 * Plays a sample from its address. Where the browser can't, it gets the whole
 * file and plays that: phones differ in what they ask of a server.
 */
function SentSound({ address, label }: { address: string; label: string }) {
  const [whole, setWhole] = useState<null | string>(null)
  const asked = useRef(false)
  useEffect(() => () => void (whole && URL.revokeObjectURL(whole)), [whole])

  const loadWhole = async () => {
    if (asked.current) return
    asked.current = true
    const response = await fetch(address).catch(() => null)
    if (response?.ok) setWhole(URL.createObjectURL(await response.blob()))
  }
  return <audio aria-label={label} autoPlay={whole !== null} className="w-full" controls onError={loadWhole} preload="none" src={whole ?? address} />
}

const Choice = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-3">{children}</div>
