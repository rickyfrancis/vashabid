import type { Endpoint } from 'payload'

import type { InvitationStatus } from '../../src/features/account-links/types'
import { getActivePayloadUser } from '../../src/lib/payload/access/values'
import { isSignupOpen } from '../../src/lib/private-installation'

const codes: Record<InvitationStatus, number> = { failed: 502, 'no-email': 503, 'not-open': 409, sent: 200 }

/** `POST /api/users/:id/invitation`: an admin sends the invitation of an account again (#130), and hears what came of it. */
export const invitationEndpoint: Endpoint = {
  handler: async (req) => {
    if (getActivePayloadUser(req.user)?.role !== 'admin') return Response.json({ status: 'forbidden' }, { status: 403 })
    if (isSignupOpen()) return Response.json({ status: 'not-found' }, { status: 404 })

    const { AccountLinkService } = await import('../../src/features/account-links/service')
    const status = await new AccountLinkService().inviteAgain(Number(req.routeParams?.id))
    return Response.json({ status }, { status: codes[status] })
  },
  method: 'post',
  path: '/:id/invitation',
}
