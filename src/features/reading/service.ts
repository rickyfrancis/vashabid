import { parseBatchNumber } from '@/features/batches/service'
import { BatchRepository, type BatchRepositoryPort } from '@/features/batches/repository'
import type { LearningOptions } from '@/features/learning-options/options'
import { linkedWordIDs } from '@/features/words/sentence-links-view-model'
import { SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { ReadingSentenceRepository, type ReadingSentenceRepositoryPort } from './repository'
import type { ReadingPageViewModel } from './types'
import { toReadingSentences } from './view-model'

/** Who reads the page (#38). */
export interface ReadingLearner {
  /** The words comprehensible input judges against; null with it off. */
  knownWords: null | ReadonlySet<number>
  /** A signed-in learner's read sentences among these; null for a visitor. */
  findRead: null | ((sentenceIds: number[]) => Promise<number[]>)
}

export class ReadingService {
  constructor(
    private readonly sentences: ReadingSentenceRepositoryPort = new ReadingSentenceRepository(),
    private readonly batches: Pick<BatchRepositoryPort, 'findByNumber'> = new BatchRepository(),
    private readonly sentenceWords: Pick<SentenceWordRepository, 'findByIDs'> = new SentenceWordRepository(),
  ) {}

  /**
   * A batch's reading page (#34): its reading sentences in Wörter's order,
   * their words linked. None for a batch with neither a batch page nor
   * reading sentences. With comprehensible input on, sorted and marked by
   * what the learner knows (#38); a learner's read marks are read with them.
   */
  async getReadingPage(
    param: string,
    options: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'> = { hideVulgarAndOffensiveWords: false },
    learner: ReadingLearner = { findRead: null, knownWords: null },
  ): Promise<ReadingPageViewModel | null> {
    const batch = parseBatchNumber(param)
    if (batch === null) return null

    const [listed, sentences] = await Promise.all([
      this.batches.findByNumber(batch),
      this.sentences.findPublishedByBatch(batch),
    ])
    if (!listed && sentences.length === 0) return null

    const [words, readIds] = await Promise.all([
      this.sentenceWords.findByIDs(linkedWordIDs(sentences)),
      learner.findRead ? learner.findRead(sentences.map((sentence) => sentence.id)) : null,
    ])
    return {
      batch,
      batchListed: listed !== null,
      comprehensibleInput: learner.knownWords !== null,
      learner: learner.findRead !== null,
      ...toReadingSentences(sentences, options, words, {
        knownWords: learner.knownWords,
        readIds: readIds ? new Set(readIds) : null,
      }),
    }
  }
}
