import type { Payload } from 'payload'

import { mayBeInvited } from '@/features/account-links/kinds'
import { AccountLinks } from '@/features/account-links/links'
import type { InvitationState } from '@/features/account-links/types'
import { parseEmailSettings } from '@/lib/email'
import { getActivePayloadUser } from '@/lib/payload/access/values'
import { isSignupOpen } from '@/lib/private-installation'
import type { User } from '@payload-types'
import { InvitationButton } from './invitation-button'
import { UnknownPassword } from './unknown-password'

const BY_HAND = 'Save the account, then set a password with "Change Password" and hand it over.'

/**
 * The invitation of an account, for admins of a site where nobody signs up (#130): in place of the password while the
 * account is made, and later, until the person has used it, how it stands and a button to send it again.
 */
export async function InvitationField({
  data,
  id,
  payload,
  user,
}: {
  data?: Partial<User>
  id?: null | number | string
  payload: Payload
  user: unknown
}) {
  if (isSignupOpen() || getActivePayloadUser(user)?.role !== 'admin') return null
  const sendsEmail = parseEmailSettings() !== null

  if (id === undefined || id === null) {
    return (
      <Frame creating>
        <p>
          {sendsEmail
            ? 'You set no password. When you save, the person gets an email with a link to choose their password. It works once, for 7 days, and is in the interface language you pick here.'
            : `You set no password. This site has no email settings, so nothing will be sent. ${BY_HAND}`}
        </p>
        <UnknownPassword />
      </Frame>
    )
  }

  if (!mayBeInvited({ accountStatus: data?.accountStatus ?? 'suspended', addressConfirmed: data?.addressConfirmed })) return null
  if (!sendsEmail) {
    return (
      <Frame>
        <p>This site has no email settings, so no invitation was sent. Set a password with &quot;Change Password&quot; and hand it over.</p>
      </Frame>
    )
  }

  const invitation = await new AccountLinks(payload).invitationOf(Number(id))
  return (
    <Frame>
      <p>{invitation.kind === 'sent' ? `Sent. The link works until ${when(invitation.until)}, once.` : says[invitation.kind]}</p>
      <p>
        Sending it again makes a new link. Whoever reads the mailbox of {data?.email ?? 'this account'} can set a new password with it and
        gets the account, also when the account is in use already.
      </p>
      <InvitationButton userId={id} />
    </Frame>
  )
}

const says: Record<Exclude<InvitationState['kind'], 'sent'>, string> = {
  interrupted: 'The app stopped before the email was confirmed as sent, so the person may not have it. Send it again.',
  none: 'No invitation is open.',
  over: 'No invitation is open: the 7 days are over.',
  refused: 'Nothing was sent: the mail server did not take the email.',
  sending: 'The invitation is being sent. Reload this page to see whether it went out.',
}

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function Frame({ children, creating = false }: { children: React.ReactNode; creating?: boolean }) {
  return (
    <section aria-label="Invitation" className={`invitation${creating ? ' invitation--creating' : ''}`}>
      <strong>Invitation</strong>
      {children}
    </section>
  )
}
