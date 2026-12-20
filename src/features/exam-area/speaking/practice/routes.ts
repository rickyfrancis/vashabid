import 'server-only'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import type { SessionUser } from '@/features/auth/types'
import { accountMarker } from '@/features/installable-app/account-marker'
import { audioExtensions } from '@/features/voice-samples/audio-type'
import { soundAnswer } from '@/features/voice-samples/audio-route'
import { MAX_SAMPLE_BYTES } from '@/features/voice-samples/steps'
import { plainNotFound } from '@/lib/private-hosts'
import { oncePerProcess, SlidingWindowRateLimiter } from '@/lib/rate-limit'
import { answerPageRequest, badRequest, tooMany } from '../../page-requests'
import { speakingPracticeFor, type SpeakingPracticeService } from './service'
import { recordingKinds } from './states'
import type { RecordRefusal, SpeakingRequest } from './types'

const HOUR_MS = 60 * 60_000
/**
 * Per account and hour (fix 1): far more than anybody practising records, or asks to have written down again; each of
 * them costs the speech service up to a minute.
 */
export const MAX_RECORDINGS_PER_HOUR = 60
export const MAX_TRANSCRIPTIONS_AGAIN_PER_HOUR = 20
const recordingsSent = oncePerProcess('spoken-recordings-per-hour', () => new SlidingWindowRateLimiter({ limit: MAX_RECORDINGS_PER_HOUR, windowMs: HOUR_MS }))
const transcriptionsAgain = oncePerProcess('transcriptions-again-per-hour', () => new SlidingWindowRateLimiter({ limit: MAX_TRANSCRIPTIONS_AGAIN_PER_HOUR, windowMs: HOUR_MS }))

type Answers = {
  [What in SpeakingRequest['what']]: (service: SpeakingPracticeService, asked: Extract<SpeakingRequest, { what: What }>, user: SessionUser) => Promise<unknown>
}

/** What the page of a speaking task can ask for. The service checks everything it gets. */
const answers: Answers = {
  begin: async (service, { mock, task }) => {
    await service.begin(task, { mock })
    return service.open(task, { mock })
  },
  // The service checks each part of it; that it is there at all, here.
  correct: async (service, { sent }) => (typeof sent === 'object' && sent !== null ? service.correct(sent) : badRequest()),
  'grade-again': async (service, { answer, mock, task }) => {
    await service.gradeAgain(answer)
    return service.open(task, { mock })
  },
  /** The grade is not waited for. */
  'hand-in': async (service, { answer, mock, task }) => ({ ...(await service.handIn(answer)), view: await service.open(task, { mock }) }),
  read: (service, { mock, task }) => service.open(task, { mock }),
  'transcribe-again': async (service, { mock, recording, task }, user) => {
    const key = String(user.id)
    const { allowed, place } = transcriptionsAgain.consume(key)
    if (!allowed) return tooMany()
    // Counted only when a failed recording was put back (fix 2).
    if (!(await service.transcribeAgain(recording)) && place !== undefined) transcriptionsAgain.giveBack(key, place)
    return service.open(task, { mock })
  },
}

/** Answers the page of a speaking task (#149): see `answerPageRequest`. */
export const answerSpeakingRequest = (request: Request): Promise<Response> =>
  answerPageRequest(request, { answers, page: 'a speaking page', serviceFor: (user) => speakingPracticeFor(user) })

const PRIVATE = { 'Cache-Control': 'private, no-store' }

/**
 * `still-sending`: another recording of this account is on its way; `incomplete`: not all of it arrived; `too-many`: the
 * account has sent `MAX_RECORDINGS_PER_HOUR` in the last hour.
 */
type Refusal = 'incomplete' | 'other-account' | 'still-sending' | 'too-many' | RecordRefusal
const statusOf: Partial<Record<Refusal, number>> = {
  closed: 409,
  confirmed: 409,
  'not-audio': 415,
  'still-sending': 429,
  'too-large': 413,
  'too-many': 429,
  unavailable: 503,
}
const refuse = (reason: Refusal, status = statusOf[reason] ?? 400) => Response.json({ kind: 'refused', reason }, { headers: PRIVATE, status })

/** The accounts whose recording is being kept, one at a time, as for voice samples. */
const sending = oncePerProcess('spoken-recordings-on-their-way', () => new Set<number>())

const whole = (fact: null | string) => (fact && /^\d{1,9}$/.test(fact) ? Number(fact) : null)
const decimal = (fact: null | string) => (fact && /^\d{1,4}(\.\d{1,3})?$/.test(fact) ? Number(fact) : null)

/** The signed-in learner, if the exam area is theirs. */
async function speaker(): Promise<null | SessionUser> {
  const session = await getSession()
  return session && hasFeature(session.user, 'exam') ? session.user : null
}

/**
 * Takes the recording of one step, or of a better sentence said again: the body is its sound and nothing else, the rest
 * is in the address. Not a server action, which takes 1 MB.
 */
export async function receiveRecording(request: Request): Promise<Response> {
  const user = await speaker()
  if (!user) return plainNotFound()
  // A recording that waited on the device names the account it was made in (#169): kept for that one only.
  const marker = request.headers.get('x-vb-account')
  if (marker && marker !== accountMarker(user.id)) return refuse('other-account', 409)
  // A form on another site can't send this type, and its scripts may not without our leave.
  if (request.headers.get('content-type') !== 'application/octet-stream') return refuse('invalid', 415)

  const facts = new URL(request.url).searchParams
  const size = Number(facts.get('size'))
  if (size > MAX_SAMPLE_BYTES || Number(request.headers.get('content-length')) > MAX_SAMPLE_BYTES) return refuse('too-large')
  const kind = recordingKinds.find((each) => each === facts.get('kind'))
  const [answer, index, seconds] = [whole(facts.get('answer')), whole(facts.get('index')), decimal(facts.get('seconds'))]
  if (!kind || answer === null || index === null || seconds === null) return refuse('invalid')
  const id = Number(user.id)
  if (sending.has(id)) return refuse('still-sending')
  if (!recordingsSent.consume(String(id)).allowed) return refuse('too-many')
  sending.add(id)
  try {
    const bytes = await request.arrayBuffer().then((body) => Buffer.from(body), () => null)
    // Next.js cuts a body above 10 MB, and a connection can break: half a recording is none.
    if (bytes?.length !== size) return refuse('incomplete')
    const result = await speakingPracticeFor(user).record({
      answer,
      bytes,
      index,
      kind,
      seconds,
      take: facts.get('take'),
    })
    if (result.kind === 'refused') return refuse(result.reason)
    return Response.json(result, { headers: PRIVATE, status: 201 })
  } finally {
    sending.delete(id)
  }
}

/** The sound of a recording, only for its learner, until its transcript is confirmed and at most 7 days. */
export async function answerRecordingSound(request: Request, id: string): Promise<Response> {
  const user = await speaker()
  if (!user || !/^[1-9]\d{0,8}$/.test(id)) return plainNotFound()
  const sound = await speakingPracticeFor(user).sound(Number(id))
  if (!sound) return plainNotFound()
  return soundAnswer(request, sound.bytes, { filename: `recording-${id}.${audioExtensions[sound.type]}`, type: sound.type })
}
