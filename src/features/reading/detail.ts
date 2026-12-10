import 'server-only'

import { cache } from 'react'
import { ReadingService } from './service'

/** With "hide vulgar and offensive words" on, sentences that contain such a word are hidden. */
export const getReadingPage = cache((batch: string, hideVulgarAndOffensiveWords = false) =>
  new ReadingService().getReadingPage(batch, { hideVulgarAndOffensiveWords }),
)
