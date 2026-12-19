import { renewSession } from '@/features/auth/session-route.server'

/** Renews the session of a signed-in page once its token is a day old (#166). */
export async function POST(request: Request): Promise<Response> {
  return renewSession(request)
}
