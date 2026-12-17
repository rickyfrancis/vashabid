'use client'

import { useState } from 'react'

type Action = 'keep' | 'take'

/**
 * "Take Wörter's version" and "keep mine" on an open import conflict, for
 * the incoming values shown (their fingerprint goes with the request). The
 * server checks who asks; a refused action (the conflict closed meanwhile,
 * or an import brought newer values) shows why. Afterwards the page is loaded
 * again, so the form shows the document as it now is.
 */
export function ConflictActionButtons({
  conflictID,
  incomingFingerprint,
  onDone = () => window.location.reload(),
  source,
}: {
  conflictID: number
  incomingFingerprint: string
  onDone?: () => void
  /** What brings the values: Wörter, or the exam bundle. */
  source: string
}) {
  const labels: Record<Action, string> = { keep: 'Keep mine', take: `Take ${source}'s version` }
  const [busy, setBusy] = useState<Action | null>(null)
  const [error, setError] = useState<null | string>(null)

  async function act(action: Action) {
    setBusy(action)
    setError(null)
    try {
      const response = await fetch(`/api/import-conflicts/${conflictID}/${action}`, {
        body: JSON.stringify({ incomingFingerprint }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error ?? 'The action failed; nothing was changed.')
      }
      onDone()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      setBusy(null)
    }
  }

  return (
    <div className="import-conflict__actions">
      {(['take', 'keep'] as const).map((action) => (
        <button
          className={`btn btn--size-small ${action === 'take' ? 'btn--style-primary' : 'btn--style-secondary'}`}
          disabled={busy !== null}
          key={action}
          onClick={() => void act(action)}
          type="button"
        >
          {busy === action ? `${labels[action]}…` : labels[action]}
        </button>
      ))}
      {error ? (
        <p className="import-conflict__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
