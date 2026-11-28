import type { Payload, RequiredDataFromCollectionSlug } from 'payload'

import type { ImportRun } from '../../../payload-types'
import {
  bundleCollections,
  type BundleCollection,
  type PreparedBundle,
  type PreparedCollections,
  type PreparedWord,
} from './bundle'
import { WORTER_IMPORT_CONTEXT } from './context'

/** What one import run did to one collection (the shape #18's update rules fill). */
export interface CollectionCounts {
  archived: number
  conflicts: number
  created: number
  inBundle: number
  untouched: number
  updated: number
}

export interface LoadResult {
  /** Import key → Payload id, per collection, for later loaders' relations. */
  importKeyIDs: Record<BundleCollection, Map<string, number>>
  importRun: ImportRun
}

export interface LoadOptions {
  now?: () => Date
}

interface LoadContext {
  importKeyIDs: LoadResult['importKeyIDs']
  payload: Payload
}

type CollectionLoader<TCollection extends BundleCollection> = (
  context: LoadContext,
  rows: PreparedCollections[TCollection],
) => Promise<CollectionCounts>

/** Every write of the import carries the import's request context flag. */
const importWrite = {
  context: { [WORTER_IMPORT_CONTEXT]: true },
  overrideAccess: true,
} as const

function emptyCounts(inBundle: number): CollectionCounts {
  return { archived: 0, conflicts: 0, created: 0, inBundle, untouched: 0, updated: 0 }
}

async function storedImportKeys(
  payload: Payload,
  collection: BundleCollection,
): Promise<Map<string, number>> {
  const ids = new Map<string, number>()
  const result = await payload.find({
    collection,
    depth: 0,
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
 * partial load is caught before it is recorded as a run.
 */
async function checkStoredCount(
  payload: Payload,
  collection: BundleCollection,
  rows: readonly { importKey: string }[],
): Promise<void> {
  const stored = await storedImportKeys(payload, collection)
  const found = rows.filter((row) => stored.has(row.importKey)).length
  if (found !== rows.length) {
    throw new Error(
      `Count check failed for ${collection}: ${rows.length} in the bundle, ${found} stored`,
    )
  }
}

/** The Payload document for a prepared word: published, as reviewed (ADR 0005). */
export function toWordData(word: PreparedWord): RequiredDataFromCollectionSlug<'words'> {
  return {
    _status: 'published',
    batch: word.batch,
    cefrEstimated: word.cefrEstimated,
    cefrLevel: word.cefrLevel,
    english: {
      meanings: word.englishTerms.map((meaning) => ({ meaning })),
    },
    ...(word.gender ? { gender: word.gender } : {}),
    generateSlug: false,
    headword: word.headword,
    importKey: word.importKey,
    lemma: word.lemma,
    lifecycleStatus: 'active',
    rank: word.rank,
    review: {
      audioReviewed: false,
      banglaReviewed: false,
      englishReviewed: true,
      germanReviewed: true,
      quizReviewed: false,
    },
    slug: word.slug,
    usageLabels: [...word.usageLabels],
    wordType: word.wordType,
  }
}

/**
 * Words: a word whose import key is stored already is left as it is
 * (untouched; #18 adds fingerprints and the update rules). A new word is
 * created once, published, so Payload writes only the one version row its
 * drafts need and no history.
 */
const loadWords: CollectionLoader<'words'> = async ({ importKeyIDs, payload }, rows) => {
  const counts = emptyCounts(rows.length)
  const ids = importKeyIDs.words

  for (const word of rows) {
    if (ids.has(word.importKey)) {
      counts.untouched += 1
      continue
    }
    const created = await payload.create({
      ...importWrite,
      collection: 'words',
      data: toWordData(word),
      depth: 0,
      draft: false,
    })
    ids.set(word.importKey, created.id)
    counts.created += 1
  }

  return counts
}

const loaders: { [TCollection in BundleCollection]: CollectionLoader<TCollection> } = {
  words: loadWords,
}

/**
 * load: a prepared bundle + Payload → an import run. Writes through Payload's
 * Local API (ADR 0003), so Payload's validation applies.
 */
export async function loadBundle(
  payload: Payload,
  bundle: PreparedBundle,
  { now = () => new Date() }: LoadOptions = {},
): Promise<LoadResult> {
  const startedAt = now()
  const context: LoadContext = {
    importKeyIDs: { words: await storedImportKeys(payload, 'words') },
    payload,
  }
  const counts: (CollectionCounts & { collection: BundleCollection })[] = []

  for (const collection of bundleCollections) {
    const rows = bundle.collections[collection]
    const result = await loaders[collection](context, rows)
    counts.push({ collection, ...result })
    await checkStoredCount(payload, collection, rows)
  }

  const finishedAt = now()
  const importRun = await payload.create({
    ...importWrite,
    collection: 'import-runs',
    data: {
      counts,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      finishedAt: finishedAt.toISOString(),
      sourceSha256: bundle.manifest.sourceSha256,
      startedAt: startedAt.toISOString(),
      worterVersion: bundle.manifest.worterVersion,
    },
  })

  return { importKeyIDs: context.importKeyIDs, importRun }
}
