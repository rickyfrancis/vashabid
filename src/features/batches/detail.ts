import 'server-only'

import { cache } from 'react'
import { BatchService } from './service'

export const getBatchPage = cache((batch: string) => new BatchService().getBatchPage(batch))
