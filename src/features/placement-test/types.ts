import type { PlacementQuestion, PlacementWord } from './placement-question'
import type { PlacementBatch } from './placement-test'

/**
 * The words the placement test works with. Every word it returns can be asked:
 * published, active, in a batch, with an English meaning, neither vulgar nor
 * offensive, and not spelt like its own meaning (*das Hotel*).
 */
export interface PlacementWordsPort {
  /** Every batch that holds words, in order. */
  findBatches(): Promise<PlacementBatch[]>
  findBatchWords(batch: number): Promise<PlacementWord[]>
  findByIds(ids: readonly number[]): Promise<PlacementWord[]>
  /** The words nearest in rank, without the word itself. */
  findNear(
    word: PlacementWord,
    options: { limit: number; sameType: boolean },
  ): Promise<PlacementWord[]>
}

/** An answer as the browser sends it back: the option chosen, or null for "I don't know". */
export interface GivenAnswer {
  choice: string | null
  wordId: number
}

export type PlacementTestResult =
  | { kind: 'invalid' }
  | { kind: 'question'; number: number; question: PlacementQuestion }
  | { batch: number; kind: 'suggestion'; wordsBefore: number }

/** What the server action answers: a result, or that it failed. */
export type PlacementTestState = PlacementTestResult | { kind: 'error' }
