'use client'

import { ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCallback, useRef, useState } from 'react'

import { buttonStyles } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { Link } from '@/features/i18n/navigation'
import { recordExerciseResult } from '@/features/learning/grammar-path-actions'
import type { ExerciseResult } from './grading'
import { newAttemptId, reportedResultOf } from './reported-result'

type SaveOutcome = 'error' | 'invalid' | 'kept' | 'visitor'

/** An answer to keep, with the attempt id made when it was checked: every save of it sends the same id. */
interface GivenResult {
  attemptId: string
  result: ExerciseResult
}

async function save({ attemptId, result }: GivenResult): Promise<SaveOutcome> {
  try {
    return await recordExerciseResult(reportedResultOf(result, attemptId))
  } catch {
    return 'error'
  }
}

/**
 * Keeps a signed-in learner's exercise results and remembers the ones that
 * did not save (an error, a lost connection, a session that ended): the
 * latest unsaved answer of each exercise, to save again. A newer answer to an
 * exercise replaces an older one that did not save: the older is never sent
 * again.
 */
export function useKeptResults() {
  const [unsaved, setUnsaved] = useState<ReadonlyMap<number, GivenResult>>(() => new Map())
  const [refused, setRefused] = useState<ReadonlySet<number>>(() => new Set())
  const [signedOut, setSignedOut] = useState(false)
  const [saving, setSaving] = useState(false)
  const latest = useRef(new Map<number, GivenResult>())
  const isLatest = (given: GivenResult) => latest.current.get(given.result.exerciseId) === given

  const forget = useCallback((given: GivenResult) => {
    setUnsaved((current) => {
      if (current.get(given.result.exerciseId) !== given) return current
      const next = new Map(current)
      next.delete(given.result.exerciseId)
      return next
    })
  }, [])

  const settle = useCallback((given: GivenResult, outcome: SaveOutcome) => {
    // An older answer settling after a newer one to the same exercise changes nothing.
    if (latest.current.get(given.result.exerciseId) !== given) return
    const id = given.result.exerciseId
    // Only an answer that did not save this time waits to be saved again; a refused one is final.
    setUnsaved((current) => {
      const next = new Map(current)
      if (outcome === 'kept' || outcome === 'invalid') next.delete(id)
      else next.set(id, given)
      return next
    })
    setRefused((current) => {
      if ((outcome === 'invalid') === current.has(id)) return current
      const next = new Set(current)
      if (outcome === 'invalid') next.add(id)
      else next.delete(id)
      return next
    })
    if (outcome === 'visitor') setSignedOut(true)
    else if (outcome === 'kept') setSignedOut(false)
  }, [])

  const keep = useCallback(
    async (result: ExerciseResult) => {
      const given = { attemptId: newAttemptId(), result }
      latest.current.set(result.exerciseId, given)
      settle(given, await save(given))
    },
    [settle],
  )

  const saveAgain = useCallback(async () => {
    setSaving(true)
    for (const given of unsaved.values()) {
      // A newer answer to the same exercise has been given since: this one is never sent again.
      if (!isLatest(given)) forget(given)
      else settle(given, await save(given))
    }
    setSaving(false)
  }, [forget, settle, unsaved])

  return { keep, refused: refused.size, saveAgain, saving, signedOut, unsaved: unsaved.size }
}

/** Sign in, in a new tab, so what is on the page stays to be saved again. */
export function SignInToSave() {
  const t = useTranslations('GrammarPath')
  return (
    <Link
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200"
      href="/login"
      rel="noopener"
      target="_blank"
    >
      {t('signInToSave')}
      <ExternalLink aria-hidden="true" size={14} />
      <span className="sr-only"> {t('opensInNewTab')}</span>
    </Link>
  )
}

/**
 * "Your last answer wasn't saved", with Save again; a learner whose session
 * ended is asked to sign in first. Answers the server refused for good are
 * said apart, without Save again.
 */
export function UnsavedResults({
  count,
  onSaveAgain,
  refused,
  saving,
  signedOut,
}: {
  count: number
  onSaveAgain: () => void
  refused: number
  saving: boolean
  signedOut: boolean
}) {
  const t = useTranslations('GrammarPath')

  return (
    <>
      {refused > 0 ? (
        <div className="mt-4" data-testid="exercise-results-refused">
          <FormAlert testId="exercise-results-refused-alert">{t('resultsRefused', { count: refused })}</FormAlert>
        </div>
      ) : null}
      {count > 0 ? <Unsaved count={count} onSaveAgain={onSaveAgain} saving={saving} signedOut={signedOut} /> : null}
    </>
  )
}

function Unsaved({
  count,
  onSaveAgain,
  saving,
  signedOut,
}: {
  count: number
  onSaveAgain: () => void
  saving: boolean
  signedOut: boolean
}) {
  const t = useTranslations('GrammarPath')

  return (
    <div className="mt-4 space-y-3" data-testid="exercise-results-unsaved">
      <FormAlert testId="exercise-results-unsaved-alert">
        {signedOut ? t('resultsSignedOut', { count }) : t('resultsNotSaved', { count })}
      </FormAlert>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className={buttonStyles({ size: 'sm', variant: 'secondary' })}
          disabled={saving}
          onClick={onSaveAgain}
          type="button"
        >
          {saving ? t('savingAgain') : t('saveAgain')}
        </button>
        {signedOut ? <SignInToSave /> : null}
      </div>
    </div>
  )
}
