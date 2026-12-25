import type { PhotoRefusal, PhotoResult } from '../types'
import { MAX_PHOTO_BYTES } from './limits'
import { examPath } from '@/features/exams/paths'

/** Why a photo was not taken. `lost-connection` and the like: it can be sent again. */
export type PhotoSendFailure = 'lost-connection' | 'send-failed' | 'signed-out' | 'still-sending' | 'too-many' | PhotoRefusal

/** A phone with a poor connection takes a while for a few megabytes. */
const PATIENCE_MS = 5 * 60 * 1000

/** Sends a photo of a page of a letter written by hand. `take` names it: sent again after a lost answer, the server keeps it once. */
export async function sendPhoto({ letter, locale, photo, take }: { letter: number; locale: string; photo: Blob; take: string }): Promise<Extract<PhotoResult, { kind: 'added' }> | PhotoSendFailure> {
  if (photo.size > MAX_PHOTO_BYTES) return 'too-large'
  if (photo.size === 0) return 'not-a-photo'
  const facts = new URLSearchParams({ letter: String(letter), size: String(photo.size), take })
  let response: Response
  let result: null | PhotoResult | { kind: 'refused'; reason: 'failed' | 'incomplete' | 'still-sending' | 'too-many' }
  try {
    response = await fetch(`/${locale}${examPath('dtz-b1', 'practise', 'writing', 'photos')}?${facts}`, {
      body: photo,
      headers: { 'Content-Type': 'application/octet-stream' },
      method: 'POST',
      // Where only members see the site, whoever is signed out is sent to the sign-in page.
      redirect: 'manual',
      signal: AbortSignal.timeout(PATIENCE_MS),
    })
    result = await response.json().catch(() => null)
  } catch {
    return 'lost-connection'
  }
  if (result?.kind === 'added') return result
  if (response.type === 'opaqueredirect' || response.status === 404) return 'signed-out'
  if (result?.kind !== 'refused') return response.status === 413 ? 'too-large' : 'send-failed'
  if (result.reason === 'incomplete') return 'lost-connection'
  return result.reason === 'failed' ? 'send-failed' : result.reason
}
