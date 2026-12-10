import type { GradedInputLink } from '@payload-types'

import { cleanText } from '@/lib/content'
import { GradedInputRepository, type GradedInputRepositoryPort } from './repository'
import type { GradedInputLinkViewModel, GradedInputPageViewModel } from './types'

/** A web link, or none: the page renders links, so nothing else (`javascript:`) may reach it. */
function webLink(value: null | string | undefined): null | string {
  const link = cleanText(value)
  if (!link) return null
  try {
    const { protocol } = new URL(link)
    return protocol === 'https:' || protocol === 'http:' ? link : null
  } catch {
    return null
  }
}

function toLink(link: GradedInputLink): GradedInputLinkViewModel | null {
  const url = webLink(link.url)
  if (!url) return null
  return {
    account: link.account,
    cefr: { estimated: link.levelBy === 'estimate', max: link.cefr.max, min: link.cefr.min },
    complete: link.maintained === 'complete',
    description: link.description.trim(),
    free: link.free === true,
    fromBatch: link.batches.from,
    id: link.id,
    kinds: link.kinds ?? [],
    licenseNote: link.licenseNote.trim(),
    name: link.name.trim(),
    publisher: link.publisher.trim(),
    termsUrl: webLink(link.termsUrl),
    transcript: link.transcript,
    untilBatch: link.batches.until ?? null,
    url,
  }
}

export class GradedInputService {
  constructor(private readonly links: GradedInputRepositoryPort = new GradedInputRepository()) {}

  /** The graded-input page (#34): every link in Wörter's order, with the batch each fits from. */
  async getPage(): Promise<GradedInputPageViewModel> {
    const links = await this.links.findPublished()
    return {
      links: [...links]
        .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id - b.id)
        .map(toLink)
        .filter((link) => link !== null),
    }
  }
}
