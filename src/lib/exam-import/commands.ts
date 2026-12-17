import type { Payload } from 'payload'

import { formatFindings, hasErrors, readExamBundle } from './bundle'

interface Surroundings {
  /** Asked for only once the folder is right: checking needs no Payload, its config or a database. */
  payload: () => Promise<Payload>
  print: (text: string) => void
}

const usage = { check: 'pnpm exam:check <folder>', import: 'pnpm import:exam <folder>' } as const

/** `pnpm exam:check` and `pnpm import:exam`; returns the exit code. */
export async function runExamCommand(args: readonly string[], { payload, print }: Surroundings): Promise<number> {
  const [command, folder, ...rest] = args
  if (command !== 'check' && command !== 'import') throw new Error(`Usage: ${Object.values(usage).join(' or ')}`)
  if (!folder || rest.length > 0) throw new Error(`Usage: ${usage[command]}`)

  const bundle = readExamBundle(folder)
  print(formatFindings(bundle))
  if (hasErrors(bundle)) {
    if (command === 'import') print('Nothing was imported.')
    return 1
  }
  if (command === 'check') return 0
  const { formatExamImport, loadExamBundle } = await import('./load')
  print(formatExamImport(await loadExamBundle(await payload(), bundle)))
  return 0
}
