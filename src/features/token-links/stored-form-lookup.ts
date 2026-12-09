import type { Payload, PayloadRequest } from 'payload'

import { formLookupOf, type FormLookup, type LinkableWord } from './form-lookup'

/** What the token linker reads of a stored word. */
const linkableWordFields = {
  adjective: { comparative: true, declension: true, superlative: true },
  batch: true,
  formsSeen: true,
  headword: true,
  lemma: true,
  noun: { cases: true, genitive: true },
  pluralForm: true,
  rank: true,
  verb: { conjugation: true, partizip2: true, praeteritum: true, present3sg: true, separablePrefix: true },
  wordType: true,
} as const

/**
 * The form lookup over what Vashabid stores: every word the search index
 * (#29) finds for the given search keys, by stored id, archived and
 * unpublished ones too, as prepare links to every Wörter word. Two queries,
 * one array each (a `where` over both arrays joins their tables). `req`
 * keeps a hook's reads in its transaction.
 */
export async function storedFormLookupForKeys(
  payload: Payload,
  keys: readonly string[],
  req?: PayloadRequest,
): Promise<FormLookup<number>> {
  if (keys.length === 0) return formLookupOf([])
  const wordsByKey = (path: string) =>
    payload.find({
      collection: 'words',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      ...(req ? { req } : {}),
      select: linkableWordFields,
      where: { [path]: { in: [...keys] } },
    })
  const results = await Promise.all([wordsByKey('searchIndex.headwords.key'), wordsByKey('searchIndex.forms.key')])
  const words = new Map<number, LinkableWord<number>>()
  for (const { docs } of results) {
    for (const doc of docs as unknown as (LinkableWord<number> & { id: number })[]) {
      words.set(doc.id, { ...doc, ref: doc.id })
    }
  }
  return formLookupOf(words.values())
}
