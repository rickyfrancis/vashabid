import 'server-only'

import { featureSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { plainNotFound } from '@/lib/private-hosts'
import { privateJson } from '@/lib/private-json'
import type { AttemptReply } from '../item-tasks/types'
import { listeningServiceFor } from './service'
import type { ListeningResult } from './types'

/** More than the answers of any task and the word that the recording began. */
const MAX_BODY_BYTES = 16_384

/**
 * What the page of a listening attempt sends (#146): `answers`, `played` once the recording begins, and `end` to hand in.
 * A route and not a server action, as for reading: the page can give up a request that hangs. The log gets only the
 * kind of an error, which would hold the answers.
 */
export async function answerListening(request: Request, attempt: string): Promise<Response> {
  try {
    return await answer(request, attempt)
  } catch (error) {
    console.error(`Answers to a listening task could not be kept (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}

async function answer(request: Request, attempt: string): Promise<Response> {
  const { refused, session } = await featureSession('exam')
  if (!session) return privateJson({ kind: refused } satisfies AttemptReply<never>, 404)
  // A form on another site can send text, but not this.
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
  const body = await request.text()
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) return privateJson(null, 413)
  let sent: unknown = null
  try {
    sent = JSON.parse(body)
  } catch {
    // Answered below.
  }
  if (typeof sent !== 'object' || sent === null) return privateJson(null, 400)
  const { answers, end, played } = sent as { answers?: unknown; end?: unknown; played?: unknown }

  const id = Number(attempt)
  const now = new Date()
  const service = listeningServiceFor(session.user)
  if (played === true) await service.played(id, now)
  if (end !== true) return privateJson((await service.items.save(id, answers, now)) satisfies AttemptReply<never>)
  const result = (await service.items.finish(id, answers, now)) ? await service.result(id, now) : null
  return privateJson((result ? { kind: 'result', result } : { kind: 'gone' }) satisfies AttemptReply<ListeningResult>)
}

/** The recording of an attempt, whole: the page plays it only once all of it is there. Nobody else gets it. */
/**
 * Whether the browser says the page's own `fetch` asks: not a page opened at the address, nor an `<audio>` that would
 * fetch it in parts. Under exam conditions a page opened at it would be a way to hear it again.
 */
export function isFetchOfThePage(request: Request): boolean {
  const mode = request.headers.get('sec-fetch-mode')
  return (mode === 'cors' || mode === 'same-origin') && request.headers.get('sec-fetch-dest') === 'empty'
}

export async function listeningSound(request: Request, attempt: string): Promise<Response> {
  try {
    if (!isFetchOfThePage(request)) return plainNotFound()
    const { session } = await featureSession('exam')
    if (!session || !/^[1-9]\d{0,9}$/.test(attempt)) return plainNotFound()
    const sound = await listeningServiceFor(session.user).recording(Number(attempt), new Date())
    if (!sound) return plainNotFound()
    return new Response(new Uint8Array(sound), { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'audio/mpeg' } })
  } catch (error) {
    console.error(`The recording of a listening task could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}
