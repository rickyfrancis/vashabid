import 'server-only'

import { cache } from 'react'
import { ReadingService } from './service'

/**
 * With "hide vulgar and offensive words" on, sentences that contain such a
 * word are hidden; with comprehensible input on (`knownWords`, #38) they are
 * sorted and marked; a learner's read marks come with them (`findRead`).
 */
export const getReadingPage = cache(
  (
    batch: string,
    hideVulgarAndOffensiveWords = false,
    knownWords: null | ReadonlySet<number> = null,
    findRead: null | ((sentenceIds: number[]) => Promise<number[]>) = null,
  ) => new ReadingService().getReadingPage(batch, { hideVulgarAndOffensiveWords }, { findRead, knownWords }),
)
