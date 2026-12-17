import type { Payload } from 'payload'

import { mayBeInvited } from '@/features/account-links/kinds'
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

  const { docs } = await payload.find({
    collection: 'account-links',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: {
      and: [{ user: { equals: id } }, { kind: { equals: 'invitation' } }, { expiresAt: { greater_than: new Date().toISOString() } }],
    },
  })
  return (
    <Frame>
      <p>{docs[0] ? `Sent. The link works until ${when(docs[0].expiresAt)}, once.` : 'No invitation is open: none was sent, or its 7 days are over.'}</p>
      <InvitationButton userId={id} />
    </Frame>
  )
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
