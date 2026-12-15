import type { Payload } from 'payload'

import type { ImportRun } from '../../../payload-types'
import {
  bundleCollections,
  bundleGlobals,
  type BundleCollection,
  type BundleGlobal,
  type BundleTarget,
  type PreparedBundle,
  type PreparedCollections,
  type PreparedGlobals,
} from './bundle'
import {
  importWrite,
  loadImportedCollection,
  type CollectionCounts,
  type CollectionLoadResult,
  type ArchivedEntry,
  type ConflictEntry,
  type LoadCollectionOptions,
  type ImportWarning,
} from './update-rules'
import { importedGenderRules } from './gender-rules'
import { loadTopicTags } from './topic-tags'
import { importedWords } from './words'
import { importedBatches } from './batches'
import { importedCefrMilestones } from './cefr-milestones'
import { loadImportedGlobal } from './imported-global'
import { loadOutsideLinks } from './outside-links'
import { loadGrammarTopics } from './grammar-topics'
import { importedGrammarExercises } from './grammar-exercises'
import { importedGrammarMistakes } from './grammar-mistakes'
import { importedLearnerErrors } from './learner-errors'
import { importedFalseFriends } from './false-friends'
import { importedExamples } from './examples'
import { withStoredGrammarTopics } from './example-grammar'
import { importedReadingPool } from './reading-pool'
import { importedGradedInputLinks } from './graded-input-links'
import { importedPhrases, storedPhraseSlugs, withFreeSlugs } from './phrases'
import { importedSources } from './sources'
import { refreshSearchIndex } from './search-index'
import { markRetiredWords } from './retired-words'

export { toWordData } from './words'

export type { CollectionCounts } from './update-rules'

export interface LoadResult {
  /** Import key → Payload id, per collection, for later loaders' relations. */
  importKeyIDs: Record<BundleCollection, Map<string, number>>
  importRun: ImportRun
}

export interface LoadOptions {
  /**
   * Runs after every collection is loaded, before the run is recorded; what
   * it returns is listed on the run (the seed replacement's relink).
   */
  afterLoad?: (importKeyIDs: LoadResult['importKeyIDs']) => Promise<ImportWarning[]>
  /** Milliseconds from a fixed point, for each collection's duration (default `performance.now`). */
  clock?: () => number
  now?: () => Date
  /** How long the phases before the load took, recorded on the run. */
  phases?: ImportPhases
}

/**
 * The phases before the load, in milliseconds: preparing the bundle from
 * Wörter (none when a prepared bundle is loaded) and writing or reading
 * the bundle files.
 */
export interface ImportPhases {
  bundleDurationMs?: number
  prepareDurationMs?: number
}

/** A run's counts row: what one collection or global did and how long it took. */
type RunCounts = CollectionCounts & { collection: BundleTarget; durationMs: number; loaded: number }

/**
 * One loader per bundle collection. A later loader gets the import key → id
 * maps of the collections loaded before it, for its relations.
 */
type CollectionLoader<TCollection extends BundleCollection> = (
  payload: Payload,
  rows: PreparedCollections[TCollection],
  context: LoadCollectionOptions & {
    importKeyIDs: LoadResult['importKeyIDs']
    /** A subset of Wörter (the seed fixture). */
    subset: boolean
  },
) => Promise<CollectionLoadResult>

async function storedImportKeys(
  payload: Payload,
  collection: BundleCollection,
): Promise<Map<string, number>> {
  const ids = new Map<string, number>()
  const result = await payload.find({
    collection,
    depth: 0,
    // The latest versions: an import key written onto an editor's unpublished
    // draft (a hand-made topic tag the import adopted) counts as stored.
    draft: true,
    overrideAccess: true,
    pagination: false,
    select: { importKey: true },
    where: { importKey: { exists: true } },
  })
  for (const doc of result.docs as { id: number; importKey?: null | string }[]) {
    if (doc.importKey) ids.set(doc.importKey, doc.id)
  }
  return ids
}

/**
 * The count check: every import key of the bundle must now be stored, so a
 * partial load is caught before it is recorded as a run. Returns the number
 * loaded, which the run shows next to the bundle's count, and every stored
 * import key with its id.
 */
async function checkStoredCount(
  payload: Payload,
  collection: BundleCollection,
  rows: readonly { importKey: string }[],
): Promise<{ loaded: number; stored: Map<string, number> }> {
  const stored = await storedImportKeys(payload, collection)
  const loaded = rows.filter((row) => stored.has(row.importKey)).length
  if (loaded !== rows.length) {
    throw new Error(
      `Count check failed for ${collection}: ${rows.length} in the bundle, ${loaded} stored`,
    )
  }
  return { loaded, stored }
}

const loaders: { [TCollection in BundleCollection]: CollectionLoader<TCollection> } = {
  'gender-rules': (payload, rows, context) =>
    loadImportedCollection(payload, importedGenderRules, rows, context),
  'topic-tags': (payload, rows, context) => loadTopicTags(payload, rows, context),
  words: async (payload, rows, context) => {
    const result = await loadImportedCollection(payload, importedWords, rows, context)
    await refreshSearchIndex(payload)
    // Learners' entries for archived words become retired words (#41).
    await markRetiredWords(payload)
    return result
  },
  batches: (payload, rows, context) => loadImportedCollection(payload, importedBatches, rows, context),
  'grammar-topics': (payload, rows, context) => loadGrammarTopics(payload, rows, context),
  'grammar-exercises': (payload, rows, context) =>
    loadImportedCollection(payload, importedGrammarExercises, rows, context),
  'grammar-mistakes': (payload, rows, context) =>
    loadImportedCollection(payload, importedGrammarMistakes, rows, context),
  'learner-errors': (payload, rows, context) => loadImportedCollection(payload, importedLearnerErrors, rows, context),
  'false-friends': (payload, rows, context) => loadImportedCollection(payload, importedFalseFriends, rows, context),
  // A subset's examples name grammar topics it may not hold (#42).
  examples: (payload, rows, context) =>
    loadImportedCollection(
      payload,
      importedExamples,
      context.subset ? withStoredGrammarTopics(rows, context.importKeyIDs) : rows,
      context,
    ),
  'reading-pool': (payload, rows, context) => loadImportedCollection(payload, importedReadingPool, rows, context),
  'graded-input-links': (payload, rows, context) =>
    loadImportedCollection(payload, importedGradedInputLinks, rows, context),
  // A new phrase's slug must be free among the stored ones too (#26).
  phrases: async (payload, rows, context) =>
    loadImportedCollection(payload, importedPhrases, withFreeSlugs(rows, await storedPhraseSlugs(payload)), context),
  sources: (payload, rows, context) => loadImportedCollection(payload, importedSources, rows, context),
}

const globalLoaders: {
  [TGlobal in BundleGlobal]: (
    payload: Payload,
    doc: PreparedGlobals[TGlobal],
    context: { worterVersion: string },
  ) => ReturnType<typeof loadImportedGlobal>
} = {
  'cefr-milestones': (payload, doc, context) => loadImportedGlobal(payload, importedCefrMilestones, doc, context),
  // Filled only while empty; after that editors own it (#28).
  'outside-links': (payload, doc) => loadOutsideLinks(payload, doc),
}

/**
 * How long one collection took and what it did, on the console: the import's
 * slowest parts show where the Local API is too slow (ADR 0003).
 */
function logCollectionLoad(
  payload: Payload,
  collection: BundleCollection,
  durationMs: number,
  counts: CollectionCounts,
): void {
  payload.logger.info(
    `Loaded ${collection} in ${(durationMs / 1000).toFixed(1)} s: ${counts.inBundle} in the bundle, ` +
      `${counts.created} created, ${counts.updated} updated, ${counts.untouched} untouched, ` +
      `${counts.archived} archived, ${counts.conflicts} conflicts`,
  )
}

/**
 * A full bundle (not a subset) archives every stored document it doesn't
 * hold, so one that holds nothing for a collection the database has active
 * imported documents of would archive them all: almost surely a broken
 * bundle, refused before any write.
 */
async function refuseEmptyCollections(payload: Payload, bundle: PreparedBundle): Promise<void> {
  for (const collection of bundleCollections) {
    if (bundle.collections[collection].length > 0) continue
    const { totalDocs } = await payload.find({
      collection,
      depth: 0,
      // The latest versions, as the count check reads them.
      draft: true,
      limit: 1,
      overrideAccess: true,
      where: { and: [{ importKey: { exists: true } }, { lifecycleStatus: { equals: 'active' } }] },
    })
    if (totalDocs > 0) {
      throw new Error(
        `${collection}: the bundle is not a subset of Wörter but holds no ${collection}, and the database holds ${totalDocs} imported ${collection}. Loading it would archive them all; prepare the bundle again (or mark it a subset).`,
      )
    }
  }
}

function roundedOrNull(ms: number | undefined): null | number {
  return ms === undefined ? null : Math.round(ms)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * load: a prepared bundle + Payload → an import run. Writes through Payload's
 * Local API (ADR 0003), so Payload's validation applies. A load that throws
 * part-way records a failed run before it rethrows.
 */
export async function loadBundle(
  payload: Payload,
  bundle: PreparedBundle,
  { afterLoad, clock = () => performance.now(), now = () => new Date(), phases = {} }: LoadOptions = {},
): Promise<LoadResult> {
  const startedAt = now()
  // Filled collection by collection, in bundle order.
  const importKeyIDs = {} as LoadResult['importKeyIDs']
  const { worterVersion } = bundle.manifest
  const counts: RunCounts[] = []
  const conflicts: ConflictEntry[] = []
  const archived: ArchivedEntry[] = []
  const warnings: ImportWarning[] = []

  let target: BundleTarget | undefined
  const recordRun = (failure?: unknown) => {
    const finishedAt = now()
    return payload.create({
      ...importWrite,
      collection: 'import-runs',
      data: {
        archived,
        bundleDurationMs: roundedOrNull(phases.bundleDurationMs),
        conflicts,
        counts,
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        ...(failure === undefined
          ? {}
          : { error: `${target ? `${target}: ` : ''}${errorMessage(failure)}` }),
        finishedAt: finishedAt.toISOString(),
        prepareDurationMs: roundedOrNull(phases.prepareDurationMs),
        sourceSha256: bundle.manifest.sourceSha256,
        startedAt: startedAt.toISOString(),
        status: failure === undefined ? 'succeeded' : 'failed',
        subset: bundle.manifest.subset === true,
        warnings,
        worterVersion,
      },
    })
  }

  try {
    if (bundle.manifest.subset !== true) await refuseEmptyCollections(payload, bundle)

    for (const collection of bundleCollections) {
      target = collection
      const rows = bundle.collections[collection]
      // Each loader takes its own collection's rows; TypeScript can't pair them in a loop.
      const loader = loaders[collection] as CollectionLoader<BundleCollection>
      const collectionStartedAt = clock()
      const result = await loader(payload, rows as never, {
        // A subset of Wörter says nothing about the content it leaves out.
        archiveMissing: bundle.manifest.subset !== true,
        importKeyIDs,
        subset: bundle.manifest.subset === true,
        worterVersion,
      })
      const { loaded, stored } = await checkStoredCount(payload, collection, rows)
      // A subset (the seed fixture) links to every stored document, not only
      // to its own: over a full import its examples, reading sentences and
      // phrases then link the words the fixture leaves out as the full
      // import did, and are untouched instead of rewritten on every seed.
      importKeyIDs[collection] = bundle.manifest.subset === true ? stored : result.ids
      const durationMs = Math.round(clock() - collectionStartedAt)
      logCollectionLoad(payload, collection, durationMs, result.counts)
      // A collection with nothing in the bundle and nothing stored has nothing to report.
      if (rows.length > 0 || result.counts.archived > 0 || result.ids.size > 0) {
        counts.push({ collection, ...result.counts, durationMs, loaded })
      }
      conflicts.push(...result.conflicts)
      archived.push(...result.archived)
      warnings.push(...(result.warnings ?? []))
    }

    for (const global of bundleGlobals) {
      target = global
      // Each loader takes its own global's document; TypeScript can't pair them in a loop.
      const loader = globalLoaders[global] as (
        payload: Payload,
        doc: unknown,
        context: { worterVersion: string },
      ) => ReturnType<typeof loadImportedGlobal>
      const globalStartedAt = clock()
      const result = await loader(payload, bundle.globals[global], { worterVersion })
      counts.push({
        collection: global,
        ...result.counts,
        durationMs: Math.round(clock() - globalStartedAt),
        loaded: result.loaded,
      })
    }
    target = undefined

    if (afterLoad) warnings.push(...(await afterLoad(importKeyIDs)))
  } catch (error) {
    // The writes before the error stay: the failed run records that the load
    // stopped, where and why, with what the finished collections did.
    // If even that write fails (the database is gone), the load's own error
    // is the one to report.
    await recordRun(error).catch((recordError: unknown) =>
      payload.logger.error(`The failed import run could not be recorded: ${errorMessage(recordError)}`),
    )
    throw error
  }

  const importRun = await recordRun()
  return { importKeyIDs, importRun }
}
