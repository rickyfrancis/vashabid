import { randomBytes } from 'node:crypto'
import type { CollectionAfterChangeHook, CollectionBeforeValidateHook } from 'payload'

import { AccountLinks } from '../../src/features/account-links/links'
import { mayBeInvited } from '../../src/features/account-links/kinds'
import { parseEmailSettings } from '../../src/lib/email'
import { isSignupOpen } from '../../src/lib/private-installation'
import { SEED_CONTEXT_FLAG } from './users'

/** Whether this is an admin making an account for somebody on a site where nobody signs up (#130). */
const isInvitation = (operation: string, context: Record<string, unknown> | undefined) =>
  operation === 'create' && !isSignupOpen() && context?.[SEED_CONTEXT_FLAG] !== true

/**
 * Gives an invited account a password nobody knows, whatever the request says: the person chooses theirs with the
 * link, and using it shows that the address is theirs.
 */
export const keepPasswordUnknown: CollectionBeforeValidateHook = ({ context, data, operation }) =>
  isInvitation(operation, context) ? { ...data, addressConfirmed: false, password: randomBytes(32).toString('base64url') } : data

/** Makes the invitation together with the account, and emails it once the admin has their answer. */
export const sendInvitation: CollectionAfterChangeHook = async ({ context, doc, operation, req }) => {
  if (!isInvitation(operation, context) || !parseEmailSettings() || !mayBeInvited(doc)) return doc

  const { token } = await new AccountLinks(req.payload).issueWithin(req, 'invitation', doc)
  // Loaded here: the service reads the Payload config this file is part of, and scripts run it without Next.js.
  const [{ after }, { AccountLinkService }] = await Promise.all([
    import('next/server'),
    import('../../src/features/account-links/service'),
  ])
  after(() => new AccountLinkService().emailInvitation(doc, token))
  return doc
}
