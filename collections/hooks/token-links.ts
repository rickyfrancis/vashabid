import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

import {
  iPlusOneScores,
  linkSentence,
  searchKeysOfSentence,
  type FormLookup,
  type LinkedToken,
} from '../../src/features/token-links'
import { storedFormLookupForKeys } from '../../src/features/token-links/stored-form-lookup'
import { isWorterImport } from '../../src/lib/worter-import/context'
import { valueFromUpdate } from './content'

/**
 * The form lookup over what Vashabid stores, for one sentence: every word the
 * search index (#29) finds for its words. A token keeps its word when that
 * word leaves the public pages, so "hide vulgar and offensive words" still
 * reads its labels; whether it is a link on a page is
 * `SentenceWordRepository`'s decision.
 */
export async function storedFormLookup(req: PayloadRequest, sentence: string): Promise<FormLookup<number>> {
  return storedFormLookupForKeys(req.payload, searchKeysOfSentence(sentence), req)
}

function relationshipID(value: unknown): null | number {
  const id = value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : value
  return typeof id === 'number' ? id : null
}

/**
 * The i+1 scores of a linked sentence. A word's example scores its other
 * words (the word itself excluded). A grammar topic's example (#31) has no
 * own word, so every linked word counts: its figure is all the words'
 * highest batch, as Wörter gives it, with no "other words" figure.
 */
function scoresOf(tokens: LinkedToken<number>[], word: null | number) {
  const scores = iPlusOneScores(tokens, word)
  if (word !== null) return scores
  return { allWordsMaxBatch: scores.otherWordsMaxBatch, otherWordsMaxBatch: null, unknownWords: scores.unknownWords }
}

/** A field a score depends on, compared by value: a relationship by its id. */
function scoredValue(value: unknown): unknown {
  return value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : (value ?? null)
}

/** What a relink needs to score a sentence: its tokens and the document's values after the save. */
type SentenceScorer = (tokens: LinkedToken<number>[], valueOf: (field: string) => unknown) => object

/**
 * A save hook that relinks a sentence and rescores it when the sentence, or
 * a field its scores depend on (`scoredBy`), changed, from the words Vashabid
 * stores. A save that leaves them alone keeps the links and Wörter's figures;
 * the Wörter import writes its own (prepared from Wörter's tables). Examples
 * and reading sentences (#34) share it; each scores its own figures.
 */
export function createRelinkHook({
  score,
  scoredBy,
}: {
  score: SentenceScorer
  scoredBy: readonly string[]
}): CollectionBeforeChangeHook {
  return async ({ data, operation, originalDoc, req }) => {
    if (isWorterImport(req.context)) return data
    const stored = originalDoc ?? {}
    const valueOf = (field: string) => valueFromUpdate(data, stored, field)
    const sentence = valueOf('germanSentence')
    const changed =
      operation === 'create' ||
      !originalDoc ||
      sentence !== stored.germanSentence ||
      scoredBy.some((field) => scoredValue(valueOf(field)) !== scoredValue(stored[field]))
    if (!changed || typeof sentence !== 'string') return data

    const tokens = linkSentence(sentence, await storedFormLookup(req, sentence))
    return {
      ...data,
      scores: score(tokens, valueOf),
      tokenLinks: tokens.map((token) => ({ end: token.end, start: token.start, word: token.word?.ref ?? null })),
    }
  }
}

/**
 * An editor's save relinks an example and recomputes its i+1 scores when the
 * sentence (or the word it shows) changed.
 */
export const relinkExample = createRelinkHook({
  score: (tokens, valueOf) => scoresOf(tokens, relationshipID(valueOf('word'))),
  scoredBy: ['word'],
})
