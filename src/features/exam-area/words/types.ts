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
  /** The list words, in no particular order. */
  findListWords(): Promise<ListWord[]>
  /** The ids of the list words alone, in path order: what the exam path needs, on every review action. */
  findListWordIds(): Promise<number[]>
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

/** A word's place in the exam path, which is in rank order (unranked words last), then by id. */
export interface PathPlace {
  id: number
  rank: null | number
}

/** One group of the quick check: German words only, as their meaning is what is asked. */
export interface QuickCheckGroup {
  /** The place of its last word: the next group goes on after it. Null after the last group. */
  next: null | PathPlace
  words: { headword: string; id: number }[]
}

/** A meaning question of the quick check, with its options in English or, where all of them have one, in Bangla. */
export interface QuickCheckQuestion {
  headword: string
  language: 'bn' | 'en'
  options: string[]
  wordId: number
}

/** The questions of a group, and the token that lets the server check their answers. */
export interface QuickCheckQuestions {
  questions: QuickCheckQuestion[]
  token: string
}

export interface QuickCheckOutcome {
  /** The words of the group that became known words. */
  known: number
  /** The ticks taken back by a wrong answer. */
  takenBack: { headword: string; id: number }[]
}
