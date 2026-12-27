import 'server-only'

import { cache } from 'react'

import { getGrammarPath } from '@/features/learning/grammar-path.server'
import { getLearnerState } from '@/features/learning/learner-state.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { GrammarService } from './service'

/**
 * A topic page's view model. With "hide vulgar and offensive words" on, its
 * examples that contain such a word are hidden (#24); with the grammar path
 * on, it carries the topic's mark and sorts its examples and exercises
 * within the vocabulary first (#39).
 */
export const getGrammarDetail = cache(async (slug: string, hideVulgarAndOffensiveWords = false) => {
  // A topic the learner opened keeps the day's snapshot; the list, which may be fetched ahead, does not (#221).
  if ((await getLearningSetup()).options.grammarPath) await getLearnerState()
  return new GrammarService().getDetailPage(slug, { hideVulgarAndOffensiveWords }, await getGrammarPath())
})
