import { parseBatchNumber } from '@/features/batches/service'
import { BatchRepository, type BatchRepositoryPort } from '@/features/batches/repository'
import type { LearningOptions } from '@/features/learning-options/options'
import { linkedWordIDs } from '@/features/words/sentence-links-view-model'
import { SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { ReadingSentenceRepository, type ReadingSentenceRepositoryPort } from './repository'
import type { ReadingPageViewModel } from './types'
import { toReadingSentences } from './view-model'

export class ReadingService {
  constructor(
    private readonly sentences: ReadingSentenceRepositoryPort = new ReadingSentenceRepository(),
    private readonly batches: Pick<BatchRepositoryPort, 'findByNumber'> = new BatchRepository(),
    private readonly sentenceWords: Pick<SentenceWordRepository, 'findByIDs'> = new SentenceWordRepository(),
  ) {}

  /**
   * A batch's reading page (#34): its reading sentences in Wörter's order,
   * their words linked. None for a batch with neither a batch page nor
   * reading sentences.
   */
  async getReadingPage(
    param: string,
    options: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'> = { hideVulgarAndOffensiveWords: false },
  ): Promise<ReadingPageViewModel | null> {
    const batch = parseBatchNumber(param)
    if (batch === null) return null

    const [listed, sentences] = await Promise.all([
      this.batches.findByNumber(batch),
      this.sentences.findPublishedByBatch(batch),
    ])
    if (!listed && sentences.length === 0) return null

    const words = await this.sentenceWords.findByIDs(linkedWordIDs(sentences))
    return { batch, batchListed: listed !== null, ...toReadingSentences(sentences, options, words) }
  }
}
