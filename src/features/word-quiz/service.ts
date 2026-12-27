import type { LearningOptions } from '@/features/learning-options/options'
import type { WordDetailPageViewModel } from '@/features/words/types'
import { MeaningCandidateRepository } from './candidates-repository'
import { makeWordQuiz, type QuizWord, type WordQuizQuestion } from './questions'

export class WordQuizService {
  constructor(
    private readonly candidates: Pick<MeaningCandidateRepository, 'findNear'> = new MeaningCandidateRepository(),
  ) {}

  /**
   * The quiz of a word page (#224). A word without a rank (written in
   * Vashabid) has no words "of a similar frequency", so no meaning question.
   */
  async forWord(
    word: QuizWord & Pick<WordDetailPageViewModel, 'frequency'>,
    options: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'>,
  ): Promise<WordQuizQuestion[]> {
    const rank = word.frequency?.rank
    const found =
      rank === undefined || word.support.english.meanings.length === 0
        ? []
        : await this.candidates.findNear({ rank, slug: word.slug, wordType: word.wordType })

    return makeWordQuiz(word, found, options)
  }
}
