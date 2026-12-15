import { REST_DELETE, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import type { Payload } from 'payload'

import { SEED_CONTEXT_FLAG } from '../../collections/hooks/users'

const handlers = { DELETE: REST_DELETE, GET: REST_GET, PATCH: REST_PATCH, POST: REST_POST }

export interface ApiAccount {
  email: string
  id: number
  token: string
}

export interface ApiResponse {
  // Whatever the route answers; each test reads the part it checks.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
  status: number
}

/**
 * The app's REST routes on a test's own Payload, called as a visitor (no
 * account) or as a signed-in account.
 */
export function restApi(payload: Payload) {
  return {
    async account(name: string, role: 'admin' | 'editor' | 'learner'): Promise<ApiAccount> {
      const email = `${name.replaceAll(' ', '-')}@example.com`
      const password = 'a-long-enough-password'
      const user = await payload.create({
        collection: 'users',
        // Without the seed's mark every new account is a learner.
        context: { [SEED_CONTEXT_FLAG]: true },
        data: { accountStatus: 'active', displayName: name, email, password, role, supportMode: 'en', uiLocale: 'en' },
        overrideAccess: true,
      })
      const { token } = await payload.login({ collection: 'users', data: { email, password } })
      return { email, id: Number(user.id), token: token ?? '' }
    },

    async call(method: keyof typeof handlers, route: string, as: ApiAccount | null, data?: unknown): Promise<ApiResponse> {
      const config = (await import('../../payload.config')).default
      const [path] = route.split('?')
      const request = new Request(`http://localhost/api/${route}`, {
        body: data === undefined ? undefined : JSON.stringify(data),
        headers: {
          ...(as ? { Authorization: `JWT ${as.token}` } : {}),
          ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        method,
      })
      const response = await handlers[method](config)(request, { params: Promise.resolve({ slug: path.split('/') }) })
      return { body: await response.json().catch(() => null), status: response.status }
    },
  }
}
