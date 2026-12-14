import type { Word } from '@payload-types'

import { isHiddenWord } from '@/features/learning-options/hidden-words'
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
export async function findStoredSentenceWords(
  ids: number[],
  payloadClient: typeof getPayloadClient = getPayloadClient,
): Promise<StoredSentenceWord[]> {
  const payload = await payloadClient()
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

/** A stored word as "hide vulgar and offensive words" reads it by import key. */
export type StoredLabelledWord = Pick<Word, 'importKey'> & Labels

/**
 * Every stored word with these import keys, whatever its state, with its
 * labels: as for the sentence words, an archived or unpublished word's labels
 * still count. Server-side only.
 */
export async function findStoredLabelledWords(importKeys: string[]): Promise<StoredLabelledWord[]> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'words',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true, meanings: { usageLabels: true }, usageLabels: true },
    where: { importKey: { in: importKeys } },
  })
  return docs as StoredLabelledWord[]
}

export class HiddenWordRepository {
  constructor(
    private readonly findWords: (importKeys: string[]) => Promise<StoredLabelledWord[]> = findStoredLabelledWords,
  ) {}

  /**
   * Which of these import keys are words "hide vulgar and offensive words"
   * hides (the word or any of its meanings vulgar or offensive): a word
   * page's relations and the list words in their examples (#25), read once
   * per page.
   */
  async findHiddenImportKeys(importKeys: string[]): Promise<string[]> {
    if (importKeys.length === 0) return []

    return (await this.findWords(importKeys))
      .filter((word) => isHiddenWord(word))
      .flatMap((word) => (word.importKey ? [word.importKey] : []))
  }
}
