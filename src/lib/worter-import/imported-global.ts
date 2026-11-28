import type { GlobalSlug, Payload } from 'payload'

import type { BundleGlobal } from './bundle'
import { fingerprintFields, importFingerprint } from './fingerprint'
import { fingerprintHolds } from './imported-collection'
import { importWrite, type CollectionCounts } from './update-rules'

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
 *   conflict and counted as one. The run lists no conflict document: an
 *   import conflict links a collection document, and a global's figures are
 *   read-only everywhere, so only a write outside Vashabid can edit one.
 * A flagged conflict that no longer applies is cleared.
 */
export async function loadImportedGlobal<TDoc extends { importKey: string }>(
  payload: Payload,
  rules: ImportedGlobal<TDoc>,
  doc: TDoc,
): Promise<{ counts: CollectionCounts; loaded: number }> {
  const slug = rules.global as GlobalSlug
  const counts = noCounts()
  const stored = (await payload.findGlobal({
    depth: 0,
    overrideAccess: true,
    slug,
  })) as unknown as StoredGlobal
  const incomingData = rules.data(doc)
  const incomingValues = rules.importedValues(incomingData)
  const incoming = importFingerprint(incomingValues)
  const fingerprint = { importFingerprint: incoming, importFingerprintFields: fingerprintFields(incomingValues) }
  // Over the fields the stored fingerprint covers, as for a collection.
  const holds = (values: Data, stored: StoredGlobal & { importFingerprint: string }) =>
    fingerprintHolds(values, stored.importFingerprint, stored.importFingerprintFields, rules.fieldsBeforeRecording)

  const write = async (data: Data) => {
    await payload.updateGlobal({ ...importWrite, data: data as never, depth: 0, slug })
  }

  if (!stored.importFingerprint) {
    await write({ ...incomingData, edited: false, ...fingerprint, openImportConflict: false })
    counts.created = 1
  } else {
    const fingerprinted = stored as StoredGlobal & { importFingerprint: string }
    const edited = !holds(rules.importedValues(stored), fingerprinted)
    const changed = !holds(incomingValues, fingerprinted)
    if (edited && changed) {
      if (stored.openImportConflict !== true) await write({ edited: true, openImportConflict: true })
      counts.conflicts = 1
    } else if (changed) {
      await write({ ...incomingData, edited: false, ...fingerprint, openImportConflict: false })
      counts.updated = 1
    } else {
      if (stored.openImportConflict === true) await write({ openImportConflict: false })
      counts.untouched = 1
    }
  }

  // The count check: the global now carries a fingerprint.
  const after = (await payload.findGlobal({ depth: 0, overrideAccess: true, slug })) as unknown as StoredGlobal
  const loaded = after.importFingerprint ? 1 : 0
  if (loaded !== 1) throw new Error(`Count check failed for ${rules.global}: 1 in the bundle, 0 stored`)
  return { counts, loaded }
}
