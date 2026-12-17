import 'server-only'

import { linkSentence, searchKeysOfSentence } from '@/features/token-links'
import { storedFormLookupForKeys } from '@/features/token-links/stored-form-lookup'
import { findStoredSentenceWords, SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { getPayloadClient } from '@/lib/payload/getPayload'

export interface WordSpan {
  end: number
  headword: string
  slug: string
  start: number
}

/** The sentences of a text with where each begins. The token linker reads one at a time. */
const sentencesOf = (text: string) => [...text.matchAll(/[^.!?\n]+(?:[.!?]+(?!\s)[^.!?\n]+)*[.!?]*/gu)].map((match) => ({ start: match.index, text: match[0] }))

/** The words of each text that have a word page, found as in the site's own sentences (#24). */
export async function wordsOfTexts(texts: readonly string[], payload = getPayloadClient): Promise<WordSpan[][]> {
  const sentences = texts.map(sentencesOf)
  const keys = [...new Set(sentences.flat().flatMap(({ text }) => searchKeysOfSentence(text)))]
  const lookup = await storedFormLookupForKeys(await payload(), keys)
  const linked = sentences.map((ofText) =>
    ofText.flatMap((sentence) =>
      linkSentence(sentence.text, lookup).flatMap(({ end, start, word }) => (word ? [{ end: sentence.start + end, id: word.ref, start: sentence.start + start }] : [])),
    ),
  )
  const ids = [...new Set(linked.flat().map(({ id }) => id))]
  const words = new Map((await new SentenceWordRepository((wanted) => findStoredSentenceWords(wanted, payload)).findByIDs(ids)).map((word) => [word.id, word]))
  return linked.map((ofText) =>
    ofText.flatMap(({ end, id, start }) => {
      const word = words.get(id)
      return word?.linkable ? [{ end, headword: word.headword, slug: word.slug, start }] : []
    }),
  )
}
