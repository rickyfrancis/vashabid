import { addDataAndFileToRequest, type Endpoint } from 'payload'

import { parseEmailSettings } from '../../src/lib/email'
import { resolveClientKey } from '../../src/lib/rate-limit'

const refusal = (message: string, status: number) => Response.json({ errors: [{ message }] }, { status })

/**
 * In place of Payload's own endpoints behind `/admin/forgot` and `/admin/reset` (#107): an editor gets the same link as
 * a learner. Payload's would store the token as it is, take the link's address from the request, answer only once the
 * mail server has, and ask neither for a confirmed address nor for the limits.
 *
 * Payload looks at a collection's own endpoints first.
 */
export const forgottenPasswordEndpoints: Endpoint[] = [
  {
    handler: async (req) => {
      if (!parseEmailSettings()) return refusal('This site sends no email. Ask an admin for a new password.', 503)

      // Loaded here: the service reads the Payload config this file is part of, and scripts run it without Next.js.
      const [{ after }, { AccountLinkService }] = await Promise.all([
        import('next/server'),
        import('../../src/features/account-links/service'),
      ])
      // The admin's form sends form data, others JSON.
      await addDataAndFileToRequest(req)
      const email = typeof req.data?.email === 'string' ? req.data.email : ''
      const visitor = resolveClientKey(req.headers)
      after(() => new AccountLinkService().requestPasswordReset(email, visitor))
      return Response.json({ message: 'Success' })
    },
    method: 'post',
    path: '/forgot-password',
  },
  {
    handler: () => refusal('This link no longer works. Ask for a new one under "Forgot password".', 403),
    method: 'post',
    path: '/reset-password',
  },
]
