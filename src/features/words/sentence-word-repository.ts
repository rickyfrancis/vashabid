import type { Word } from '@payload-types'

import { findPublished } from '@/lib/payload'

/** What a sentence needs of a word it links to: the link, and the labels "hide vulgar and offensive words" reads. */
export type SentenceWord = Pick<Word, 'headword' | 'id' | 'slug'> & {
  meanings?: null | { usageLabels?: null | string[] }[]
  usageLabels?: null | string[]
}

export class SentenceWordRepository {
  constructor(private readonly find = findPublished) {}

  /**
   * The published, active words with these ids: the words a page's sentences
   * link to (#24), read once per page. A word archived since is not returned,
   * so its tokens show as plain text.
   */
  async findPublishedByIDs(ids: number[]): Promise<SentenceWord[]> {
    if (ids.length === 0) return []

    const { docs } = await this.find('words', {
      depth: 0,
      limit: ids.length,
      select: { headword: true, meanings: { usageLabels: true }, slug: true, usageLabels: true },
      where: { and: [{ id: { in: ids } }, { lifecycleStatus: { equals: 'active' } }] },
    })

    return docs as SentenceWord[]
  }
}
