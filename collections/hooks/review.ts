import { ValidationError, type CollectionBeforeChangeHook, type CollectionBeforeValidateHook } from 'payload'

import { getActivePayloadUser } from '../../src/lib/payload/access/values'

/**
 * Forces a new review card or review log entry to belong to whoever makes
 * the request, as `forceVocabularyOwner` does for the vocabulary. Admins may
 * file one for someone else.
 */
export const forceReviewOwner: CollectionBeforeValidateHook = ({ data, operation, req }) => {
  if (operation !== 'create') return data

  const user = getActivePayloadUser(req.user)

  if (!user) return data
  if (user.role === 'admin' && (data ?? {}).learner) return data

  return { ...(data ?? {}), learner: user.id }
}

const idOf = (value: unknown) =>
  value && typeof value === 'object' && 'id' in value ? (value as { id: unknown }).id : value

/**
 * A review log entry belongs to its learner's own card. Without this check a
 * learner could log answers against another learner's card and, through the
 * unique card + review number index, block that learner's real answers.
 */
export const requireOwnCard: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create') return data

  const cardId = idOf(data.card)
  const card =
    cardId === undefined || cardId === null
      ? null
      : await req.payload.findByID({
          collection: 'review-cards',
          depth: 0,
          disableErrors: true,
          id: cardId as number,
          overrideAccess: true,
          req,
          select: { adjective: true, learner: true, mistake: { source: true }, noun: true, pattern: true, phrase: true, question: true, word: true },
        })

  if (!card || String(idOf(card.learner)) !== String(idOf(data.learner))) {
    throw new ValidationError({
      collection: 'review-logs',
      errors: [{ message: "A review log entry must be for the learner's own card.", path: 'card' }],
      req,
    })
  }

  // What was asked is the card's, never the caller's: its word, or on a pattern card (#94) its pattern, noun and adjective (#95),
  // on a phrase card its phrase and on a mistake card its correction (#147), on a question card its question (#152).
  return {
    ...data,
    adjective: idOf(card.adjective) ?? null,
    mistake: card.mistake?.source ?? null,
    phrase: idOf(card.phrase) ?? null,
    noun: idOf(card.noun) ?? null,
    pattern: card.pattern ?? null,
    question: idOf(card.question) ?? null,
    word: idOf(card.word) ?? null,
  }
}
