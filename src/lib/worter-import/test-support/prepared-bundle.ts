import {
  bundleGlobals,
  type BundleTarget,
  type PreparedBundle,
  type PreparedCollections,
  type PreparedGlobals,
} from '../bundle'

/** Every target global as an empty Wörter would prepare it. */
function emptyGlobals(): PreparedGlobals {
  return {
    'cefr-milestones': { importKey: 'cefr-milestones', milestones: [] },
    'outside-links': { importKey: 'outside-links', templates: [] },
  }
}

/**
 * A prepared bundle for load tests: the given collections and globals, every
 * other target empty, and the manifest counts to match.
 */
export function preparedBundle(
  collections: Partial<PreparedCollections>,
  globals: Partial<PreparedGlobals> = {},
): PreparedBundle {
  const allCollections: PreparedCollections = {
    batches: [],
    examples: [],
    'gender-rules': [],
    'grammar-topics': [],
    'grammar-exercises': [],
    'grammar-mistakes': [],
    'learner-errors': [],
    'false-friends': [],
    'reading-pool': [],
    'graded-input-links': [],
    'topic-tags': [],
    phrases: [],
    sources: [],
    words: [],
    ...collections,
  }
  const allGlobals: PreparedGlobals = { ...emptyGlobals(), ...globals }
  const counts = Object.fromEntries([
    ...Object.entries(allCollections).map(([collection, rows]) => [collection, rows.length]),
    ...bundleGlobals.map((global) => [global, 1]),
  ]) as Record<BundleTarget, number>

  return {
    collections: allCollections,
    globals: allGlobals,
    manifest: { counts, sourceSha256: 'c'.repeat(64), worterVersion: 'db-test' },
  }
}
