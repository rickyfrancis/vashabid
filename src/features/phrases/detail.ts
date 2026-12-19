import { cache } from 'react'

import { PhraseService } from './service'

/** A phrase's page, read once for a request: by the layout that asks for it first (#166), the metadata and the page. */
export const getPhraseDetail = cache((slug: string) => new PhraseService().getDetailPage(slug))
