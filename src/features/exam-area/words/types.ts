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
