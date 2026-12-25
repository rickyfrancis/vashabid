import 'server-only'

import { examSession } from '@/features/account-features/require-feature.server'
import { kindOf } from '@/lib/error-kind'
import { plainNotFound } from '@/lib/private-hosts'
import { privateJson } from '@/lib/private-json'
import { tickFinished } from '../auto-tick.server'
import type { AttemptReply } from '../item-tasks/types'
import { lidServiceFor, type LidTestView } from './service'
import type { CheckedQuestion } from './types'
import { examPath } from '@/features/exams/paths'

/** More than the answers of a whole test. */
const MAX_BODY_BYTES = 16_384

export type FinishedLidTest = Extract<LidTestView, { kind: 'finished' }>

/** What the page of a card or a quiz is told: the check, whether a rating is kept, or why nothing is done (`during-test`: a test runs). */
export type LidAnswerReply =
  | { kind: 'checked'; checked: CheckedQuestion }
  | { kind: 'during-test' | 'failed' | 'gone' | 'signed-out' | 'switched-off' }
  | { kind: 'rated'; result: 'already-recorded' | 'recorded' }

/**
 * JSON only, which a form on another site cannot send, and not much of it. Null with the answer to give instead.
 */
async function readJson(request: Request): Promise<{ refusal: Response } | { sent: Record<string, unknown> }> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return { refusal: privateJson(null, 415) }
  const body = await request.text()
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) return { refusal: privateJson(null, 413) }
  let sent: unknown = null
  try {
    sent = JSON.parse(body)
  } catch {
    // Answered below.
  }
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return { refusal: privateJson(null, 400) }
  return { sent: sent as Record<string, unknown> }
}

/**
 * What the page of a test "Leben in Deutschland" sends (#152): `answers`, and `end` to hand in. A route, as for the
 * reading tasks: the page can give up a request that hangs. The log gets only the kind of an error, which would hold
 * the answers.
 */
export async function answerLidTest(request: Request, attempt: string): Promise<Response> {
  try {
    const { refused, session } = await examSession('lid')
    if (!session) return privateJson({ kind: refused } satisfies AttemptReply<never>, 404)
    const read = await readJson(request)
    if ('refusal' in read) return read.refusal
    const { answers, end } = read.sent

    const id = Number(attempt)
    const now = new Date()
    const service = lidServiceFor(session.user)
    if (end !== true) return privateJson((await service.saveTest(id, answers, now)) satisfies AttemptReply<never>)
    // Handed in here, or already: from another window, or by the end of the time.
    const handedIn = await service.finishTest(id, answers, now)
    const result = await service.test(id, now)
    // Only the hand-in that happens here ticks the plan, before the time ran out and with an answer (#170).
    if (handedIn && result?.kind === 'finished' && !result.timeUp && result.checked.some(({ given }) => given !== null)) await tickFinished(session.user, { href: examPath('lid'), kind: 'lid' }, now)
    return privateJson((result?.kind === 'finished' ? { kind: 'result', result } : { kind: 'gone' }) satisfies AttemptReply<FinishedLidTest>)
  } catch (error) {
    console.error(`Answers to a test "Leben in Deutschland" could not be kept (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}

/**
 * Checks an answer to a question card or a quiz question (#152), and keeps the rating of a card. Nothing of a quiz is
 * kept. `{ card, given }` checks a card; with `rating` and `reps` it is rated; `{ question, given }` checks a question.
 */
export async function answerLidQuestion(request: Request): Promise<Response> {
  try {
    const { refused, session } = await examSession('lid')
    if (!session) return privateJson({ kind: refused } satisfies LidAnswerReply, 404)
    const read = await readJson(request)
    if ('refusal' in read) return read.refusal
    const { card, given, question, rating, reps } = read.sent
    const service = lidServiceFor(session.user)

    if (card !== undefined && rating !== undefined) {
      if ((await service.openTest(new Date())) !== null) return privateJson({ kind: 'during-test' } satisfies LidAnswerReply)
      const result = await service.rateCard(card, given, rating, reps, new Date())
      return privateJson((result === 'refused' ? { kind: 'gone' } : { kind: 'rated', result }) satisfies LidAnswerReply)
    }
    const now = new Date()
    const checked = card !== undefined ? await service.checkCard(card, given, now) : await service.checkQuestion(question, given, now)
    if (checked === 'during-test') return privateJson({ kind: 'during-test' } satisfies LidAnswerReply)
    return privateJson((checked ? { checked, kind: 'checked' } : { kind: 'gone' }) satisfies LidAnswerReply)
  } catch (error) {
    console.error(`An answer to a question "Leben in Deutschland" could not be checked (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' } satisfies LidAnswerReply, 500)
  }
}

/** The picture of a catalogue question, for a learner with "Leben in Deutschland" only: the catalogue is not the site's to give away. */
export async function lidPicture(question: string): Promise<Response> {
  try {
    const { session } = await examSession('lid')
    if (!session || !/^[1-9]\d{0,9}$/.test(question)) return plainNotFound()
    const picture = await lidServiceFor(session.user).picture(Number(question))
    if (!picture) return plainNotFound()
    return new Response(new Uint8Array(picture.bytes), {
      headers: { 'Cache-Control': 'private, no-store', 'Content-Type': picture.type, 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) {
    console.error(`The picture of a question "Leben in Deutschland" could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}
