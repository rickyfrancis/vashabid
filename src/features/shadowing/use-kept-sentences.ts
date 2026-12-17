'use client'

import { useState } from 'react'

import { isSessionEnded } from '@/lib/private-installation/session-ended'
import type { SentenceRef } from './choice'
import type { ShadowingRating } from './ratings'
import { keepShadowedSentence, rateShadowedSentence } from './shadowing-actions'

/** A sentence on its way to the server. */
interface Kept {
  /** The request under way; the next one for the sentence waits for it. */
  last: Promise<void>
  /** The last rating the learner gave. */
  rating: null | ShadowingRating
  /** The record the server made of it, which ratings go to; null until it has answered. */
  record: null | number
}

/**
 * Sends the server what the learner has shadowed, with the ratings they give.
 * One request at a time for each sentence: a rating goes to the record its
 * completion made, whatever day it is by then, so it waits for that. Only
 * when there is none, because the save failed, is the sentence kept with its
 * rating. What could not be saved, also because the session has ended, stays
 * in `unsaved` until a retry saves it.
 */
export function useKeptSentences() {
  const [sentences] = useState(() => new Map<SentenceRef, Kept>())
  const [ratings, setRatings] = useState<Partial<Record<SentenceRef, ShadowingRating>>>({})
  const [signedOut, setSignedOut] = useState(false)
  const [unsaved, setUnsaved] = useState<SentenceRef[]>([])

  const send = async (ref: SentenceRef, kept: Kept) => {
    const { rating, record } = kept
    // Kept meanwhile, and not rated: there is nothing left to send.
    if (record !== null && rating === null) return
    const request = record !== null && rating !== null ? rateShadowedSentence({ rating, record }) : keepShadowedSentence({ rating, ref })
    const outcome = await request.catch((error: unknown) => (isSessionEnded(error) ? ('visitor' as const) : ('error' as const)))
    if (typeof outcome === 'object') kept.record = outcome.record
    setSignedOut(outcome === 'visitor')
    setUnsaved((current) => [...current.filter((other) => other !== ref), ...(typeof outcome === 'string' ? [ref] : [])])
  }

  const save = (ref: SentenceRef, rating: null | ShadowingRating = null) => {
    const before = sentences.get(ref)
    const kept = before ?? { last: Promise.resolve(), rating: null, record: null }
    sentences.set(ref, kept)
    kept.rating = rating ?? kept.rating
    kept.last = before ? before.last.then(() => send(ref, kept)) : send(ref, kept)
  }

  return {
    keep: (ref: SentenceRef) => save(ref),
    rate: (ref: SentenceRef, rating: ShadowingRating) => {
      setRatings((current) => ({ ...current, [ref]: rating }))
      save(ref, rating)
    },
    ratings,
    retry: () => unsaved.forEach((ref) => save(ref)),
    signedOut,
    unsaved: unsaved.length,
  }
}
