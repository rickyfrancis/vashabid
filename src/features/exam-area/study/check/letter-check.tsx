'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { Button, Notice } from '@/components/ds'
import { useArrival } from '../../speaking/use-arrival'
import { ConsentQuestion } from '../../writing/consent-question'
import { countWords, MIN_WORDS } from '../../writing/letter'
import { newWindow as newName } from '../../writing/letter-backup'
import { problemOf, RequestProblem, type Problem } from '../../writing/request-problem'
import type { GradingFailure } from '../../writing/states'
import { CheckedLetter, EarlierAttempts } from './checked-letter'
import { checkAgain, checkLetter, readChecks } from './requests'
import type { AttemptView, CheckResult, CheckView } from './types'

/** How often the page asks for a check that is on its way. */
const ASK_EVERY = 4_000

const isWaiting = (attempt: AttemptView | undefined) => attempt?.state === 'waiting' || attempt?.state === 'running'

/** What the page says of a failure: several of them mean the same to a learner. */
const reasonOf = (failure: GradingFailure) => {
  switch (failure) {
    case 'account-limit':
    case 'no-consent':
    case 'not-allowed':
    case 'not-available':
    case 'refused':
    case 'site-limit':
      return failure
    case 'busy':
    case 'timeout':
      return 'busy'
    default:
      return 'failed'
  }
}

/**
 * The letter of the Write mode, checked by AI as a teacher would (#264): the button, the wait, and the corrected letter.
 * The server has the checks; the text itself stays the page's. `onEdit` goes back to that text, `onAnew` to an empty
 * one; both get the text that was checked.
 */
export function LetterCheck({ account, letterKey, onAnew, onEdit, text }: {
  account: number
  letterKey: string
  onAnew: (checked: string) => void
  onEdit: (checked: string) => void
  text: string
}) {
  const t = useTranslations('ExamStudy.check')
  const [view, setView] = useState<CheckView | null>(null)
  const [problem, setProblem] = useState<null | Problem>(null)
  const [reads, setReads] = useState(0)
  const [busy, setBusy] = useState(false)
  const [asks, setAsks] = useState(false)
  /** What came of the button, for the text it was pressed for. */
  const [said, setSaid] = useState<null | { kind: Exclude<CheckResult, 'sent'>; text: string }>(null)
  /** The result came while the learner was writing: it is announced, and the focus stays where they write. */
  const [ready, setReady] = useState(false)
  /** The check this page has waited for: its result gets the focus when it is there. */
  const [awaited, setAwaited] = useState<null | number>(null)
  // The same text sent again, after its answer got lost, is the same attempt.
  const take = useRef<{ name: string; text: string } | null>(null)

  const latest = view?.attempts[0]
  const waits = isWaiting(latest)
  if (latest && waits && awaited !== latest.id) setAwaited(latest.id)

  useEffect(() => {
    let isHere = true
    readChecks(account, letterKey).then(
      (now) => {
        if (!isHere) return
        setView(now)
        // No such study letter any more: nothing can be checked, and the page says that something went wrong.
        setProblem(now ? null : 'failed')
      },
      (error: unknown) => void (isHere && setProblem(problemOf(error))),
    )
    return () => void (isHere = false)
  }, [account, letterKey, reads])

  useEffect(() => {
    if (!waits) return
    let isHere = true
    let timer: ReturnType<typeof setTimeout>
    const ask = async () => {
      // A page nobody looks at asks when somebody does again.
      if (document.visibilityState === 'visible') {
        try {
          const now = await readChecks(account, letterKey)
          if (!isHere) return
          setProblem(null)
          if (now && !isWaiting(now.attempts[0])) {
            if (document.activeElement instanceof HTMLTextAreaElement) {
              setAwaited(null)
              setReady(true)
            }
            // "Wait for it" is over.
            setSaid(null)
          }
          if (now) setView(now)
        } catch (error) {
          if (isHere) setProblem(problemOf(error))
        }
      }
      if (isHere) timer = setTimeout(ask, ASK_EVERY)
    }
    timer = setTimeout(ask, ASK_EVERY)
    return () => {
      isHere = false
      clearTimeout(timer)
    }
  }, [account, letterKey, waits])

  async function act(work: () => Promise<void>) {
    setBusy(true)
    setProblem(null)
    setSaid(null)
    setReady(false)
    try {
      await work()
    } catch (error) {
      setProblem(problemOf(error))
    } finally {
      setBusy(false)
    }
  }
  const send = () =>
    act(async () => {
      if (take.current?.text !== text) take.current = { name: newName(), text }
      const { kind, view: now } = await checkLetter(account, letterKey, text, take.current.name)
      // It has arrived: what is sent next is another attempt.
      take.current = null
      if (now) setView(now)
      if (kind === 'sent' && now) setAwaited(now.attempts[0]?.id ?? null)
      setAsks(false)
      setSaid(kind === 'sent' ? null : { kind, text })
    })
  const again = (attempt: number) =>
    act(async () => {
      const now = await checkAgain(account, letterKey, attempt)
      if (now) setView(now)
    })

  if (!view) {
    return problem ? (
      <div className="study-check">
        <RequestProblem problem={problem} />
        <Button onClick={() => setReads((times) => times + 1)} variant="secondary">{t('tryAgain')}</Button>
      </div>
    ) : <p className="ds-t-meta" role="status">{t('loading')}</p>
  }

  const { attempts, offer } = view
  const says = said?.text === text ? t(`said.${said.kind}`, { words: MIN_WORDS }) : waits ? t('waitingShort') : ready ? t('ready') : null
  const tooShort = countWords(text) < MIN_WORDS
  const checked = attempts.filter(({ grade }) => grade)
  // The result stays while the learner writes the next version, also while that one is being checked.
  const shown = checked[0]
  return (
    <div className="study-check">
      {offer.kind === 'unavailable' ? <Notice live={false} tone="info">{t('unavailable')}</Notice> : (
        <>
          <p className="ds-t-meta">{t('intro')}</p>
          <div className="study-mode-actions">
            <Button
              disabled={tooShort || waits}
              loading={busy}
              loadingLabel={t('sending')}
              onClick={() => (offer.kind === 'ask' ? setAsks(true) : void send())}
            >
              {t('button')}
            </Button>
          </div>
          {tooShort ? <p className="ds-t-meta">{t('tooShort', { words: MIN_WORDS })}</p> : null}
        </>
      )}
      <p aria-live="polite" className="study-mode-said" role="status">{says}</p>
      {problem ? <RequestProblem problem={problem} /> : null}
      {asks && offer.kind === 'ask' ? (
        <ConsentQuestion
          account={account}
          arrives
          onAgreed={async () => {
            setView((now) => now && { ...now, offer: { ...offer, kind: 'agreed' } })
            await send()
          }}
          onDecline={() => setAsks(false)}
          provider={offer.provider}
        />
      ) : null}
      {waits ? <Notice live={false} title={t('waitingTitle')} tone="info">{t('waiting')}</Notice> : null}
      {latest?.state === 'failed' ? (
        <NotChecked
          arrives={awaited === latest.id}
          failure={latest.failure ?? 'failed'}
          key={latest.id}
          onAgain={offer.kind === 'agreed' ? () => again(latest.id) : undefined}
          pending={busy}
        />
      ) : null}
      {shown ? <CheckedLetter arrives={awaited === shown.id} attempt={shown} before={checked[1]} key={shown.id} onAnew={onAnew} onEdit={onEdit} /> : null}
      {checked.length > 1 ? <EarlierAttempts attempts={checked.slice(1)} /> : null}
    </div>
  )
}

/** Why a letter was not checked, and the way to try it once more. */
function NotChecked({ arrives, failure, onAgain, pending }: { arrives: boolean; failure: GradingFailure; onAgain?: () => void; pending: boolean }) {
  const t = useTranslations('ExamStudy.check')
  const heading = useArrival<HTMLHeadingElement>(arrives)
  return (
    <section className="study-mode-block">
      <h3 className="ds-t-section" ref={heading} tabIndex={-1}>{t('failedTitle')}</h3>
      <p>{t(`failure.${reasonOf(failure)}`)}</p>
      {onAgain ? <div className="study-mode-actions"><Button loading={pending} onClick={onAgain} variant="secondary">{t('again')}</Button></div> : null}
    </section>
  )
}
