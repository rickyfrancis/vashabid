import { judgeSentence, sortSentences, type SentenceToken } from '@/features/learning/comprehensible'
import { sentenceIdentity } from '@/features/learning/shared-sentences'

/** Where a sentence comes from: an example (of a word or a grammar topic) or the reading pool. */
export type SentenceSource = 'example' | 'reading'

/** A sentence as the address and the browser name it: `example-12`, `reading-7`. */
export type SentenceRef = `${SentenceSource}-${number}`

/** A published, active sentence with a recording, as the choice needs it. */
export interface RecordedSentence {
  /** Its word's batch, or the batch a reading sentence is read after; a grammar topic's example has none. */
  batch: null | number
  germanSentence: string
  id: number
  /** Wörter's order under its word, topic or batch. */
  order: null | number
  /** The word whose example it is. */
  ownWord: null | number
  /** Its word's rank. */
  rank: null | number
  source: SentenceSource
  tokens: readonly SentenceToken[]
}

/** Who shadows: what decides about their sentences. */
export interface Shadower {
  /** Null for a learner with every batch in their vocabulary. */
  currentBatch: null | number
  kind: 'learner' | 'visitor'
  /** The words comprehensible input judges against. */
  knownWords: ReadonlySet<number>
  /** The last day a learner shadowed a sentence, by the sentence's identity. */
  lastShadowed: ReadonlyMap<string, string>
  /** Comprehensible input is on: sentences they understand come first. */
  sortsByComprehension: boolean
}

/** Sentences in one session (#87). */
export const SESSION_LENGTH = 10

export const refOf = ({ id, source }: Pick<RecordedSentence, 'id' | 'source'>): SentenceRef => `${source}-${id}`

/** Reads a sentence's name from an address or a request; null for anything else. */
export function parseSentenceRef(value: unknown): { id: number; source: SentenceSource } | null {
  const [, source, id] = (typeof value === 'string' && /^(example|reading)-([1-9]\d{0,8})$/.exec(value)) || []
  return source ? { id: Number(id), source: source as SentenceSource } : null
}

/**
 * The sentences of one session, each German sentence once (`sentenceIdentity`).
 *
 * A learner gets the recorded sentences of their current batch, then the
 * others that are comprehensible to them, judged as the progress view counts
 * them. A visitor gets batches 1 to their current one. Nearer batches come
 * before farther ones, then Wörter's order. Of the batch and of the others,
 * sentences the learner has shadowed come last, the longest ago first, so the
 * next session has new ones. A sentence the learner asked for opens the session.
 */
export function chooseSentences(
  recorded: readonly RecordedSentence[],
  shadower: Shadower,
  {
    asked,
    hiddenWords = new Set(),
    seen = [],
  }: { asked?: string; hiddenWords?: ReadonlySet<number>; seen?: readonly string[] } = {},
): { more: boolean; sentences: RecordedSentence[] } {
  const hides = ({ ownWord, tokens }: RecordedSentence) =>
    (ownWord !== null && hiddenWords.has(ownWord)) || tokens.some(({ word }) => typeof word === 'number' && hiddenWords.has(word))
  const shown = recorded.filter((sentence) => !hides(sentence))

  const { currentBatch } = shadower
  const ofBatch = (sentence: RecordedSentence) => currentBatch !== null && sentence.batch === currentBatch
  const isOffered = (sentence: RecordedSentence) => {
    if (ofBatch(sentence)) return true
    if (shadower.kind === 'visitor') return sentence.batch !== null && sentence.batch < (currentBatch ?? 0)
    return sentence.tokens.length > 0 && judgeSentence(sentence.tokens, shadower.knownWords, null).comprehensible
  }

  const inOrder = (sentences: RecordedSentence[]) => sentences.sort(inWorterOrder(currentBatch))
  const ofTheBatch = byComprehension(inOrder(shown.filter(ofBatch)), shadower)
  const others = inOrder(shown.filter((sentence) => !ofBatch(sentence) && isOffered(sentence)))
  const usual = [ofTheBatch, others].flatMap((sentences) => byFreshness(sentences, shadower.lastShadowed))
  const first = shown.filter((sentence) => refOf(sentence) === asked)

  const refs = new Set(seen)
  const taken = new Set(recorded.filter((sentence) => refs.has(refOf(sentence))).map(identityOf))
  const sentences = [...first, ...usual].filter((sentence) => {
    const identity = identityOf(sentence)
    if (identity === '' || taken.has(identity)) return false
    taken.add(identity)
    return true
  })
  return { more: sentences.length > SESSION_LENGTH, sentences: sentences.slice(0, SESSION_LENGTH) }
}

const identityOf = (sentence: RecordedSentence) => sentenceIdentity(sentence.germanSentence)

/** The nearest batch first, the lower of two as near; then by rank and Wörter's order. Without a batch, last. */
function inWorterOrder(currentBatch: null | number) {
  const last = (value: null | number) => value ?? Number.MAX_SAFE_INTEGER
  const distance = ({ batch }: RecordedSentence) =>
    batch === null ? Number.MAX_SAFE_INTEGER : Math.abs(batch - (currentBatch ?? Number.MAX_SAFE_INTEGER / 2))
  return (a: RecordedSentence, b: RecordedSentence) =>
    distance(a) - distance(b) ||
    last(a.batch) - last(b.batch) ||
    last(a.rank) - last(b.rank) ||
    last(a.order) - last(b.order) ||
    a.source.localeCompare(b.source) ||
    a.id - b.id
}

function byComprehension(sentences: RecordedSentence[], { knownWords, sortsByComprehension }: Shadower): RecordedSentence[] {
  if (!sortsByComprehension) return sentences
  return sortSentences(
    sentences.map((sentence) => ({
      judgement: sentence.tokens.length > 0 ? judgeSentence(sentence.tokens, knownWords, null) : null,
      sentence,
    })),
  ).map((entry) => entry.sentence)
}

/** Never shadowed first, then by the day, keeping the order of equals. */
function byFreshness(sentences: RecordedSentence[], lastShadowed: ReadonlyMap<string, string>): RecordedSentence[] {
  if (lastShadowed.size === 0) return sentences
  const dayOf = new Map(sentences.map((sentence) => [sentence, lastShadowed.get(identityOf(sentence)) ?? '']))
  return [...sentences].sort((a, b) => dayOf.get(a)!.localeCompare(dayOf.get(b)!))
}
