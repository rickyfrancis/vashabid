import { sentenceSegments } from '@/features/words/sentence-links-view-model'
import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { pairKey } from './collocation-cards'
import { judgeSentence, type SentenceToken } from './comprehensible'
import type { SessionSentences } from './review-engine'
import type { ExampleId, ReviewCard, ReviewCardId } from './review-types'
import type { ChosenSentence } from './review-view-model'
import type { WordId } from './types'

/** An example as shared-sentence cards (#88) read it: the sentence, its token links and whose example it is. */
export interface SharedSentence {
  /** The reviewed Bangla translation (#43). */
  banglaTranslation?: string
  englishTranslation: null | string
  germanSentence: string
  id: ExampleId
  kind: string
  /** The meaning of its own word the example shows. */
  meaningId: null | string
  /** Wörter's order among its own word's examples. */
  order: null | number
  /** The word whose example it is. */
  ownerWordId: WordId
  tokenLinks: SentenceToken[]
}

/** An example's German text, to tell which sentence it is. */
export interface SentenceText {
  germanSentence: string
  id: ExampleId
}

/**
 * A sentence's identity (#88): its German text in NFC, trimmed, its
 * whitespace collapsed; case and punctuation kept. Wörter imports a sentence
 * once per word it teaches, so two examples can be one sentence: the sibling
 * rule and sentence rotation go by this, not by the example.
 */
export function sentenceIdentity(germanSentence: string): string {
  return germanSentence.normalize('NFC').replace(SENTENCE_EDGES, '').replace(SENTENCE_SPACES, ' ')
}

/**
 * The whitespace `sentenceIdentity` trims and collapses: JavaScript's `\s`,
 * written out so the sentence query computes the same identity in Postgres
 * (whose regular expressions read these escapes alike).
 */
export const SENTENCE_SPACE = '[\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]'
const SENTENCE_EDGES = new RegExp(`^${SENTENCE_SPACE}+|${SENTENCE_SPACE}+$`, 'g')
const SENTENCE_SPACES = new RegExp(`${SENTENCE_SPACE}+`, 'g')

/** What a session's sentence lookup asks for (#88). */
export interface SentenceQuery {
  /** The words of the session's meaning cards. */
  cardWordIds: readonly WordId[]
  /** "Hide vulgar and offensive words": a sentence with a hidden word is not read. */
  hideVulgarAndOffensiveWords: boolean
  /** The words being learnt: a sentence with two or more besides the card's word is not read. */
  learning: ReadonlySet<number>
  /** #25's pairs (`pairKey`): a sentence shared with a linked partner ranks first. */
  linkedPairs: ReadonlySet<string>
  /** Examples whose text is wanted (shown today, each card's last), whatever their state now. */
  shownIds: readonly ExampleId[]
  /** The learner's vocabulary: every token must be one of these words. */
  vocabulary: ReadonlySet<number>
}

/** The examples a session's meaning cards could show, and the words they link to. */
export interface SharedSentencesPort {
  /**
   * The active, published examples (news sentences left out) that contain one
   * of `cardWordIds` and could be a card's candidate: every token in the
   * vocabulary, at most one other word being learnt, no hidden word when the
   * learner hides them. Per card word, ranked as `candidateSentences` ranks
   * them and each sentence (`sentenceIdentity`) once, up to a limit applied
   * after all that. With the words their tokens link to, and the text of the
   * examples `shownIds` names.
   */
  findSentences(query: SentenceQuery): Promise<{ sentences: SharedSentence[]; shown: SentenceText[]; words: SentenceWord[] }>
}

/** A sentence a meaning card could show, as the choice ranks it. */
interface Candidate {
  /** The other word being learnt it links to, for a shared sentence; null for a plain one. */
  partner: null | number
  /** #25 links the card's word and the partner (a collocation or a fixed preposition). */
  linked: boolean
  sentence: SharedSentence
}

const rank = (candidate: Candidate) => (candidate.partner === null ? 2 : candidate.linked ? 0 : 1)

/**
 * The sentences a meaning card for `wordId` could show, best first: those
 * comprehensible as #38 judges them (every other word in the vocabulary)
 * with at most one other word being learnt. Shared sentences (one other word
 * being learnt) come first, those whose pair #25 links first of all; then
 * sentences with no other word being learnt. Ties: the word's own examples,
 * then Wörter's order. Each sentence once (`sentenceIdentity`): of examples
 * with the same text, the best placed, the word's own where it has one.
 */
export function candidateSentences(
  wordId: number,
  sentences: readonly SharedSentence[],
  { learning, vocabulary }: Pick<SessionSentences, 'learning' | 'vocabulary'>,
  linkedPairs: ReadonlySet<string>,
): Candidate[] {
  return sentences
    .flatMap((sentence): Candidate[] => {
      if (sentence.kind === 'news-sentence' || sentence.germanSentence.trim() === '') return []
      const judgement = judgeSentence(sentence.tokenLinks, vocabulary, wordId)
      if (judgement.newWordTokens.length === 0 || !judgement.comprehensible) return []
      const others = new Set(
        sentence.tokenLinks.flatMap((token) =>
          typeof token.word === 'number' && token.word !== wordId && learning.has(token.word) ? [token.word] : [],
        ),
      )
      if (others.size > 1) return []
      const [partner = null] = others
      return [{ linked: partner !== null && linkedPairs.has(pairKey(wordId, partner)), partner, sentence }]
    })
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Number(Number(b.sentence.ownerWordId) === wordId) - Number(Number(a.sentence.ownerWordId) === wordId) ||
        (a.sentence.order ?? Infinity) - (b.sentence.order ?? Infinity) ||
        Number(a.sentence.id) - Number(b.sentence.id),
    )
    .filter((candidate, index, all) => {
      const identity = sentenceIdentity(candidate.sentence.germanSentence)
      return all.findIndex((other) => sentenceIdentity(other.sentence.germanSentence) === identity) === index
    })
}

/**
 * Sentence rotation (#88): after a successful answer (anything but Again) a
 * card moves on from the sentence it showed when it has another; after Again
 * it keeps it. A card that showed none takes the best.
 */
export function rotate(
  candidates: readonly Candidate[],
  lastSentence: null | string,
  lastRating: ReviewCard['lastRating'],
): Candidate | null {
  const last = candidates.find((candidate) => sentenceIdentity(candidate.sentence.germanSentence) === lastSentence)
  if (!last) return candidates[0] ?? null
  if (lastRating === 'again') return last
  return candidates.find((candidate) => candidate !== last) ?? last
}

/**
 * The sentence each meaning card shows with shared-sentence cards on (#88):
 * `null` for the usual example (no candidate), `'left-out'` under the sibling
 * rule: the card's sentence (by `sentenceIdentity`) is already another
 * card's in this session's queue (an earlier card), or was shown on another
 * card today (UTC: every answer's, from the review log). A card left out
 * keeps its due date: it comes up on a later day. `shown` gives the text of
 * the examples shown today and of each card's last. A card with no
 * candidate shows its usual example (`usualOf`), never left out for it;
 * that sentence is taken too, so a later card's choice avoids it.
 */
export function chooseSentences(
  cards: readonly ReviewCard[],
  sentences: readonly SharedSentence[],
  words: readonly SentenceWord[],
  session: SessionSentences,
  linkedPairs: ReadonlySet<string>,
  shown: readonly SentenceText[] = [],
  usualOf: (card: ReviewCard) => { germanSentence: string } | null = () => null,
): Map<ReviewCardId, ChosenSentence | 'left-out' | null> {
  const wordsById = new Map(words.map((word) => [Number(word.id), word]))
  const texts = new Map<string, string>(
    [...shown, ...sentences].map((example) => [String(example.id), sentenceIdentity(example.germanSentence)]),
  )
  const taken = new Map<string, ReviewCardId>(
    session.shownToday.flatMap(({ cardId, example }) => {
      const identity = texts.get(String(example))
      return identity === undefined ? [] : [[identity, cardId] as const]
    }),
  )
  const chosen = new Map<ReviewCardId, ChosenSentence | 'left-out' | null>()
  for (const card of cards) {
    if (card.cardType !== 'meaning') continue
    const wordId = Number(card.wordId)
    const lastSentence = card.lastExample == null ? null : (texts.get(String(card.lastExample)) ?? null)
    const candidate = rotate(candidateSentences(wordId, sentences, session, linkedPairs), lastSentence, card.lastRating)
    if (!candidate) {
      chosen.set(card.id, null)
      const usual = usualOf(card)
      if (usual) {
        const identity = sentenceIdentity(usual.germanSentence)
        if (!taken.has(identity)) taken.set(identity, card.id)
      }
      continue
    }
    const { sentence } = candidate
    const identity = sentenceIdentity(sentence.germanSentence)
    const holder = taken.get(identity)
    if (holder !== undefined && String(holder) !== String(card.id)) {
      chosen.set(card.id, 'left-out')
      continue
    }
    taken.set(identity, card.id)
    const links = sentence.tokenLinks.map(({ end, start, word }) => ({ end, start, word: word ?? null }))
    const segments = sentenceSegments(sentence.germanSentence, links, wordsById, wordId)
    chosen.set(card.id, {
      ...(sentence.banglaTranslation ? { banglaTranslation: sentence.banglaTranslation } : {}),
      english: sentence.englishTranslation,
      german: sentence.germanSentence,
      id: sentence.id,
      meaningId: Number(sentence.ownerWordId) === wordId ? sentence.meaningId : null,
      // A shared sentence gaps the word being tested; the other word stays.
      segments:
        candidate.partner === null
          ? segments
          : segments.map(({ current, ...segment }) => (current ? { ...segment, gap: true as const } : segment)),
    })
  }
  return chosen
}
