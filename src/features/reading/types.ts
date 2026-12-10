import type { ReadingSentence } from '@payload-types'

import type { SentenceSegment } from '@/features/words/sentence-links-view-model'

/** One reading sentence on its batch's reading page. */
export interface ReadingSentenceViewModel {
  englishTranslation: null | string
  germanSentence: string
  id: number
  kind: ReadingSentence['kind']
  recordingUrl: null | string
  /** The sentence with each linked word as a link to its word page (#24). */
  segments: SentenceSegment[]
}

export interface ReadingPageViewModel {
  batch: number
  /** Whether the batch has its own page (a seed fixture lists only a few batches). */
  batchListed: boolean
  /** How many sentences the learner's options hide. */
  hidden: number
  sentences: ReadingSentenceViewModel[]
}
