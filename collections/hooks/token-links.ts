import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

import {
  formLookupOf,
  iPlusOneScores,
  linkSentence,
  searchKeysOfSentence,
  type FormLookup,
  type LinkableWord,
  type LinkedToken,
} from '../../src/features/token-links'
import { isWorterImport } from '../../src/lib/worter-import/context'
import { valueFromUpdate } from './content'

/** What the token linker reads of a stored word. */
const linkableWordFields = {
  adjective: { comparative: true, declension: true, superlative: true },
  batch: true,
  formsSeen: true,
  headword: true,
  lemma: true,
  noun: { cases: true, genitive: true },
  pluralForm: true,
  rank: true,
  verb: { conjugation: true, partizip2: true, praeteritum: true, present3sg: true, separablePrefix: true },
  wordType: true,
} as const

/**
 * The form lookup over what Vashabid stores: every word the search index
 * (#29) finds for the sentence's words, by stored id, archived and
 * unpublished ones too, as prepare links to every Wörter word. A token keeps
 * its word when that word leaves the public pages, so "hide vulgar and
 * offensive words" still reads its labels; whether it is a link on a page is
 * `SentenceWordRepository`'s decision. Two queries, one array each (a
 * `where` over both arrays joins their tables).
 */
export async function storedFormLookup(req: PayloadRequest, sentence: string): Promise<FormLookup<number>> {
  const keys = searchKeysOfSentence(sentence)
  if (keys.length === 0) return formLookupOf([])
  const wordsByKey = (path: string) =>
    req.payload.find({
      collection: 'words',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      select: linkableWordFields,
      where: { [path]: { in: keys } },
    })
  const results = await Promise.all([wordsByKey('searchIndex.headwords.key'), wordsByKey('searchIndex.forms.key')])
  const words = new Map<number, LinkableWord<number>>()
  for (const { docs } of results) {
    for (const doc of docs as unknown as (LinkableWord<number> & { id: number })[]) {
      words.set(doc.id, { ...doc, ref: doc.id })
    }
  }
  return formLookupOf(words.values())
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
