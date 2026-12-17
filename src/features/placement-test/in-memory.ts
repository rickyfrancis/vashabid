import type { PlacementBatch } from './placement-test'
import type { PlacementWord } from './placement-question'
import type { PlacementWordsPort } from './types'

/** The words of the tests: every one of them can be asked. */
export class InMemoryPlacementWords implements PlacementWordsPort {
  private readonly byId: Map<number, PlacementWord>
  private readonly byBatch = new Map<number, PlacementWord[]>()

  constructor(private readonly words: PlacementWord[]) {
    this.byId = new Map(words.map((word) => [word.id, word]))
    for (const word of words) {
      this.byBatch.set(word.batch, [...(this.byBatch.get(word.batch) ?? []), word])
    }
  }

  async findBatches(): Promise<PlacementBatch[]> {
    return [...this.byBatch]
      .sort(([one], [other]) => one - other)
      .map(([batch, { length }]) => ({ askable: length, batch, words: length }))
  }

  async findBatchWords(batch: number): Promise<PlacementWord[]> {
    return this.byBatch.get(batch) ?? []
  }

  async findByIds(ids: readonly number[]): Promise<PlacementWord[]> {
    return ids.flatMap((id) => this.byId.get(id) ?? [])
  }

  async findNear(
    word: PlacementWord,
    { limit, sameType }: { limit: number; sameType: boolean },
  ): Promise<PlacementWord[]> {
    return this.words
      .filter((other) => other.id !== word.id && (!sameType || other.wordType === word.wordType))
      .sort((one, other) => Math.abs(one.rank - word.rank) - Math.abs(other.rank - word.rank))
      .slice(0, limit)
  }
}
