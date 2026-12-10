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

async function save(result: ExerciseResult): Promise<SaveOutcome> {
  try {
    return await recordExerciseResult(reportedResultOf(result))
  } catch {
    return 'error'
  }
}

/**
 * Keeps a signed-in learner's exercise results and remembers the ones that
 * did not save (an error, a lost connection, a session that ended): the
 * latest unsaved answer of each exercise, to save again. A newer answer to an
 * exercise that saves replaces an older one that did not.
 */
export function useKeptResults() {
  const [unsaved, setUnsaved] = useState<ReadonlyMap<number, ExerciseResult>>(() => new Map())
  const [signedOut, setSignedOut] = useState(false)
  const [saving, setSaving] = useState(false)
  const latest = useRef(new Map<number, ExerciseResult>())

  const settle = useCallback((result: ExerciseResult, outcome: SaveOutcome) => {
    // An older answer settling after a newer one to the same exercise changes nothing.
    if (latest.current.get(result.exerciseId) !== result) return
    setUnsaved((current) => {
      const next = new Map(current)
      if (outcome === 'kept') next.delete(result.exerciseId)
      else next.set(result.exerciseId, result)
      return next
    })
    if (outcome === 'visitor') setSignedOut(true)
    else if (outcome === 'kept') setSignedOut(false)
  }, [])

  const keep = useCallback(
    async (result: ExerciseResult) => {
      latest.current.set(result.exerciseId, result)
      settle(result, await save(result))
    },
    [settle],
  )

  const saveAgain = useCallback(async () => {
    setSaving(true)
    for (const result of unsaved.values()) settle(result, await save(result))
    setSaving(false)
  }, [settle, unsaved])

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
