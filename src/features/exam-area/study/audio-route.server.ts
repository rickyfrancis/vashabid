import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { featureSession } from '@/features/account-features/require-feature.server'
import { studyLetter, type StudyLetter } from '@/features/exam/study'
import { kindOf } from '@/lib/error-kind'
import { examAudioFolder } from '@/lib/exam-audio/load-audio'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { plainNotFound } from '@/lib/private-hosts'

const sentenceOf = ({ closing, greeting, opening, sections, signOff }: StudyLetter, id: string) =>
  [greeting, ...opening, ...sections.flatMap(({ a2, sentences }) => [...sentences, ...a2]), ...closing, signOff].find((sentence) => sentence.id === id)

const headers = { 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Type': 'audio/mpeg' }

/** The part of the sound a `Range` header asks for, in one piece; the whole of it without one that can be read. */
function answerWith(sound: Buffer, range: null | string): Response {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? '') ?? []
  // No range, or one that runs backwards, which is none (RFC 9110): the whole file.
  if ((!from && !to) || (from && to && Number(to) < Number(from))) return new Response(new Uint8Array(sound), { headers })
  // `-3` is the last three bytes.
  const start = from ? Number(from) : Math.max(0, sound.length - Number(to))
  const end = from && to ? Math.min(Number(to), sound.length - 1) : sound.length - 1
  if (start > end) return new Response(null, { headers: { ...headers, 'Content-Range': `bytes */${sound.length}` }, status: 416 })
  return new Response(new Uint8Array(sound.subarray(start, end + 1)), { headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${sound.length}` }, status: 206 })
}

/**
 * The sound of a sentence of a published study letter. Unlike a listening task's recording it may be played as often as
 * the learner likes, so an `<audio>` element asks for it by address.
 */
export async function studySentenceSound(request: Request, key: string, id: string): Promise<Response> {
  try {
    const { session } = await featureSession('exam')
    if (!session) return plainNotFound()
    const letter = await studyLetter(await getPayloadClient(), key)
    const name = letter && sentenceOf(letter, id)?.audio
    const sound = name ? await readFile(path.join(examAudioFolder(), path.basename(name))).catch(() => null) : null
    if (!sound) return plainNotFound()
    return answerWith(sound, request.headers.get('range'))
  } catch (error) {
    console.error(`The recording of a study letter could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}
