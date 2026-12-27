import 'server-only'

import { cache } from 'react'

import { pageWantsBangla } from '@/features/i18n/page-wants-bangla.server'
import { WordService } from './service'

/**
 * With "hide vulgar and offensive words" on, a vulgar or offensive word's
 * examples are hidden; with comprehensible input on (`knownWords`, #38) they
 * are sorted and marked by what the learner knows.
 */
export const getWordDetail = cache(
  async (slug: string, hideVulgarAndOffensiveWords = false, knownWords: null | ReadonlySet<number> = null) =>
    new WordService().getDetailPage(slug, { hideVulgarAndOffensiveWords }, knownWords, { bangla: await pageWantsBangla() }),
)
