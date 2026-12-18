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

  async findListWordIds(): Promise<number[]> {
    return [...new Set(this.words.map(({ wordId }) => wordId))].sort((one, other) => one - other)
  }

  async findWordCards(ids: readonly number[]): Promise<ListWordCard[]> {
    return ids.map(this.card)
  }
}
