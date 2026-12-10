import type { CollectionAfterChangeHook, Payload, PayloadRequest, Where } from 'payload'

import { WORTER_IMPORT_CONTEXT } from './context'
import { importWrite } from './update-rules'

type Id = number | string

const idOf = (value: unknown): Id | undefined => {
  if (typeof value === 'number' || typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) return (value as { id: Id }).id
  return undefined
}

/**
 * Retired words (#41): after the words are loaded, every learner's
 * vocabulary entry for a word a Wörter import archived is marked retired, and
 * an entry whose word is active again (back in this import, or restored)
 * is no longer retired: its cards were kept, so its review resumes.
 *
 * It reconciles the entries with the words as they are stored, not with this
 * run's archived list, so a run that stopped between archiving and marking is
 * made good by the next one. A word an admin archived is not retired. On a
 * re-import that changes nothing it costs at most three reads and writes nothing.
 *
 * Only the published words count: an import that finds an editor's
 * unpublished draft archives (or restores) the draft, and the word stays as
 * it is live until the draft is published. `wordIds` narrows the reconcile to
 * those words, and `req` runs it in the caller's transaction: publishing a
 * word does both (`retireOnPublish`).
 */
export async function markRetiredWords(
  payload: Payload,
  { req, wordIds }: { req?: PayloadRequest; wordIds?: readonly Id[] } = {},
): Promise<{ restored: number; retired: number }> {
  const scoped = (where: Where, field: string): Where =>
    wordIds ? { and: [where, { [field]: { in: [...wordIds] } }] } : where
  const archived = await payload.find({
    collection: 'words',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { archivedByImport: true },
    where: scoped(
      { and: [{ archivedByImport: { equals: true } }, { lifecycleStatus: { equals: 'archived' } }] },
      'id',
    ),
  })
  const archivedIds = new Set(archived.docs.map((word) => String(word.id)))

  const toRetire =
    archivedIds.size === 0
      ? []
      : (
          await payload.find({
            collection: 'vocabulary',
            depth: 0,
            overrideAccess: true,
            pagination: false,
            req,
            select: { retired: true },
            where: {
              and: [
                { word: { in: archived.docs.map((word) => word.id) } },
                { retired: { equals: false } },
              ],
            },
          })
        ).docs

  const stillRetired = await payload.find({
    collection: 'vocabulary',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { word: true },
    where: scoped({ retired: { equals: true } }, 'word'),
  })
  const toRestore = stillRetired.docs.filter((entry) => {
    const word = idOf(entry.word)
    return word !== undefined && !archivedIds.has(String(word))
  })

  for (const entry of toRetire) {
    await payload.update({ ...importWrite, collection: 'vocabulary', data: { retired: true }, depth: 0, id: entry.id, req })
  }
  for (const entry of toRestore) {
    await payload.update({ ...importWrite, collection: 'vocabulary', data: { retired: false }, depth: 0, id: entry.id, req })
  }
  return { restored: toRestore.length, retired: toRetire.length }
}

/**
 * Words `afterChange`: publishing a word reconciles its learners' entries
 * with it as it is now live, in the same transaction. That is how an
 * import-archived (or restored) draft retires (or restores) the word once an
 * editor publishes it. A draft save changes nothing live, and the import's
 * own writes are left to the reconcile it runs when the words are loaded.
 */
export const retireOnPublish: CollectionAfterChangeHook = async ({ context, doc, req }) => {
  if (context?.[WORTER_IMPORT_CONTEXT] || doc?._status !== 'published') return doc
  await markRetiredWords(req.payload, { req, wordIds: [doc.id] })
  return doc
}
