import type { Payload } from 'payload'

import { readBundle, writeBundle } from './bundle-files'
import type { LoadResult } from './load'
import { prepareBundle, type WorterSource } from './prepare'
import { loadReplacingSeedContent } from './seed-replacement'

interface ImportOptions {
  /** Milliseconds from a fixed point, for the phases' durations (default `performance.now`). */
  clock?: () => number
  /**
   * The Payload to load into, asked for only once the bundle is ready:
   * preparing needs no Payload, its config or a database.
   */
  payload: () => Promise<Payload>
}

type ImportResult = LoadResult & { removedSeedWords: string[] }

/**
 * `pnpm import:worter`: prepare the Wörter database, write the bundle to
 * `out`, load it. The import run records how long each phase took.
 */
export async function importWorter({
  clock = () => performance.now(),
  databasePath,
  out,
  payload,
  source,
}: ImportOptions & { databasePath: string; out: string; source: WorterSource }): Promise<ImportResult> {
  const preparing = clock()
  const bundle = prepareBundle({ databasePath, source })
  const writing = clock()
  writeBundle(out, bundle)
  const written = clock()
  return loadReplacingSeedContent(await payload(), bundle, {
    clock,
    phases: { bundleDurationMs: written - writing, prepareDurationMs: writing - preparing },
  })
}

/** `pnpm import:worter:load`: read a prepared bundle and load it. */
export async function loadPreparedBundle({
  clock = () => performance.now(),
  directory,
  payload,
}: ImportOptions & { directory: string }): Promise<ImportResult> {
  const reading = clock()
  const bundle = readBundle(directory)
  const read = clock()
  return loadReplacingSeedContent(await payload(), bundle, {
    clock,
    phases: { bundleDurationMs: read - reading },
  })
}
