import type { ReviewRating, SchedulerState } from './scheduler'
import type { LearnerId, ReviewStatePort, WordId } from './types'

export type ReviewCardId = number | string

export type ExampleId = number | string

/**
 * What a review card asks (spec #15): a word's meaning (German → English);
 * a noun's gender and plural; a strong, irregular or mixed verb's principal
 * parts; with collocation cards on (#88), a word pair with one word gapped
 * (a **collocation card**); and, with form cards on, a verb's du and er/sie/es
 * form (a **form card**, #93) or, about no word, a grammar pattern such as the
 * dative of a feminine noun (a **pattern card**, #94); and, about no word either (#147), an exam phrase (a **phrase
 * card**) or one of the learner's own corrections (a **mistake card**); and (#152) a question of the catalogue
 * "Leben in Deutschland" (a **question card**), which is reviewed in the exam area and never in the review of words.
 */
export const reviewCardTypes = ['meaning', 'gender-and-plural', 'principal-parts', 'collocation', 'present-forms', 'pattern', 'phrase', 'mistake', 'question'] as const
export type ReviewCardType = (typeof reviewCardTypes)[number]

/**
 * The card types a word gets when it is introduced into review: its card set,
 * which alone decides its learning stage. Collocation and form cards come
 * later, within their daily limits, and count for neither.
 */
export const wordCardTypes = ['meaning', 'gender-and-plural', 'principal-parts'] as const satisfies readonly ReviewCardType[]
export type WordCardType = (typeof wordCardTypes)[number]

/** The card types the learning option "form cards" brings, sharing its daily limit: their answers are typed. */
export const formCardTypes = ['present-forms', 'pattern'] as const satisfies readonly ReviewCardType[]
export type FormCardType = (typeof formCardTypes)[number]

export const isWordCardType = (cardType: ReviewCardType): cardType is WordCardType =>
  (wordCardTypes as readonly ReviewCardType[]).includes(cardType)

export const isFormCardType = (cardType: ReviewCardType): cardType is FormCardType =>
  (formCardTypes as readonly ReviewCardType[]).includes(cardType)

/** Which word of a collocation card's pair is gapped: the card's word, or its partner. */
export type GappedWord = 'partner' | 'word'

/** One review card of a learner: a word (or, on a pattern card, a pattern), what it asks and its scheduling state. */
export interface ReviewCard {
  /** On a pattern card about adjective endings (#95) the adjective it asks with now, beside its noun. */
  adjectiveId?: WordId | null
  cardType: ReviewCardType
  /** When the card was made; a word's first card is when the word was introduced into review. */
  createdAt: Date
  /** A collocation card's gapped word. */
  gapped?: GappedWord | null
  id: ReviewCardId
  /** The example a meaning card showed at its last answer, with shared-sentence cards on (#88). */
  lastExample?: ExampleId | null
  /**
   * The rating of that answer: sentence rotation moves on only after a
   * successful one (not again). On a pattern card (#94) the rating its noun
   * was answered with, null while it waits for an answer.
   */
  lastRating?: ReviewRating | null
  /** A collocation card's other word; the pair is the card's word and its partner, the lower id first. */
  partnerId?: WordId | null
  /** A pattern card's pattern (#94), a key of `patterns.ts`. */
  pattern?: null | string
  /** A mistake card's copy of its correction (#147). */
  mistake?: MistakeContent
  /** A question card (#152) the learner said they know: it no longer comes up. */
  known?: boolean
  scheduling: SchedulerState
  /**
   * The word the card is about. A pattern card (#94) is about none: here it is
   * the noun it asks with now, which changes, so whatever counts a word's
   * cards goes by the card type. A phrase card (#147) is about its exam
   * phrase, whose id this is; a mistake card about its correction, and this
   * is the card's own id.
   */
  wordId: WordId
}

export type NewReviewCard = Omit<ReviewCard, 'id'>

/** What a mistake card (#147) holds of the correction it was made from: its own copy, which a new letter leaves alone. */
export interface MistakeContent {
  better: string
  passage: string
  /** Where the correction is from: `letter:<letter id>:<number of the correction, from 0>`. */
  source: string
  /** The grammar topic's id, where it has one. */
  topic: null | number
  why: { english: string; german: string }
}

/** An answer, with the card's scheduling state before and after it: one review log entry. */
export interface RecordedAnswer {
  /** The adjective a pattern card asked with (#95), beside its noun; absent on every other card. */
  adjectiveId?: WordId
  after: SchedulerState
  before: SchedulerState
  cardId: ReviewCardId
  rating: ReviewRating
  reviewedAt: Date
  /** A pattern card's pattern (#94); `wordId` is then the noun it asked with. */
  pattern?: string
  /** On a phrase or mistake card (#147); `wordId` is then its phrase, or the card itself. On a question card (#152), its question. */
  subject?: 'mistake' | 'phrase' | 'question'
  /** A question card answered right at once that the learner says they know (#152): it no longer comes up. */
  known?: true
  /** The word the card was shown for: nothing is written if the card is on another word by now (#41). */
  wordId: WordId
  /**
   * With shared-sentence cards on (#88): the example the meaning card showed
   * (null: none with an id). Stored on the card with the rating (sentence
   * rotation) and on the review log entry (the sibling rule); absent
   * otherwise, and nothing more is written.
   */
  example?: ExampleId | null
}

export type ReviewLogEntry = RecordedAnswer

/** What a pattern card asks with: its noun (#94), and the adjective where it asks for an ending (#95). */
export interface PatternWords {
  adjectiveId?: WordId | null
  wordId: WordId
}

/** The next words of a pattern card, for the card as it was read. */
export interface NextPatternWords extends PatternWords {
  card: ReviewCard
}

/**
 * A learner's review cards. As a `ReviewStatePort` it gives each word's
 * review state (introduced at its first card, the lowest stability of its
 * cards; only its card set counts, not collocation or form cards).
 */
export interface ReviewCardRepositoryPort extends ReviewStatePort {
  /** The learner's cards due by `now`, by due time, then in the order they were made. */
  findDue(learnerId: LearnerId, now: Date): Promise<ReviewCard[]>
  findCard(learnerId: LearnerId, cardId: ReviewCardId): Promise<ReviewCard | null>
  /** The word card types the learner has for each of these words (#41: complete card sets); the other types not counted. */
  findCardTypes(learnerId: LearnerId, wordIds: readonly WordId[]): Promise<{ cardType: ReviewCardType; wordId: WordId }[]>
  /** The learner's collocation cards (#88), whether due or not. */
  findCollocationCards(learnerId: LearnerId): Promise<ReviewCard[]>
  /** The learner's form cards (#93) and pattern cards (#94), whether due or not. */
  findFormCards(learnerId: LearnerId): Promise<ReviewCard[]>
  /** The learner's phrase cards (#147), whether due or not. */
  findPhraseCards(learnerId: LearnerId): Promise<ReviewCard[]>
  /** Brings the learner's card of an exam phrase forward to `now` if it is due later (#195); a card due already or none stays. */
  makePhraseCardDue(learnerId: LearnerId, phraseId: number, now: Date): Promise<void>
  /**
   * Every sentence the learner was shown on a card answered at or after
   * `since`, from the review log (#88: the sibling rule), however often the
   * card was answered since.
   */
  findSentencesShownSince(learnerId: LearnerId, since: Date): Promise<SentenceShown[]>
  /**
   * Makes cards; a card the learner already has for that word and type (a
   * collocation card: for that pair; a pattern card: for that pattern) is
   * skipped. Resolves to how many were made.
   */
  addMany(learnerId: LearnerId, cards: NewReviewCard[]): Promise<number>
  /**
   * Gives pattern cards (#94) their next noun, and adjective (#95), each only
   * if its card is still as it was read: of two sessions started at once the
   * first decides. Resolves to the words each card then has, by card id.
   */
  setPatternWords(learnerId: LearnerId, next: readonly NextPatternWords[]): Promise<Map<ReviewCardId, PatternWords>>
  /** Which of these cards were ever answered right (hard, good or easy), from the review log. */
  findAnsweredRight(learnerId: LearnerId, cardIds: readonly ReviewCardId[]): Promise<ReviewCardId[]>
  /**
   * Writes the card's new state and its review log entry together, only if
   * the card is still in the `before` state (counted by its reviews) and
   * still on the answer's word; else nothing is written and it resolves to
   * `already-recorded`.
   */
  recordAnswer(learnerId: LearnerId, answer: RecordedAnswer): Promise<'already-recorded' | 'recorded'>
}

/** What decides a word's card types. */
export interface CardFacts {
  gender: 'das' | 'der' | 'die' | null
  irregular: boolean
  partizip2: string | null
  plural: string | null
  pluralOnly: boolean
  praeteritum: string | null
  singularOnly: boolean
  verbType: 'mixed' | 'regular' | 'strong' | null
  wordId: WordId
  wordType: string
}

export interface CardFactsPort {
  findCardFacts(wordIds: readonly WordId[]): Promise<CardFacts[]>
}

/** A sentence a card showed, as its review log entry records it (#88). */
export interface SentenceShown {
  cardId: ReviewCardId
  example: ExampleId
}
