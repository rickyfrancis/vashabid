import 'server-only'

import { featureSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { plainNotFound } from '@/lib/private-hosts'
import { privateJson } from '@/lib/private-json'
import type { AttemptReply } from '../item-tasks/types'
import { isFetchOfThePage } from '../listening/routes.server'
import { mockServiceFor } from './service'

/** More than the answers of a whole section and the word that a recording began. */
const MAX_BODY_BYTES = 32_768
const isNumber = (value: string) => /^[1-9]\d{0,9}$/.test(value)

/**
 * What the page of an open section sends (#151): `answers` by their number, `played` with the task whose recording
 * begins, `choose` with the letter task of Schreiben, and `end` to end the section. A route and not a server action, as for reading: the page can give up a request
 * that hangs. Ending is answered with `result` and nothing more: the page then reads what follows. The log gets only the
 * kind of an error, which would hold the answers.
 */
export async function answerMock(request: Request, mock: string): Promise<Response> {
  try {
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
    if (typeof sent !== 'object' || sent === null || !isNumber(mock)) return privateJson(null, 400)
    const { answers, choose, end, played, section } = sent as { answers?: unknown; choose?: unknown; end?: unknown; played?: unknown; section?: unknown }

    const id = Number(mock)
    const now = new Date()
    const service = mockServiceFor(session.user)
    if (played !== undefined) await service.played(id, played, now)
    // Schreiben: task A or B.
    if (choose !== undefined) {
      await service.chooseLetter(id, choose, now)
      return privateJson({ kind: 'chosen' })
    }
    if (end !== true) return privateJson((await service.save(id, section, answers, now)) satisfies AttemptReply<never>)
    await service.endSection(id, section, answers, now)
    return privateJson({ kind: 'result', result: null } satisfies AttemptReply<null>)
  } catch (error) {
    console.error(`Answers of a mock exam could not be kept (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}

/** A recording of the open Hören, whole, to the page's own `fetch` only, until it has begun to play. */
export async function mockRecording(request: Request, mock: string, task: string): Promise<Response> {
  try {
    if (!isFetchOfThePage(request) || !isNumber(mock) || !isNumber(task)) return plainNotFound()
    const { session } = await featureSession('exam')
    if (!session) return plainNotFound()
    const sound = await mockServiceFor(session.user).recording(Number(mock), Number(task), new Date())
    if (!sound) return plainNotFound()
    return new Response(new Uint8Array(sound), { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'audio/mpeg' } })
  } catch (error) {
    console.error(`A recording of a mock exam could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}
