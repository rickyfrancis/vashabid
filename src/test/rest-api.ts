import type { Payload } from 'payload'

import { SEED_CONTEXT_FLAG } from '../../collections/hooks/users'

export interface ApiAccount {
  email: string
  id: number
  token: string
}

export interface ApiResponse {
  // Whatever the route answers; each test reads the part it checks.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
  headers: Headers
  status: number
}

/** What a request sends besides its method, its route and its JSON. */
export interface ApiExtras {
  /** A body that is not JSON; its content type goes into `headers`. */
  body?: string
  headers?: Record<string, string>
}

/**
 * The app's REST route file on a test's own Payload, called as a visitor (no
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
        data: { accountStatus: 'active', displayName: name, email, password, role, supportMode: 'en', uiLocale: 'en', startPage: 'home' },
        overrideAccess: true,
      })
      const { token } = await payload.login({ collection: 'users', data: { email, password } })
      return { email, id: Number(user.id), token: token ?? '' }
    },

    async call(
      method: 'DELETE' | 'GET' | 'OPTIONS' | 'PATCH' | 'POST' | 'PUT',
      route: string,
      as: ApiAccount | null,
      data?: unknown,
      extras: ApiExtras = {},
    ): Promise<ApiResponse> {
      const handlers = await import('../../app/(payload)/api/[...slug]/route')
      const [path] = route.split('?')
      const request = new Request(`http://localhost/api/${route}`, {
        body: data === undefined ? extras.body : JSON.stringify(data),
        headers: {
          ...(as ? { Authorization: `JWT ${as.token}` } : {}),
          ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...extras.headers,
        },
        method,
      })
      const response = await handlers[method](request, { params: Promise.resolve({ slug: path.split('/') }) })
      return { body: await response.json().catch(() => null), headers: response.headers, status: response.status }
    },
  }
}
