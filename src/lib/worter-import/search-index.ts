import { randomBytes } from 'node:crypto'

import type { Payload, PayloadRequest } from 'payload'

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
 * The index with an id on every row, as Payload's field hooks would give it:
 * a write straight to the database has none of its own, and Postgres needs
 * one (24 hex digits, like Payload's).
 */
function withRowIDs(index: WordSearchIndex): Record<keyof WordSearchIndex, { id: string; key: string }[]> {
  const rows = (tier: keyof WordSearchIndex) =>
    index[tier].map((row) => ({ id: randomBytes(12).toString('hex'), key: row.key }))
  return { forms: rows('forms'), headwords: rows('headwords'), meanings: rows('meanings') }
}

/** Words read at a time by `refreshSearchIndex`. */
const REFRESH_PAGE_SIZE = 500

/**
 * The search index is derived (the save hook keeps it on every write), so
 * the import refreshes it after loading the words: a word imported before
 * the index existed, or before its derivation changed, gets it now. It is
 * derived from the stored (published) word, an edited one included, and
 * written straight to the document (no hooks, no version row), so an
 * untouched word stays untouched. Every stored word, one written in
 * Vashabid too: the migration that added the index fills it the same way,
 * in its transaction (`req`). Reads a page of words at a time, so the whole
 * vocabulary with its index never sits in memory at once. Returns how many
 * words it wrote.
 *
 * It reads every field the index is derived from, the forms Wörter saw the
 * word in included (#24). A migration that runs before the `forms_seen`
 * column exists (#29's) passes `formsSeen: false`: Postgres can't select a
 * column that isn't there yet.
 */
export async function refreshSearchIndex(
  payload: Payload,
  req?: Partial<PayloadRequest>,
  { formsSeen = true }: { formsSeen?: boolean } = {},
): Promise<number> {
  let written = 0
  for (let page = 1; ; page += 1) {
    const { docs, hasNextPage } = await payload.find({
      collection: 'words',
      depth: 0,
      limit: REFRESH_PAGE_SIZE,
      overrideAccess: true,
      page,
      ...(req ? { req } : {}),
      select: {
        adjective: true,
        bangla: true,
        english: true,
        ...(formsSeen ? { formsSeen: true } : {}),
        headword: true,
        lemma: true,
        noun: true,
        pluralForm: true,
        // Its one column the index reads: the review group gained columns a migration may run before (#43).
        review: { banglaReviewed: true },
        searchIndex: true,
        verb: true,
        wordType: true,
      },
      sort: 'id',
    })
    for (const word of docs as unknown as StoredWord[]) {
      const searchIndex = wordSearchIndex(word)
      if (sameIndex(word.searchIndex, searchIndex)) continue
      await payload.db.updateOne({
        collection: 'words',
        data: { searchIndex: withRowIDs(searchIndex) },
        id: word.id,
        ...(req ? { req } : {}),
        returning: false,
      })
      written += 1
    }
    if (!hasNextPage) return written
  }
}
