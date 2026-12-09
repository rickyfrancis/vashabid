import 'server-only'

import { cache } from 'react'
import { GrammarService } from './service'

/** With "hide vulgar and offensive words" on, a topic's examples that contain such a word are hidden (#24). */
export const getGrammarDetail = cache((slug: string, hideVulgarAndOffensiveWords = false) =>
  new GrammarService().getDetailPage(slug, { hideVulgarAndOffensiveWords }),
)
