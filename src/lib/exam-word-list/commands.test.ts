// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { runExamWordListCommand } from './commands'
import { exampleListFile } from './list-file'

let directory: string
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'exam-word-list-'))
})
afterEach(() => rmSync(directory, { force: true, recursive: true }))

/** A command's exit code and what it printed; asking for a database fails the test. */
async function run(...args: string[]) {
  const lines: string[] = []
  const payload = vi.fn(() => Promise.reject(new Error('asked for a database')))
  const code = await runExamWordListCommand(args, { payload, print: (line) => lines.push(line) })
  return { asked: payload.mock.calls.length, code, output: lines.join('\n') }
}

test('check passes the example and needs no database', async () => {
  const { asked, code, output } = await run('check', exampleListFile)
  expect(output).toBe('24 list entries read: 0 errors.')
  expect({ asked, code }).toEqual({ asked: 0, code: 0 })
})

test.each(['check', 'import'])('%s fails on a broken file, names the line and the field, and needs no database', async (command) => {
  const file = path.join(directory, 'list.csv')
  writeFileSync(file, 'lemma,wordType,topics,word\nMiete,noun,wohnen\nArzt,nomen,gesundheit\n')
  const { asked, code, output } = await run(command, file)
  expect(output).toContain('line 3: error: wordType is "nomen"')
  if (command === 'import') expect(output).toContain('Nothing was imported.')
  expect({ asked, code }).toEqual({ asked: 0, code: 1 })
})

test('a file must be named', async () => {
  await expect(run('check')).rejects.toThrow('pnpm exam-words:check <file>')
  await expect(run('import', 'a', 'b')).rejects.toThrow('pnpm import:exam-words <file>')
})
