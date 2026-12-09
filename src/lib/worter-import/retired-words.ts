import type { Payload } from 'payload'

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
 */
export async function markRetiredWords(payload: Payload): Promise<{ restored: number; retired: number }> {
  const archived = await payload.find({
    collection: 'words',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { archivedByImport: true },
    where: { and: [{ archivedByImport: { equals: true } }, { lifecycleStatus: { equals: 'archived' } }] },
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
    select: { word: true },
    where: { retired: { equals: true } },
  })
  const toRestore = stillRetired.docs.filter((entry) => {
    const word = idOf(entry.word)
    return word !== undefined && !archivedIds.has(String(word))
  })

  for (const entry of toRetire) {
    await payload.update({ ...importWrite, collection: 'vocabulary', data: { retired: true }, depth: 0, id: entry.id })
  }
  for (const entry of toRestore) {
    await payload.update({ ...importWrite, collection: 'vocabulary', data: { retired: false }, depth: 0, id: entry.id })
  }
  return { restored: toRestore.length, retired: toRetire.length }
}
