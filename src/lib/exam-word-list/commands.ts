import type { Payload } from 'payload'

import { formatListFindings, hasListErrors, readExamWordList } from './list-file'

interface Surroundings {
  /** Asked for only once the file is right: checking needs no Payload, its config or a database. */
  payload: () => Promise<Payload>
  print: (text: string) => void
}

const usage = { check: 'pnpm exam-words:check <file>', import: 'pnpm import:exam-words <file>' } as const

/** `pnpm exam-words:check` and `pnpm import:exam-words`; returns the exit code. */
export async function runExamWordListCommand(args: readonly string[], { payload, print }: Surroundings): Promise<number> {
  const [command, file, ...rest] = args
  if (command !== 'check' && command !== 'import') throw new Error(`Usage: ${Object.values(usage).join(' or ')}`)
  if (!file || rest.length > 0) throw new Error(`Usage: ${usage[command]}`)

  const list = readExamWordList(file)
  print(formatListFindings(list))
  if (hasListErrors(list)) {
    if (command === 'import') print('Nothing was imported.')
    return 1
  }
  if (command === 'check') return 0
  const { formatListImport, loadExamWordList } = await import('./load')
  print(formatListImport(await loadExamWordList(await payload(), list)))
  return 0
}
