import { writeBundle, readBundle } from './bundle-files'
import {
  DOWNLOAD_CACHE_DIRECTORY,
  formatImportRun,
  parseCommand,
  type ImportCommand,
} from './cli-args'
import { loadBundle } from './load'
import { prepareBundle } from './prepare'
import { resolveWorterDatabase } from './source'
import type { PreparedBundle } from './bundle'

async function prepareFromSource(
  subset: Pick<Parameters<typeof prepareBundle>[0], 'batches' | 'extraImportKeys' | 'grammarSubset'> = {},
): Promise<PreparedBundle> {
  const { databasePath, source } = await resolveWorterDatabase({
    cacheDirectory: DOWNLOAD_CACHE_DIRECTORY,
    env: process.env,
  })
  console.info(`Preparing Wörter ${source.version} from ${databasePath}`)
  return prepareBundle({ ...subset, databasePath, source })
}

async function load(bundle: PreparedBundle): Promise<void> {
  // Imported late: preparing needs no Payload, its config or a database.
  const { getPayloadClient } = await import('../payload/getPayload')
  const { replaceSeedWords } = await import('./replace-seed-words')
  const payload = await getPayloadClient()
  await replaceSeedWords(payload)
  const { importRun } = await loadBundle(payload, bundle)
  console.info(formatImportRun(importRun as Parameters<typeof formatImportRun>[0]))
}

async function run(command: ImportCommand): Promise<void> {
  switch (command.kind) {
    case 'prepare':
    case 'fixture': {
      const bundle =
        command.kind === 'fixture'
          ? await prepareFromSource({
              batches: command.batches,
              extraImportKeys: command.extraImportKeys,
              grammarSubset: command.grammarSubset,
            })
          : await prepareFromSource()
      writeBundle(command.out, bundle)
      console.info(
        `Prepared bundle in ${command.out}: ${JSON.stringify(bundle.manifest.counts)}`,
      )
      return
    }
    case 'load':
      return load(readBundle(command.bundle))
    case 'import': {
      const bundle = await prepareFromSource()
      writeBundle(command.out, bundle)
      return load(bundle)
    }
  }
}

try {
  await run(parseCommand(process.argv.slice(2)))
  process.exit(0)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
