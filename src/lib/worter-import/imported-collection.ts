import { fingerprintFields, importFingerprint, matchesFingerprint } from './fingerprint'
import type { ImportedCollectionSlug } from './imported-slugs'

type Data = Record<string, unknown>

/**
 * Import key → Payload id of the collections loaded before this one, for
 * relations between imported documents (a noun's gender rule).
 */
export type ImportReferences = Partial<Record<ImportedCollectionSlug, Map<string, number>>>

/**
 * What a collection declares to take part in re-imports (Wörter's, and the exam import's): its import
 * key (on every prepared row), the data the import writes and how to read the
 * imported fields back from a stored document. The update rules
 * (`loadImportedCollection`) and the edited flag (`computeEdited`) are built
 * once on top of it, for every imported collection.
 */
export interface ImportedCollection<TRow extends { importKey: string }> {
  collection: ImportedCollectionSlug
  /** The new document: published, with its create-only fields (a locked slug). */
  createData(row: TRow, references: ImportReferences): Data
  /**
   * The imported fields of a stored document or of the import's own data,
   * as plain values: no row ids, no Vashabid-only fields (Bangla,
   * explanations), absent values as `null`. The fingerprint hashes these.
   */
  importedValues(source: Data): Data
  /**
   * The fields a fingerprint stored before fingerprints recorded their
   * fields (#61) may cover, one set per earlier version of `importedValues`,
   * as `fingerprintFields` names them (a whole group may stand for its
   * fields). Tried in order, then the current fields. A collection added
   * since never needs it.
   */
  fieldsBeforeRecording?: readonly (readonly string[])[]
  /**
   * Fields derived from others (a word's search index, an example's batch and
   * rank, read through its word): the import neither writes nor fingerprints
   * them, so its reads and writes leave them out.
   */
  derivedFields?: readonly string[]
  /** What a run shows for a stored document (a word's headword). */
  title(doc: Data): string
  /** What an update writes: the imported fields only. */
  updateData(row: TRow, references: ImportReferences): Data
}

/** The fields every imported document keeps for the update rules. */
export interface ImportBookkeeping {
  archivedByImport: boolean
  edited: boolean
  importFingerprint: string
  importFingerprintFields: string[]
  openImportConflict: boolean
}

export function fingerprintOf<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  source: Data,
): string {
  return importFingerprint(rules.importedValues(source))
}

/** What the import stores to fingerprint values: the hash and the fields it covers. */
export function importFingerprintOf<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  source: Data,
): Pick<ImportBookkeeping, 'importFingerprint' | 'importFingerprintFields'> {
  const values = rules.importedValues(source)
  return { importFingerprint: importFingerprint(values), importFingerprintFields: fingerprintFields(values) }
}

/**
 * Whether the imported fields of `source` (a stored document or the
 * import's incoming data) are the values `doc`'s fingerprint was taken of,
 * over the fields it covers; a fingerprint stored before it recorded them
 * covers one of the collection's earlier field sets.
 */
export function holdsFingerprint<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  source: Data,
  doc: Data,
): boolean {
  const fingerprint = doc.importFingerprint
  if (typeof fingerprint !== 'string' || fingerprint === '') return false
  return fingerprintHolds(rules.importedValues(source), fingerprint, doc.importFingerprintFields, rules.fieldsBeforeRecording)
}

/** `holdsFingerprint` over plain values, shared with imported globals. */
export function fingerprintHolds(
  values: Data,
  fingerprint: string,
  recordedFields: unknown,
  fieldsBeforeRecording: readonly (readonly string[])[] = [],
): boolean {
  if (Array.isArray(recordedFields)) {
    return matchesFingerprint(values, fingerprint, recordedFields as string[])
  }
  return [...fieldsBeforeRecording, fingerprintFields(values)].some((fields) =>
    matchesFingerprint(values, fingerprint, fields),
  )
}

/**
 * A document the import wrote before fingerprints existed (#17's import): it
 * has an import key but no fingerprint.
 */
export function isImportedWithoutFingerprint(doc: Data): boolean {
  return Boolean(doc.importKey) && !doc.importFingerprint
}

/**
 * Whether an imported document is an edited document: its imported fields no
 * longer hash to the stored fingerprint over the fields it covers (or a field
 * it doesn't cover holds something), or it has an unpublished draft (a
 * Payload update publishes the latest draft, so the import must leave such a
 * document alone). A document imported before fingerprints counts as edited
 * too: nobody can tell (the import adopts it once it matches Wörter). A
 * document without an import key was written in Vashabid and is never edited.
 */
export function isEdited<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  doc: Data,
): boolean {
  if (!doc.importKey) return false
  if (isImportedWithoutFingerprint(doc)) return true
  if (doc._status === 'draft') return true
  return !holdsFingerprint(rules, doc, doc)
}

/** What a run shows for a document: its title, else its import key. */
export function titleOf<TRow extends { importKey: string }>(
  rules: ImportedCollection<TRow>,
  doc: Data & { importKey: string },
): string {
  return rules.title(doc).trim() || doc.importKey
}
