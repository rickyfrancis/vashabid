'use server'

import { getSession } from '@/features/auth/session.server'
import { actingUser, getLearnerState } from '@/features/learning/learner-state.server'
import { parseSentenceRef } from './choice'
import type { ShadowingRating } from './ratings'
import { getShadowingSentences, shadowingService } from './shadowing.server'
import type { KeepOutcome, ShadowingSentences } from './types'

/** The sentences a request may name as seen; the latest count. */
const SEEN_LIMIT = 1000

/**
 * Keeps that the learner has shadowed a sentence today, and how they found
 * it if they said so before it was kept; answers the record to rate. The learner comes from the session and the day from the server; the
 * browser names the sentence. No page is revalidated: the session runs in the
 * browser, and the progress view reads the records when it is opened.
 */
export async function keepShadowedSentence(input: { rating: null | ShadowingRating; ref: string }): Promise<KeepOutcome> {
  try {
    const session = await getSession()
    const { rating, ref } = input
    return await shadowingService().keep({ rating, ref }, session ? actingUser(session) : null, new Date())
  } catch (error) {
    console.error('Could not keep a shadowed sentence', error)
    return 'error'
  }
}

/** Rates what `keepShadowedSentence` kept. The browser names the record, never a day. */
export async function rateShadowedSentence(input: { rating: ShadowingRating; record: number }): Promise<KeepOutcome> {
  try {
    const session = await getSession()
    const { rating, record } = input
    return await shadowingService().rate({ rating, record }, session ? actingUser(session) : null)
  } catch (error) {
    console.error('Could not rate a shadowed sentence', error)
    return 'error'
  }
}

/** The next sentences, when the learner goes on after a session; null when they could not be read. */
export async function moreShadowingSentences(seen: string[]): Promise<null | ShadowingSentences> {
  if (!Array.isArray(seen) || !seen.every((ref) => parseSentenceRef(ref))) return null
  try {
    await getLearnerState()
    return await getShadowingSentences({ seen: seen.slice(-SEEN_LIMIT) })
  } catch (error) {
    console.error('Could not read more sentences to shadow', error)
    return null
  }
}
