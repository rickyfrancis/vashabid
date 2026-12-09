import type { Word } from '@payload-types'

import { getPayloadClient } from '@/lib/payload/getPayload'

type Labels = {
  meanings?: null | { usageLabels?: null | string[] }[]
  usageLabels?: null | string[]
}

/** What a sentence needs of a word it links to: the link, and the labels "hide vulgar and offensive words" reads. */
export type SentenceWord = Pick<Word, 'headword' | 'id' | 'slug'> &
  Labels & {
    /** Whether its tokens link to its page: only a published, active word has one (the others carry no headword or slug). */
    linkable: boolean
  }

/** A stored word as the sentence words are read from it. */
export type StoredSentenceWord = Pick<Word, '_status' | 'headword' | 'id' | 'lifecycleStatus' | 'slug'> & Labels

/**
 * Every stored word with these ids, whatever its state: archived and
 * unpublished words too, past the public read access, because their labels
 * still decide whether a sentence is hidden. Server-side only; what reaches a
 * page is decided by `SentenceWordRepository`.
 */
export async function findStoredSentenceWords(ids: number[]): Promise<StoredSentenceWord[]> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'words',
    depth: 0,
    limit: ids.length,
    overrideAccess: true,
    select: {
      _status: true,
      headword: true,
      lifecycleStatus: true,
      meanings: { usageLabels: true },
      slug: true,
      usageLabels: true,
    },
    where: { id: { in: ids } },
  })
  return docs as StoredSentenceWord[]
}

export class SentenceWordRepository {
  constructor(private readonly findWords: (ids: number[]) => Promise<StoredSentenceWord[]> = findStoredSentenceWords) {}

  /**
   * The words a page's sentences link to (#24), read once per page. Every one
   * counts for "hide vulgar and offensive words", an archived or unpublished
   * word too (its labels); only a published, active word is a link, so an
   * archived word's tokens show as plain text.
   */
  async findByIDs(ids: number[]): Promise<SentenceWord[]> {
    if (ids.length === 0) return []

    return (await this.findWords(ids)).map((word) => {
      const linkable = word._status === 'published' && word.lifecycleStatus === 'active'
      return {
        headword: linkable ? word.headword : '',
        id: word.id,
        linkable,
        meanings: word.meanings,
        slug: linkable ? word.slug : '',
        usageLabels: word.usageLabels,
      }
    })
  }
}
