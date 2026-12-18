import type { ExamWordsPort, ListWord, ListWordCard } from './types'

/** The exam word list of the tests. */
export class InMemoryExamWords implements ExamWordsPort {
  constructor(
    private readonly words: ListWord[],
    private readonly card: (id: number) => ListWordCard,
  ) {}

  async hasList(): Promise<boolean> {
    return this.words.length > 0
  }

  async findListWords(): Promise<ListWord[]> {
    return this.words
  }

  async findWordCards(ids: readonly number[]): Promise<ListWordCard[]> {
    return ids.map(this.card)
  }
}
