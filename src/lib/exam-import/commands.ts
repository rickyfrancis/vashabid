import type { Payload } from 'payload'

import { readExamWordList } from '../exam-word-list/list-file'
import { formatFindings, hasErrors, readExamBundle } from './bundle'

interface Surroundings {
  /** Asked for only once the folder is right: checking needs no Payload, its config or a database. */
  payload: () => Promise<Payload>
  print: (text: string) => void
}

const usage = { check: 'pnpm exam:check <folder> [--list <exam word list file>]', import: 'pnpm import:exam <folder>' } as const

/** `pnpm exam:check` and `pnpm import:exam`; returns the exit code. */
export async function runExamCommand(args: readonly string[], { payload, print }: Surroundings): Promise<number> {
  const [command, folder, ...rest] = args
  if (command !== 'check' && command !== 'import') throw new Error(`Usage: ${Object.values(usage).join(' or ')}`)
  const listFile = command === 'check' && rest[0] === '--list' && rest.length === 2 ? rest[1] : undefined
  if (!folder || (rest.length > 0 && listFile === undefined)) throw new Error(`Usage: ${usage[command]}`)

  // The exam word list is optional: study letters warn of words that are not on it.
  const wordList = listFile ? { wordList: new Set(readExamWordList(listFile).entries.map(({ lemma }) => lemma.toLowerCase())) } : {}
  const bundle = readExamBundle(folder, wordList)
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
