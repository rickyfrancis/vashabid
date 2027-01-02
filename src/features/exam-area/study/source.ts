import type { FurtherStrategyPage, StrategyPage, StudyLetterSummary, StudyLetterView } from '@/features/exam/study-types'

/**
 * Where the study pages (#195) get their letters: the study letters in order, one letter with the exam phrases it
 * links to, and the strategy page of a part. The letters are private content (ADR 0008); this is the seam to them.
 */
export interface StudySource {
  /** Every study letter, in order. */
  letters(): Promise<StudyLetterSummary[]>
  /** One letter by its key; null where there is none. */
  letterView(key: string): Promise<null | StudyLetterView>
  /** A part's strategy page in a language; the English page where there is none in that language; null for neither. */
  strategyPage(part: string, language: 'de' | 'en'): Promise<null | StrategyPage>
  /** The further pages of a part (#282) in their order, each in the language asked for or else in English. */
  furtherPages(part: string, language: 'de' | 'en'): Promise<FurtherStrategyPage[]>
}
