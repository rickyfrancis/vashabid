'use client'

import { ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCallback, useRef, useState } from 'react'

import { buttonStyles } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { Link } from '@/features/i18n/navigation'
import { recordExerciseResult } from '@/features/learning/grammar-path-actions'
import type { ExerciseResult } from './grading'
import { reportedResultOf } from './reported-result'

type SaveOutcome = 'error' | 'kept' | 'visitor'

/** An answer to keep, with when it was given: the server keeps the newest by that, not by when it arrives. */
interface GivenResult {
  answeredAt: string
  result: ExerciseResult
}

async function save({ answeredAt, result }: GivenResult): Promise<SaveOutcome> {
  try {
    return await recordExerciseResult(reportedResultOf(result, answeredAt))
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
    setUnsaved((current) => {
      const next = new Map(current)
      if (outcome === 'kept') next.delete(given.result.exerciseId)
      else next.set(given.result.exerciseId, given)
      return next
    })
    if (outcome === 'visitor') setSignedOut(true)
    else if (outcome === 'kept') setSignedOut(false)
  }, [])

  const keep = useCallback(
    async (result: ExerciseResult) => {
      const given = { answeredAt: new Date().toISOString(), result }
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

  return { keep, saveAgain, saving, signedOut, unsaved: unsaved.size }
}

/** "Your last answer wasn't saved", with Save again; a learner whose session ended is asked to sign in first. */
export function UnsavedResults({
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
  if (count === 0) return null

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
        {signedOut ? (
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
        ) : null}
      </div>
    </div>
  )
}
