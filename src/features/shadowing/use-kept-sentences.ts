'use client'

import { useState } from 'react'

import type { SentenceRef } from './choice'
import type { ShadowingRating } from './ratings'
import { keepShadowedSentence } from './shadowing-actions'

type Kept = { rating: null | ShadowingRating; ref: SentenceRef }

/**
 * Sends the server what the learner has shadowed, with the ratings they give.
 * What could not be saved stays in `unsaved` until a retry saves it.
 */
export function useKeptSentences() {
  const [ratings, setRatings] = useState<Partial<Record<SentenceRef, ShadowingRating>>>({})
  const [signedOut, setSignedOut] = useState(false)
  const [unsaved, setUnsaved] = useState<Kept[]>([])

  const keep = async (kept: Kept) => {
    const outcome = await keepShadowedSentence(kept).catch(() => 'error' as const)
    setSignedOut(outcome === 'visitor')
    setUnsaved((current) => {
      const failedBefore = current.find(({ ref }) => ref === kept.ref)
      const others = current.filter(({ ref }) => ref !== kept.ref)
      if (outcome !== 'error') return others
      return [...others, { ...kept, rating: kept.rating ?? failedBefore?.rating ?? null }]
    })
  }

  return {
    keep: (ref: SentenceRef) => void keep({ rating: null, ref }),
    rate: (ref: SentenceRef, rating: ShadowingRating) => {
      setRatings((current) => ({ ...current, [ref]: rating }))
      void keep({ rating, ref })
    },
    ratings,
    retry: () => unsaved.forEach((kept) => void keep(kept)),
    signedOut,
    unsaved: unsaved.length,
  }
}
