import type { Source } from '@payload-types'

import { cleanText, httpsLink } from '@/lib/content'
import { SourceRepository, type SourceRepositoryPort } from './repository'
import type { SourcesPageViewModel, SourceViewModel } from './types'

function toSource(source: Source): SourceViewModel {
  return {
    attribution: cleanText(source.attribution),
    id: source.id,
    key: cleanText(source.importKey),
    license: cleanText(source.license),
    name: source.name.trim(),
    url: httpsLink(source.url),
  }
}

export class SourceService {
  constructor(private readonly sources: SourceRepositoryPort = new SourceRepository()) {}

  /** The sources page (#97): every outside source, in Wörter's order. */
  async getPage(): Promise<SourcesPageViewModel> {
    const sources = await this.sources.findPublished()
    return {
      sources: [...sources]
        .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id - b.id)
        .map(toSource),
    }
  }
}
