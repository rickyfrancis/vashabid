import type { LabelledWord } from '@/features/learning-options/hidden-words'
import type { CefrLevel } from '@/lib/content/cefr'
import type { LearningOptions } from '@/features/learning-options/options'
import type { ReviewCardOptions } from '@/features/learning-options/review-card-options'

export type WordId = number | string
export type LearnerId = number | string

/** How a word came into the vocabulary. */
export const addedHowValues = ['batch-path', 'added-from-page', 'starting-batch', 'exam-path'] as const
export type AddedHow = (typeof addedHowValues)[number]

/** One word in a learner's vocabulary. */
export interface VocabularyEntry {
  addedAt: Date
  addedHow: AddedHow
  /** A known word: learnt, never reviewed. */
  known: boolean
  /** The word was archived by a later Wörter import (#41 sets it). */
  retired: boolean
  wordId: WordId
}

export type NewVocabularyEntry = VocabularyEntry

/**
 * What the learning engine reads of a word: where it sits in Wörter's order
 * and its usage labels. A word without a rank or batch (made by hand in the
 * CMS) sits outside every batch: a learner can still add it from its page.
 */
export interface IndexWord extends LabelledWord {
  batch: number | null
  /** The word's CEFR level, curated or estimated from its rank (the progress view, #40); none when unset. */
  cefrLevel?: CefrLevel | null
  /** The word's own share of all spoken tokens, in % (coverage, #41); none when not measured. */
  coverageShareSpoken?: number | null
  /** The word's own share of all news tokens, in %. */
  coverageShareWritten?: number | null
  id: WordId
  rank: number | null
}

/**
 * Review state of a vocabulary word, from the review cards (#37): when the
 * word was introduced into review and its FSRS stability in days.
 */
export interface WordReviewState {
  introducedAt: Date
  stabilityDays: number
  wordId: WordId
}

export type LearningStage = 'learning' | 'learnt'

/** One word's review state with when it comes up next: the earliest due date over the same review cards. */
export interface WordReviewSchedule extends WordReviewState {
  due: Date
  /** The most answers any of those cards has had: 0 while none has been answered. */
  reps: number
}

/** Who the engine answers for: a learner with a vocabulary, or a visitor with a current batch. */
export type LearnerContext =
  | {
      dailyNewWordLimit: number
      /**
       * The list words of the exam word list, in any order, when the learner has the exam path on (#145): today's new
       * words come from them, most frequent first, before the batch path. Absent: the batch path alone.
       */
      examPath?: readonly WordId[]
      /** Whether nouns show their gender image (#86); absent: on. */
      genderImages?: boolean
      id: LearnerId
      kind: 'learner'
      options: LearningOptions
      /** Shared-sentence and collocation cards (#88) and form cards (#93); absent: all off. */
      review?: ReviewCardOptions
    }
  | {
      currentBatch: number
      kind: 'visitor'
      options: LearningOptions
    }

export interface BatchProgress {
  batch: number
  /** The batch's words in the vocabulary (hidden words left out when the learner hides them; retired words never count). */
  inVocabulary: number
  /** Of those, the words learnt (known words too) (the progress view, #40). */
  learnt: number
  /** The batch's words (hidden words left out when the learner hides them). */
  total: number
}

/** A word fed into review today. */
export interface NewWord {
  source: 'batch-path' | 'exam-path' | 'vocabulary'
  word: IndexWord
}

export interface VocabularyRepositoryPort {
  /** Every entry of the learner's vocabulary. */
  findByLearner(learnerId: LearnerId): Promise<VocabularyEntry[]>
  /** The learner's entry for one word, or null. */
  findEntry(learnerId: LearnerId, wordId: WordId): Promise<VocabularyEntry | null>
  /** Adds one entry; the caller has checked the word is not yet in the vocabulary. */
  add(learnerId: LearnerId, entry: NewVocabularyEntry): Promise<void>
  /**
   * Adds many entries in bulk; an entry for a word already in the vocabulary
   * is skipped, never overwritten. Resolves to how many were added.
   */
  addMany(learnerId: LearnerId, entries: NewVocabularyEntry[]): Promise<number>
  markKnown(learnerId: LearnerId, wordId: WordId): Promise<void>
}

export interface ContentIndexPort {
  /** Every active, published word: ranked words in rank order, then those without a rank. */
  findWords(): Promise<IndexWord[]>
  /** One word as `findWords` gives it, or null when it is not active and published (#41). */
  findWord(wordId: WordId): Promise<IndexWord | null>
}

/** Each word's review state, from the learner's review cards (`PayloadReviewCards`). */
export interface ReviewStatePort {
  findByLearner(learnerId: LearnerId): Promise<WordReviewState[]>
  /** The same for one word, reading only its cards; null when it has none. */
  findByWord(learnerId: LearnerId, wordId: WordId): Promise<WordReviewSchedule | null>
}
