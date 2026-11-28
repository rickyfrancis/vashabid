/**
 * The request context flag a Wörter import sets on every write, like the
 * seed's `vashabidSeed` flag. Hooks that don't apply to imported content (the
 * publication check: imported Wörter content counts as reviewed, ADR 0005)
 * skip when it is set.
 */
export const WORTER_IMPORT_CONTEXT = 'worterImport'

export function isWorterImport(context: Record<string, unknown> | undefined): boolean {
  return context?.[WORTER_IMPORT_CONTEXT] === true
}
