'use client'

import { X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { nextPlacementQuestion } from './actions'
import { MAX_PLACEMENT_QUESTIONS } from './placement-test'
import type { GivenAnswer, PlacementTestState } from './types'

/** What was asked of the server last, kept so a failed request can be sent again. */
interface Request {
  answers: GivenAnswer[]
  stopped: boolean
}

const fromTheStart: Request = { answers: [], stopped: false }

/** What the dialog shows: the server's answer, or that the session ended on a site for members only. */
type Shown = PlacementTestState | { kind: 'signed-out' }

/**
 * The placement test (#56) as a dialog over the form it belongs to, so every
 * entry already made there stays. It sits inside that form: its buttons submit
 * nothing and it has no named fields. The answers live here, and only here.
 */
export function PlacementTest({
  batchKind,
  onAccept,
}: {
  batchKind: 'current' | 'starting'
  onAccept: (batch: number) => void
}) {
  const t = useTranslations('PlacementTest')
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [request, setRequest] = useState(fromTheStart)
  const [pending, setPending] = useState(false)
  const [shown, setShown] = useState<Shown | null>(null)

  // Each new question or result takes the focus, so it is read out and the options come next.
  useEffect(() => {
    if (shown) heading.current?.focus()
  }, [shown])

  async function send(next: Request) {
    if (pending) return
    setPending(true)
    setRequest(next)
    let result: Shown
    try {
      result = await nextPlacementQuestion(next)
    } catch (error) {
      result = { kind: isSessionEnded(error) ? 'signed-out' : 'error' }
    }
    setShown(result)
    setPending(false)
  }

  function open() {
    dialog.current?.showModal()
    if (shown?.kind === 'question' || shown?.kind === 'error' || shown?.kind === 'signed-out') {
      heading.current?.focus()
      return
    }
    setShown(null)
    void send(fromTheStart)
  }

  function answer(wordId: number, choice: string | null) {
    void send({ answers: [...request.answers, { choice, wordId }], stopped: false })
  }

  function accept(batch: number) {
    dialog.current?.close()
    onAccept(batch)
  }

  const headingStyle =
    'font-display text-2xl font-semibold tracking-tight text-foreground outline-none'

  return (
    <>
      <Button data-testid="placement-test-open" onClick={open} size="sm" variant="secondary">
        {t('open')}
      </Button>

      <dialog
        aria-busy={pending}
        aria-labelledby={titleId}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/50 sm:p-6"
        data-testid="placement-test"
        ref={dialog}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-muted" id={titleId}>
            {t('title')}
          </h2>
          <Button
            aria-label={t('close')}
            className="-me-2"
            onClick={() => dialog.current?.close()}
            size="sm"
            variant="ghost"
          >
            <X aria-hidden="true" size={18} />
          </Button>
        </div>

        {shown === null ? (
          <p className="mt-4 text-sm text-muted" role="status">
            {t('loading')}
          </p>
        ) : null}

        {shown?.kind === 'question' ? (
          <>
            {shown.number === 1 ? (
              <p className="mt-2 text-sm leading-6 text-muted">{t('intro')}</p>
            ) : null}
            <p className="mt-4 text-sm text-muted" data-testid="placement-test-progress">
              {t('progress', { max: MAX_PLACEMENT_QUESTIONS, number: shown.number })}
            </p>
            <h3 className="mt-1 outline-none" ref={heading} tabIndex={-1}>
              <span className="block text-sm font-semibold text-foreground">{t('ask')}</span>{' '}
              <span
                className="mt-2 block font-display text-3xl font-semibold tracking-tight break-words text-foreground"
                data-testid="placement-test-headword"
                lang="de"
              >
                {shown.question.headword}
              </span>
            </h3>
            <ul className="mt-5 grid gap-2" data-testid="placement-test-options">
              {shown.question.options.map((option) => (
                <li key={option}>
                  <Button
                    aria-disabled={pending}
                    className="w-full justify-start py-2 text-start"
                    lang="en"
                    onClick={() => answer(shown.question.wordId, option)}
                    variant="secondary"
                  >
                    {option}
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                aria-disabled={pending}
                data-testid="placement-test-unknown"
                onClick={() => answer(shown.question.wordId, null)}
                variant="secondary"
              >
                {t('dontKnow')}
              </Button>
              <Button
                aria-disabled={pending}
                data-testid="placement-test-stop"
                onClick={() => void send({ ...request, stopped: true })}
                variant="ghost"
              >
                {t('stop')}
              </Button>
            </div>
          </>
        ) : null}

        {shown?.kind === 'suggestion' ? (
          <>
            <h3
              className={`mt-4 ${headingStyle}`}
              data-testid="placement-test-suggestion"
              ref={heading}
              tabIndex={-1}
            >
              {t('suggestion', { batch: shown.batch })}
            </h3>
            <p className="mt-2 text-sm leading-6 text-foreground" data-testid="placement-test-words-before">
              {t('wordsBefore', { count: shown.wordsBefore })}
              {batchKind === 'starting' && shown.wordsBefore > 0 ? <> {t('becomeKnown')}</> : null}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button data-testid="placement-test-accept" onClick={() => accept(shown.batch)}>
                {t('accept', { batch: shown.batch })}
              </Button>
              <Button onClick={() => void send(fromTheStart)} variant="ghost">
                {t('again')}
              </Button>
            </div>
          </>
        ) : null}

        {shown?.kind === 'error' || shown?.kind === 'invalid' || shown?.kind === 'signed-out' ? (
          <>
            <p className="mt-4 text-sm leading-6 text-foreground" role="alert">
              {t(shown.kind === 'error' ? 'error' : shown.kind === 'signed-out' ? 'signedOut' : 'invalid')}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button autoFocus onClick={() => void send(shown.kind === 'invalid' ? fromTheStart : request)}>
                {t(shown.kind === 'invalid' ? 'again' : 'retry')}
              </Button>
              {shown.kind === 'signed-out' ? <SignInInNewTab /> : null}
            </div>
          </>
        ) : null}
      </dialog>
    </>
  )
}
