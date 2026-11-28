import 'server-only'

import { cache } from 'react'
import { BatchService } from './service'

/**
 * Cached per request by batch and option (a primitive key, so `cache` can
 * share it between the metadata and the page).
 */
export const getBatchPage = cache((batch: string, hideVulgarAndOffensiveWords = false) =>
  new BatchService().getBatchPage(batch, { hideVulgarAndOffensiveWords }),
)
