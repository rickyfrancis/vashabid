import { plainNotFound } from '@/lib/private-hosts'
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

export type UploadAnswer = { reason: 'incomplete' | SendRefusal } | { sample: SentSample }

const PRIVATE = { 'Cache-Control': 'private, no-store' }

const statusOf: Partial<Record<'incomplete' | SendRefusal, number>> = { 'not-audio': 415, 'too-large': 413 }
const refuse = (reason: 'incomplete' | SendRefusal, status = statusOf[reason] ?? 400) =>
  Response.json({ reason } satisfies UploadAnswer, { headers: PRIVATE, status })

/**
 * Takes a recording: the body is its sound and nothing else, the rest is in the address. Not a server action, which
 * takes 1 MB, and not under `/api`, which answers on private hosts only.
 */
export async function receiveSample(request: Request, visitor: null | Visitor, service: VoiceSampleService): Promise<Response> {
  if (!visitor?.mayRecord) return plainNotFound()
  // A form on another site can't send this type, and its scripts may not without our leave.
  if (request.headers.get('content-type') !== 'application/octet-stream') return refuse('invalid', 415)

  const facts = new URL(request.url).searchParams
  const size = Number(facts.get('size'))
  if (size > MAX_SAMPLE_BYTES || Number(request.headers.get('content-length')) > MAX_SAMPLE_BYTES) return refuse('too-large')
  const bytes = await request.arrayBuffer().then((body) => Buffer.from(body), () => null)
  // Next.js cuts a body above 10 MB, and a connection can break: half a recording is none.
  if (bytes?.length !== size) return refuse('incomplete')

  const result = await service.send(visitor.id, {
    agreed: facts.get('agreed') === 'yes',
    bytes,
    seconds: Number(facts.get('seconds') || Number.NaN),
    step: facts.get('step') ?? '',
  })
  if (result.kind === 'refused') return refuse(result.reason)
  return Response.json({ sample: result.sample } satisfies UploadAnswer, { headers: PRIVATE, status: 201 })
}

/**
 * The sound of a sample, or the part of it the browser asks for: Safari plays nothing without. The size of the whole is
 * in `Content-Range`; a `Content-Length` would not arrive, as Next.js takes it off what a route answers.
 */
export async function answerSound(request: Request, id: string, visitor: null | Visitor, service: VoiceSampleService): Promise<Response> {
  if (!visitor || !(visitor.mayRecord || visitor.admin) || !/^[1-9]\d{0,8}$/.test(id)) return plainNotFound()
  const sound = await service.listen(visitor, Number(id))
  if (!sound) return plainNotFound()

  const size = sound.bytes.length
  const headers = {
    ...PRIVATE,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': `attachment; filename="voice-sample-${id}-${sound.step}.${audioExtensions[sound.type]}"`,
    'Content-Type': sound.type,
  }
  const part = partOf(request.headers.get('range'), size)
  if (part === 'none') return new Response(null, { headers: { ...PRIVATE, 'Content-Range': `bytes */${size}` }, status: 416 })

  const { end, start } = part ?? { end: size - 1, start: 0 }
  return new Response(new Uint8Array(sound.bytes.subarray(start, end + 1)), {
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
