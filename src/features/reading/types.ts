import type { ReadingSentence } from '@payload-types'

import type { SentenceRecording } from '@/features/recordings/sentence-recording'
import type { SentenceComprehension } from '@/features/words/examples-view-model'
import type { SentenceSegment } from '@/features/words/sentence-links-view-model'

/** One reading sentence on its batch's reading page. */
export interface ReadingSentenceViewModel extends SentenceRecording {
  /** The reviewed Bangla translation (#43). */
  banglaTranslation?: string
  /** With comprehensible input on and token links to judge by: how it reads for the learner (#38). */
  comprehension?: SentenceComprehension
  englishTranslation: null | string
  germanSentence: string
  id: number
  kind: ReadingSentence['kind']
  /** For a learner: whether they marked it read (#38); a visitor's sentences have none. */
  read?: boolean
  /** The sentence with each linked word as a link to its word page (#24). */
  segments: SentenceSegment[]
}

export interface ReadingPageViewModel {
  batch: number
  /** Whether the batch has its own page (a seed fixture lists only a few batches). */
  batchListed: boolean
  /** Whether comprehensible input sorted and marked the sentences (#38). */
  comprehensibleInput: boolean
  /** How many sentences the learner's options hide. */
  hidden: number
  /** A signed-in learner, who can mark sentences read; a visitor is asked to sign in. */
  learner: boolean
  /** With comprehensible input on, how many of the sentences shown the learner has read; null otherwise. */
  readCount: null | number
  sentences: ReadingSentenceViewModel[]
}
