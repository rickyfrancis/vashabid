import { sortSentences } from '@/features/learning/comprehensible'
import { linkedWordIDs } from '@/features/words/sentence-links-view-model'
import { SentenceWordRepository } from '@/features/words/sentence-word-repository'
import { PayloadWordReadingSentences, type WordReadingSentencesPort } from './word-reading-sentences-repository'
import { toReadingSentence } from './view-model'
import type { ReadingSentenceViewModel } from './types'

/** A reading sentence on a word page: with the batch whose reading page has it. */
export type WordReadingSentenceViewModel = ReadingSentenceViewModel & { batch: number }

export interface WordReadingSentencesRequest {
  /** The reader wants Bangla (#43). */
  bangla?: boolean
  hideVulgarAndOffensiveWords: boolean
  /** The words comprehensible input judges against; null with it off. */
  knownWords: null | ReadonlySet<number>
  /** The German texts of the examples the page shows. */
  shownSentences: readonly string[]
}

export class WordReadingSentencesService {
  constructor(private readonly repository: WordReadingSentencesPort = new PayloadWordReadingSentences()) {}

  /** Up to three reading sentences that contain the word (#228), from the earliest batches. */
  async forWord(
    slug: string,
    { bangla, hideVulgarAndOffensiveWords, knownWords, shownSentences }: WordReadingSentencesRequest,
  ): Promise<WordReadingSentenceViewModel[]> {
    const found = await this.repository.findContaining({ bangla, hideVulgarAndOffensiveWords, shownSentences, slug })
    // Which of the words read with the sentences are links, by the rule every sentence page uses.
    const words = await new SentenceWordRepository(async () => found.words).findByIDs(linkedWordIDs(found.sentences))
    const wordsByID = new Map(words.map((word) => [word.id, word] as const))
    const sentences = found.sentences.map((sentence) => ({
      ...toReadingSentence(sentence, wordsByID, knownWords, found.wordId),
      batch: sentence.batch,
    }))
    if (!knownWords) return sentences
    return sortSentences(sentences.map((sentence) => ({ judgement: sentence.comprehension ?? null, sentence }))).map(
      (entry) => entry.sentence,
    )
  }
}
