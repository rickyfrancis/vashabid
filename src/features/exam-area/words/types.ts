import type { ExamTopic } from '@/features/exam/parts'

/** A list word: a word an active list entry matched, with the entry's exam topics (none: "Other topics"). */
export interface ListWord {
  topics: ExamTopic[]
  wordId: number
}

/** What the Words page shows of a list word: the German word and its first meaning in English and, where reviewed, in Bangla. */
export interface ListWordCard {
  bangla: null | string
  english: null | string
  headword: string
  id: number
  slug: string
}

export interface ExamWordsPort {
  /** Whether an exam word list is imported: any active entry, matched or not. */
  hasList(): Promise<boolean>
  /** The list words, in no particular order. */
  findListWords(): Promise<ListWord[]>
  /** The cards of these words, in the order asked. */
  findWordCards(ids: readonly number[]): Promise<ListWordCard[]>
}

/** An exam topic, or "Other topics" for the list words without one. */
export type TopicKey = ExamTopic | 'other'

/** How far a learner is with one topic's list words. */
export interface TopicProgress {
  /** Of those, the known words. */
  known: number
  /** Learnt, known words too. */
  learnt: number
  topic: TopicKey
  total: number
}

export interface ExamWordsOverview extends Omit<TopicProgress, 'topic'> {
  /** The topics that have list words, in the order of the exam's topics, "Other topics" last. */
  topics: TopicProgress[]
}

/** Where a list word stands for the learner: not in the vocabulary, being learnt, learnt, or a known word. */
export type WordStage = 'known' | 'learning' | 'learnt' | 'new'

export interface TopicWord extends ListWordCard {
  stage: WordStage
}

/** One group of the quick check: German words only, as their meaning is what is asked. */
export interface QuickCheckGroup {
  /** Where the next group starts; null after the last. */
  next: null | number
  words: { headword: string; id: number }[]
}

export interface QuickCheckOutcome {
  /** The words of the group that became known words. */
  known: number
  /** The ticks taken back by a wrong answer. */
  takenBack: { headword: string; id: number }[]
}
