import type { Example } from '@payload-types'

import type { SentenceWord } from './sentence-word-repository'

/**
 * A piece of a sentence as the page shows it: plain text, a word linked to
 * its word page, or the page's own word (not a link).
 */
export interface SentenceSegment {
  /** The page's own word: shown, not linked to the page it is on. */
  current?: true
  /** The linked word's headword (the link's title). */
  headword?: string
  /** The linked word's page. */
  slug?: string
  text: string
}

type TokenLinks = NonNullable<Example['tokenLinks']>

/** Every word id the examples' token links point at. */
export function linkedWordIDs(examples: readonly Pick<Example, 'tokenLinks'>[]): number[] {
  const ids = new Set<number>()
  for (const example of examples) {
    for (const token of example.tokenLinks ?? []) if (typeof token.word === 'number') ids.add(token.word)
  }
  return [...ids]
}

/** The words an example contains, by its token links: archived and unpublished ones too, for their labels. */
export function wordsInSentence(
  tokenLinks: Example['tokenLinks'],
  wordsByID: ReadonlyMap<number, SentenceWord>,
): SentenceWord[] {
  return (tokenLinks ?? []).flatMap((token) => {
    const word = typeof token.word === 'number' ? wordsByID.get(token.word) : undefined
    return word ? [word] : []
  })
}

function validTokens(sentence: string, tokenLinks: Example['tokenLinks']): TokenLinks {
  let end = 0
  const tokens: TokenLinks = []
  for (const token of tokenLinks ?? []) {
    // Spans in order and inside the sentence; anything else (a stale link) is left as text.
    if (token.start < end || token.end <= token.start || token.end > sentence.length) continue
    tokens.push(token)
    end = token.end
  }
  return tokens
}

/**
 * A sentence in segments: each token linked to a published, active word is
 * a link to its word page, the page's own word is marked, and everything
 * else (unlinked words, spaces, punctuation) is plain text, merged.
 */
export function sentenceSegments(
  sentence: string,
  tokenLinks: Example['tokenLinks'],
  wordsByID: ReadonlyMap<number, SentenceWord>,
  /** The page's own word, marked rather than linked; null on a page that isn't a word's (a grammar topic's). */
  currentWordID: null | number,
): SentenceSegment[] {
  const segments: SentenceSegment[] = []
  const pushText = (text: string) => {
    if (!text) return
    const last = segments.at(-1)
    if (last && !last.slug && !last.current) last.text += text
    else segments.push({ text })
  }
  let position = 0
  for (const token of validTokens(sentence, tokenLinks)) {
    const word = typeof token.word === 'number' ? wordsByID.get(token.word) : undefined
    if (!word?.linkable) continue
    pushText(sentence.slice(position, token.start))
    const text = sentence.slice(token.start, token.end)
    segments.push(word.id === currentWordID ? { current: true, text } : { headword: word.headword, slug: word.slug, text })
    position = token.end
  }
  pushText(sentence.slice(position))
  return segments
}
