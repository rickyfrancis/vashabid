import { parseArgs } from 'node:util'

import { generate, type Surroundings } from './generate'
import { verify } from './verify'

export type { Surroundings }

const USAGE = {
  generate: 'Usage: pnpm exam:study:generate <folder> [--count 10] [--only <key>] [--words <exam word list file>] [--max-usd 40] [--yes]',
  verify: 'Usage: pnpm exam:study:verify <folder> [--only <key>] [--rewrite] [--words <exam word list file>] [--max-usd 30] [--yes]',
}

/** `pnpm exam:study:generate` and `pnpm exam:study:verify`: needs no database and no account. Returns the exit code. */
export async function runStudyCommand(command: 'generate' | 'verify', args: readonly string[], surroundings: Surroundings): Promise<number> {
  const usage = USAGE[command]
  let parsed
  try {
    parsed = parseArgs({
      allowPositionals: true,
      args: [...args],
      options: {
        count: { default: '10', type: 'string' },
        'max-usd': { type: 'string' },
        only: { type: 'string' },
        rewrite: { default: false, type: 'boolean' },
        words: { type: 'string' },
        yes: { default: false, type: 'boolean' },
      },
      strict: true,
    })
  } catch {
    throw new Error(usage)
  }
  const { positionals, values } = parsed
  // Writing costs more than grading: the limits differ.
  const limit = values['max-usd'] ?? (command === 'generate' ? '40' : '30')
  const maxUsd = Number(limit)
  if (positionals.length !== 1 || !/^[1-9]\d?$/.test(values.count) || !/^\d{1,5}(\.\d{1,2})?$/.test(limit) || !(maxUsd > 0) || (command === 'generate' && values.rewrite)) throw new Error(usage)
  if (command === 'verify' && args.includes('--count')) throw new Error(usage)

  const common = { confirmed: values.yes, maxUsd, only: values.only, words: values.words }
  return command === 'generate'
    ? generate(positionals[0], { ...common, count: Number(values.count) }, surroundings)
    : verify(positionals[0], { ...common, rewrite: values.rewrite }, surroundings)
}
