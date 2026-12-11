import type { OutsideLink } from '@payload-types'

import { getPayloadClient } from '@/lib/payload/getPayload'

export type StoredOutsideLinkTemplate = NonNullable<OutsideLink['templates']>[number]

export interface OutsideLinkTemplateRepositoryPort {
  /** The templates in the editors' order; none before the first Wörter import filled them. */
  findTemplates(): Promise<StoredOutsideLinkTemplate[]>
}

export class OutsideLinkTemplateRepository implements OutsideLinkTemplateRepositoryPort {
  constructor(private readonly payload = getPayloadClient) {}

  async findTemplates(): Promise<StoredOutsideLinkTemplate[]> {
    const payload = await this.payload()
    const global = await payload.findGlobal({ depth: 0, overrideAccess: false, slug: 'outside-links' })
    return global.templates ?? []
  }
}
