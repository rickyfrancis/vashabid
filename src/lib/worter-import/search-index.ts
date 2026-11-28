import type { Payload } from 'payload'

import {
  wordSearchIndex,
  type WordSearchIndex,
  type WordSearchSource,
} from '../../features/search/word-search-index'

type StoredWord = WordSearchSource & { id: number; searchIndex?: Partial<Record<keyof WordSearchIndex, { key: string }[]>> }

const tiers: (keyof WordSearchIndex)[] = ['headwords', 'forms', 'meanings']

function sameIndex(stored: StoredWord['searchIndex'], derived: WordSearchIndex): boolean {
  return tiers.every((tier) => {
    const keys = (stored?.[tier] ?? []).map((row) => row.key)
    return keys.length === derived[tier].length && derived[tier].every((row, index) => row.key === keys[index])
  })
}

/**
 * The search index is derived (the save hook keeps it on every write), so
 * the import refreshes it after loading the words: a word imported before
 * the index existed, or before its derivation changed, gets it now. It is
 * derived from the stored (published) word, an edited one included, and
 * written straight to the document (no hooks, no version row), so an
 * untouched word stays untouched. Returns how many words it wrote.
 */
export async function refreshSearchIndex(payload: Payload): Promise<number> {
  const { docs } = await payload.find({
    collection: 'words',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: {
      adjective: true,
      bangla: true,
      english: true,
      headword: true,
      lemma: true,
      noun: true,
      pluralForm: true,
      review: true,
      searchIndex: true,
      verb: true,
    },
    where: { importKey: { exists: true } },
  })
  let written = 0
  for (const word of docs as unknown as StoredWord[]) {
    const searchIndex = wordSearchIndex(word)
    if (sameIndex(word.searchIndex, searchIndex)) continue
    await payload.db.updateOne({ collection: 'words', data: { searchIndex }, id: word.id, returning: false })
    written += 1
  }
  return written
}
