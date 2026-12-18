import 'server-only'

import { featureSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { plainNotFound } from '@/lib/private-hosts'
import { privateJson } from '@/lib/private-json'
import { isFetchOfThePage } from '../listening/routes.server'
import { dictationServiceFor } from './service'
import type { CheckedSentence } from './types'

/** More than any sentence a learner can write, with its place. */
const MAX_BODY_BYTES = 4096
const isNumber = (value: string) => /^\d{1,9}$/.test(value)

export type CheckReply = { checked: CheckedSentence; kind: 'checked' } | { kind: 'failed' | 'gone' | 'signed-out' | 'switched-off' }

/**
 * Checks what the learner wrote for a sentence, `{ sentence, given }` (#146). JSON only, which no form of another site can
 * send. The log gets only the kind of an error: one of the database would hold what was written.
 */
export async function checkDictationSentence(request: Request, task: string): Promise<Response> {
  try {
    const { refused, session } = await featureSession('exam')
    if (!session) return privateJson({ kind: refused } satisfies CheckReply, 404)
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
    const body = await request.text()
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) return privateJson(null, 413)
    let sent: unknown = null
    try {
      sent = JSON.parse(body)
    } catch {
      // Answered below.
    }
    if (typeof sent !== 'object' || sent === null || !isNumber(task)) return privateJson(null, 400)
    const { given, sentence } = sent as { given?: unknown; sentence?: unknown }
    const checked = await dictationServiceFor(session.user).check(Number(task), sentence, given, new Date())
    return checked ? privateJson({ checked, kind: 'checked' } satisfies CheckReply) : privateJson({ kind: 'gone' } satisfies CheckReply, 404)
  } catch (error) {
    console.error(`A dictation sentence could not be checked (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' } satisfies CheckReply, 500)
  }
}

/** The clip of a sentence, whole. Nobody else gets it, and nobody before the task was checked. */
export async function dictationClip(request: Request, task: string, sentence: string): Promise<Response> {
  try {
    if (!isFetchOfThePage(request)) return plainNotFound()
    const { session } = await featureSession('exam')
    if (!session || !isNumber(task) || !isNumber(sentence)) return plainNotFound()
    const sound = await dictationServiceFor(session.user).clip(Number(task), Number(sentence), new Date())
    if (!sound) return plainNotFound()
    return new Response(new Uint8Array(sound), { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'audio/mpeg' } })
  } catch (error) {
    console.error(`The clip of a dictation sentence could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}
