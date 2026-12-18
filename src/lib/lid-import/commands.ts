import type { Payload } from 'payload'

import { formatCatalogueFindings, hasCatalogueErrors, readCatalogue } from './catalogue'

interface Surroundings {
  /** Asked for only once the folder is right: checking needs no Payload, its config or a database. */
  payload: () => Promise<Payload>
  print: (text: string) => void
}

const usage = { check: 'pnpm lid:check <folder>', import: 'pnpm import:lid <folder>' } as const

/** `pnpm lid:check` and `pnpm import:lid` (#152); returns the exit code. */
export async function runLidCatalogueCommand(args: readonly string[], { payload, print }: Surroundings): Promise<number> {
  const [command, folder, ...rest] = args
  if (command !== 'check' && command !== 'import') throw new Error(`Usage: ${Object.values(usage).join(' or ')}`)
  if (!folder || rest.length > 0) throw new Error(`Usage: ${usage[command]}`)

  const catalogue = readCatalogue(folder)
  print(formatCatalogueFindings(catalogue))
  if (hasCatalogueErrors(catalogue)) {
    if (command === 'import') print('Nothing was imported.')
    return 1
  }
  if (command === 'check') return 0
  const { formatCatalogueImport, loadCatalogue } = await import('./load')
  print(formatCatalogueImport(await loadCatalogue(await payload(), catalogue)))
  return 0
}
