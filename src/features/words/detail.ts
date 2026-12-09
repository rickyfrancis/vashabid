import 'server-only'

import { cache } from 'react'
import { WordService } from './service'

/** With "hide vulgar and offensive words" on, a vulgar or offensive word's examples are hidden. */
export const getWordDetail = cache((slug: string, hideVulgarAndOffensiveWords = false) =>
  new WordService().getDetailPage(slug, { hideVulgarAndOffensiveWords }),
)
