'use client'

import { Archive } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

import { Button, Card } from '@/components/ui'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { moveRetiredWord, removeRetiredWord } from './retired-words-actions'
import type { RetiredWordView } from './retired-words-service'

type Outcome =
  | { headword: string; kind: 'moved'; successor: string }
  | { headword: string; kind: 'removed' }
  | { kind: 'error' }
  | { kind: 'signed-out' }

const german = (chunks: React.ReactNode) => <span lang="de">{chunks}</span>

/**
 * The review's notice of retired words (#41): words a later Wörter import
 * archived, still in the learner's vocabulary with their cards and review
 * log. Each can be removed, or moved to its successor where one can be told.
 * Both actions are idempotent, so a second click changes nothing.
 */
export function RetiredWordsNotice({ words }: { words: RetiredWordView[] }) {
  const t = useTranslations('RetiredWords')
  const titleID = useId()
  const [done, setDone] = useState<Set<string>>(() => new Set())
  const [pending, setPending] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const left = words.filter((word) => !done.has(String(word.wordId)))
  if (left.length === 0 && outcome === null) return null

  const act = async (word: RetiredWordView, kind: 'move' | 'remove') => {
    setPending(String(word.wordId))
    setOutcome(null)
    try {
      const result = await (kind === 'move' ? moveRetiredWord : removeRetiredWord)({ wordId: word.wordId })
      if (result.status === 'visitor') {
        setOutcome({ kind: 'signed-out' })
        return
      }
      if (result.status === 'error' || result.status === 'no-successor') {
        throw new Error(result.status)
      }
      setDone((current) => new Set(current).add(String(word.wordId)))
      setOutcome(
        kind === 'move' && word.successor
          ? { headword: word.headword, kind: 'moved', successor: word.successor.headword }
          : { headword: word.headword, kind: 'removed' },
      )
    } catch (error) {
      setOutcome({ kind: isSessionEnded(error) ? 'signed-out' : 'error' })
    } finally {
      setPending(null)
    }
  }

  return (
    <Card aria-labelledby={titleID} className="mt-8 p-6 sm:p-8" data-testid="retired-words" role="region">
      <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-foreground" id={titleID}>
        <Archive aria-hidden="true" size={20} />
        {t('title')}
      </h2>
      <p className="mt-3 leading-7 text-muted">{t('intro')}</p>
      {left.length > 0 ? (
        <ul className="mt-4 divide-y divide-border">
          {left.map((word) => (
            <li className="flex flex-wrap items-center gap-3 py-3" key={String(word.wordId)}>
              <strong className="mr-auto text-lg font-semibold text-foreground" lang="de">
                {word.headword}
              </strong>
              <Button
                disabled={pending !== null}
                onClick={() => void act(word, 'remove')}
                size="sm"
                variant="secondary"
              >
                {t('remove')}
              </Button>
              {word.successor ? (
                <Button disabled={pending !== null} onClick={() => void act(word, 'move')} size="sm">
                  {t.rich('move', { de: german, successor: word.successor.headword })}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {outcome?.kind === 'error' ? (
        <p className="mt-4 text-sm font-semibold text-error" role="alert">
          {t('saveError')}
        </p>
      ) : outcome?.kind === 'signed-out' ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold text-error" role="alert">
            {t('signedOut')}
          </p>
          <SignInInNewTab />
        </div>
      ) : outcome ? (
        <p className="mt-4 text-sm font-semibold text-foreground" role="status">
          {outcome.kind === 'moved'
            ? t.rich('moved', { de: german, headword: outcome.headword, successor: outcome.successor })
            : t.rich('removed', { de: german, headword: outcome.headword })}
        </p>
      ) : null}
    </Card>
  )
}
