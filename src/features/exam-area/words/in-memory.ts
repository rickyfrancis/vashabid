import type { ExamWordsPort, ListWord, ListWordCard } from './types'

/** The exam word list of the tests. */
export class InMemoryExamWords implements ExamWordsPort {
  constructor(
    private readonly words: ListWord[],
    private readonly card: (id: number) => ListWordCard,
  ) {}

  async findListWords(): Promise<ListWord[]> {
    return this.words
  }

  async findWordCards(ids: readonly number[]): Promise<ListWordCard[]> {
    return ids.map(this.card)
  }
}
