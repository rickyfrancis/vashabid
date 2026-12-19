import 'server-only'

import { kindOf } from '@/lib/error-kind'
import { getPayloadClient } from '@/lib/payload'
import { privateJson } from '@/lib/private-json'
import { setAuthCookie } from './cookies.server'
import { SessionKeeper } from './session-keeper'

export type RenewSessionReply = { kind: 'failed' | 'kept' | 'renewed' }

/**
 * What a signed-in page asks once its token is a day old (#166): the session goes on for 30 days from now, in the
 * cookie it had, with the same flags. JSON only, which a form on another site cannot send; the body is not read.
 */
export async function renewSession(request: Request): Promise<Response> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
  try {
    const renewed = await new SessionKeeper(getPayloadClient).extend(request.headers)
    if (renewed) await setAuthCookie(renewed.token)
    return privateJson({ kind: renewed ? 'renewed' : 'kept' } satisfies RenewSessionReply)
  } catch (error) {
    console.error(`A session could not be renewed (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' } satisfies RenewSessionReply, 500)
  }
}
