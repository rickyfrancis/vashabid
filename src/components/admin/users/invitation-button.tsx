'use client'

import { useState } from 'react'

import type { InvitationStatus } from '@/features/account-links/types'

const says: Record<InvitationStatus, string> = {
  failed: 'The mail server did not take the email. Nothing was sent, and an earlier link no longer works.',
  'no-email': 'This site has no email settings. Nothing was sent.',
  'not-open': 'The account is in use already, or suspended. Nothing was sent.',
  sent: 'The invitation is sent. An earlier link no longer works.',
}

/** Sends the invitation of an account again, and says what came of it. The server checks who asks. */
export function InvitationButton({ userId }: { userId: number | string }) {
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState('')

  async function send() {
    setBusy(true)
    setOutcome('')
    try {
      const response = await fetch(`/api/users/${userId}/invitation`, { credentials: 'include', method: 'POST' })
      const { status } = (await response.json()) as { status: InvitationStatus }
      setOutcome(says[status] ?? 'That did not work. Nothing was sent.')
    } catch {
      setOutcome('That did not work. Nothing was sent.')
    }
    setBusy(false)
  }

  return (
    <>
      <button className="btn btn--size-small btn--style-secondary" disabled={busy} onClick={() => void send()} type="button">
        {busy ? 'Sending…' : 'Send the invitation again'}
      </button>
      <p role="status">{outcome}</p>
    </>
  )
}
