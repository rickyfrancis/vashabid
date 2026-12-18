import { plainNotFound } from '@/lib/private-hosts'
import { oncePerProcess } from '@/lib/rate-limit'
import { audioExtensions } from './audio-type'
import type { VoiceSampleService } from './service'
import { MAX_SAMPLE_BYTES } from './steps'
import type { SendRefusal, SentSample } from './types'

/** Who asks; null for a visitor. */
export interface Visitor {
  admin: boolean
  id: number
  /** Whether the page exists for their account. */
  mayRecord: boolean
}

/** `still-sending`: another recording of this account is on its way. `switched-off`: the account has no such page. */
type Refusal = 'incomplete' | 'still-sending' | 'switched-off' | SendRefusal
export type UploadAnswer = { reason: Refusal } | { sample: SentSample }

const PRIVATE = { 'Cache-Control': 'private, no-store' }

const statusOf: Partial<Record<Refusal, number>> = { 'not-audio': 415, 'still-sending': 429, 'switched-off': 404, 'too-large': 413 }
const refuse = (reason: Refusal, status = statusOf[reason] ?? 400) =>
  Response.json({ reason } satisfies UploadAnswer, { headers: PRIVATE, status })

/**
 * The accounts whose recording is being kept, one at a time: it limits the files, rows and work a script can cause. Not
 * the memory, as Next.js has read the body by then.
 */
const sending = oncePerProcess('voice-samples-on-their-way', () => new Set<number>())

/**
 * Takes a recording: the body is its sound and nothing else, the rest is in the address. Not a server action, which
 * takes 1 MB, and not under `/api`, which answers on private hosts only.
 */
export async function receiveSample(request: Request, visitor: null | Visitor, service: VoiceSampleService): Promise<Response> {
  if (!visitor) return plainNotFound()
  if (!visitor.mayRecord) return refuse('switched-off')
  // A form on another site can't send this type, and its scripts may not without our leave.
  if (request.headers.get('content-type') !== 'application/octet-stream') return refuse('invalid', 415)

  const facts = new URL(request.url).searchParams
  const size = Number(facts.get('size'))
  if (size > MAX_SAMPLE_BYTES || Number(request.headers.get('content-length')) > MAX_SAMPLE_BYTES) return refuse('too-large')
  if (sending.has(visitor.id)) return refuse('still-sending')
  sending.add(visitor.id)
  try {
    return await keep(request, visitor.id, size, facts, service)
  } finally {
    sending.delete(visitor.id)
  }
}

async function keep(request: Request, learner: number, size: number, facts: URLSearchParams, service: VoiceSampleService): Promise<Response> {
  const bytes = await request.arrayBuffer().then((body) => Buffer.from(body), () => null)
  // Next.js cuts a body above 10 MB, and a connection can break: half a recording is none.
  if (bytes?.length !== size) return refuse('incomplete')

  const result = await service.send(learner, {
    agreed: facts.get('agreed') === 'yes',
    agreedAt: facts.get('agreedAt'),
    bytes,
    seconds: Number(facts.get('seconds') || Number.NaN),
    step: facts.get('step') ?? '',
  })
  if (result.kind === 'refused') return refuse(result.reason)
  return Response.json({ sample: result.sample } satisfies UploadAnswer, { headers: PRIVATE, status: 201 })
}

/** The sound of a sample, for its learner and for admins: `soundAnswer`. */
export async function answerSound(request: Request, id: string, visitor: null | Visitor, service: VoiceSampleService): Promise<Response> {
  if (!visitor || !(visitor.mayRecord || visitor.admin) || !/^[1-9]\d{0,8}$/.test(id)) return plainNotFound()
  const sound = await service.listen(visitor, Number(id))
  if (!sound) return plainNotFound()

  return soundAnswer(request, sound.bytes, { filename: `voice-sample-${id}-${sound.step}.${audioExtensions[sound.type]}`, type: sound.type })
}

/**
 * A private sound, or the part of it the browser asks for: Safari plays nothing without. The size of the whole is in
 * `Content-Range`; a `Content-Length` would not arrive, as Next.js takes it off what a route answers.
 */
export function soundAnswer(request: Request, bytes: Buffer, { filename, type }: { filename: string; type: string }): Response {
  const size = bytes.length
  const headers = { ...PRIVATE, 'Accept-Ranges': 'bytes', 'Content-Disposition': `attachment; filename="${filename}"`, 'Content-Type': type }
  const part = partOf(request.headers.get('range'), size)
  if (part === 'none') return new Response(null, { headers: { ...PRIVATE, 'Content-Range': `bytes */${size}` }, status: 416 })

  const { end, start } = part ?? { end: size - 1, start: 0 }
  return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
    headers: {
      ...headers,
      ...(part && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
    },
    status: part ? 206 : 200,
  })
}

/** The one part a `Range` header asks for; `none` when it lies outside, null for the whole, also where the header makes no sense. */
function partOf(range: null | string, size: number): { end: number; start: number } | 'none' | null {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? []
  if (!from && !to) return null
  if (!from) return Number(to) === 0 ? 'none' : { end: size - 1, start: Math.max(0, size - Number(to)) }
  const start = Number(from)
  if (to && Number(to) < start) return null
  return start >= size ? 'none' : { end: to ? Math.min(Number(to), size - 1) : size - 1, start }
}
