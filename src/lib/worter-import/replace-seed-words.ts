import type { Payload } from 'payload'

import { WORTER_IMPORT_CONTEXT } from './context'

/**
 * The ten words Vashabid's seed once wrote by hand. The Wörter import replaces
 * them (spec #15, story 23). Only these slugs, and only while they carry no
 * import key, so no editor's own word is ever deleted.
 */
export const legacySeedWordSlugs = [
  'der-termin',
  'machen',
  'essen',
  'trinken',
  'das-brot',
  'reisen',
  'der-bahnhof',
  'arbeiten',
  'lernen',
  'der-artikel',
] as const

/** Deletes the old seed words; returns the slugs it deleted. */
export async function replaceSeedWords(payload: Payload): Promise<string[]> {
  const result = await payload.delete({
    collection: 'words',
    context: { [WORTER_IMPORT_CONTEXT]: true },
    depth: 0,
    overrideAccess: true,
    where: {
      and: [
        { slug: { in: [...legacySeedWordSlugs] } },
        { importKey: { exists: false } },
      ],
    },
  })
  return result.docs.map((doc) => doc.slug).sort()
}
