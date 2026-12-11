import type { GlobalSlug, Payload } from 'payload'

import type { BundleGlobal } from './bundle'
import { documentLockKey, withDocumentLock } from './conflict-lock'
import { fingerprintFields, importFingerprint } from './fingerprint'
import { fingerprintHolds } from './imported-collection'
import {
  importWrite,
  openConflictOf,
  recordConflict,
  withdrawConflict,
  type CollectionCounts,
} from './update-rules'

type Data = Record<string, unknown>

/**
 * What a global declares to take part in Wörter re-imports. A global is one
 * document, so the re-import rules apply to it as to one imported document
 * with a fixed import key: a fingerprint over its imported fields tells an
 * edited global from one as the import left it. A global is never archived:
 * content Wörter drops from it is simply an update.
 */
export interface ImportedGlobal<TDoc extends { importKey: string }> {
  /** What the import writes: the imported fields only. */
  data(doc: TDoc): Data
  /** As for a collection (`ImportedCollection.fieldsBeforeRecording`). */
  fieldsBeforeRecording?: readonly (readonly string[])[]
  global: BundleGlobal
  /**
   * The imported fields of the stored global or of the import's own data, as
   * plain values (no row ids, absent values as `null`). The fingerprint
   * hashes these.
   */
  importedValues(source: Data): Data
  /** What a run and an import conflict show for it. */
  title: string
}

/** Wörter's values for a global, as the import writes them, with their fingerprint. */
export function globalIncoming<TDoc extends { importKey: string }>(rules: ImportedGlobal<TDoc>, data: Data) {
  const values = rules.importedValues(data)
  return { data, importFingerprint: importFingerprint(values), importFingerprintFields: fingerprintFields(values) }
}

/**
 * What the import writes on an unedited global Wörter changed: the incoming
 * values, unedited, with their fingerprint; "take Wörter's version" writes
 * the same.
 */
export function globalIncomingWrite(incoming: ReturnType<typeof globalIncoming>): Data {
  return {
    ...incoming.data,
    edited: false,
    importFingerprint: incoming.importFingerprint,
    importFingerprintFields: incoming.importFingerprintFields,
    openImportConflict: false,
  }
}

interface StoredGlobal extends Data {
  importFingerprint?: null | string
  importFingerprintFields?: null | string[]
  openImportConflict?: boolean | null
}

const noCounts = (): CollectionCounts => ({
  archived: 0,
  conflicts: 0,
  created: 0,
  inBundle: 1,
  untouched: 0,
  updated: 0,
})

/**
 * The update rules for one imported global (ADR 0001):
 * - never imported (no fingerprint) → written, counted created;
 * - unedited and changed → updated, with a fresh fingerprint;
 * - unchanged → untouched (no write);
 * - edited and changed by Wörter → left as it is, flagged with an open import
 *   conflict and counted as one. The import conflict keeps the incoming
 *   values for the conflict actions, as a document's does; it names the
 *   global and links no document. (A global's figures are read-only
 *   everywhere, so only a write outside Vashabid can edit one.)
 * A conflict that no longer applies is withdrawn and the flag cleared.
 */
export async function loadImportedGlobal<TDoc extends { importKey: string }>(
  payload: Payload,
  rules: ImportedGlobal<TDoc>,
  doc: TDoc,
  { worterVersion }: { worterVersion: string },
): Promise<{ counts: CollectionCounts; loaded: number }> {
  const slug = rules.global as GlobalSlug
  const counts = noCounts()
  const incoming = globalIncoming(rules, rules.data(doc))
  const incomingValues = rules.importedValues(incoming.data)
  // Over the fields the stored fingerprint covers, as for a collection.
  const holds = (values: Data, stored: StoredGlobal & { importFingerprint: string }) =>
    fingerprintHolds(values, stored.importFingerprint, stored.importFingerprintFields, rules.fieldsBeforeRecording)

  // Read, decided and written under the global's lock, the one the conflict
  // actions take: a keep or take in between cannot be undone by this run.
  await withDocumentLock(payload, documentLockKey(rules.global), async (req) => {
    const stored = (await payload.findGlobal({ depth: 0, overrideAccess: true, req, slug })) as unknown as StoredGlobal
    const openConflict = await openConflictOf(payload, rules.global, doc.importKey, req)
    const write = async (data: Data) => {
      await payload.updateGlobal({ ...importWrite, data: data as never, depth: 0, req, slug })
    }

    let conflicted = false
    if (!stored.importFingerprint) {
      await write(globalIncomingWrite(incoming))
      counts.created = 1
    } else {
      const fingerprinted = stored as StoredGlobal & { importFingerprint: string }
      const edited = !holds(rules.importedValues(stored), fingerprinted)
      const changed = !holds(incomingValues, fingerprinted)
      if (edited && changed) {
        conflicted = true
        await recordConflict(
          payload,
          openConflict,
          {
            collection: rules.global,
            importKey: doc.importKey,
            incomingFingerprint: incoming.importFingerprint,
            incomingValues: incoming.data,
            status: 'open',
            title: rules.title,
            worterVersion,
          },
          req,
        )
        if (stored.openImportConflict !== true) await write({ edited: true, openImportConflict: true })
        counts.conflicts = 1
      } else if (changed) {
        await write(globalIncomingWrite(incoming))
        counts.updated = 1
      } else {
        if (stored.openImportConflict === true) await write({ openImportConflict: false })
        counts.untouched = 1
      }
    }
    if (openConflict && !conflicted) await withdrawConflict(payload, openConflict, req)
  })

  // The count check: the global now carries a fingerprint.
  const after = (await payload.findGlobal({ depth: 0, overrideAccess: true, slug })) as unknown as StoredGlobal
  const loaded = after.importFingerprint ? 1 : 0
  if (loaded !== 1) throw new Error(`Count check failed for ${rules.global}: 1 in the bundle, 0 stored`)
  return { counts, loaded }
}
