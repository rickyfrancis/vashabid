// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { runLidCatalogueCommand } from './commands'
import { exampleCatalogueFolder } from './catalogue'

let directory: string
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'lid-catalogue-'))
})
afterEach(() => rmSync(directory, { force: true, recursive: true }))

/** A command's exit code and what it printed; asking for a database fails the test. */
async function run(...args: string[]) {
  const lines: string[] = []
  const payload = vi.fn(() => Promise.reject(new Error('asked for a database')))
  const code = await runLidCatalogueCommand(args, { payload, print: (line) => lines.push(line) })
  return { asked: payload.mock.calls.length, code, output: lines.join('\n') }
}

test('check passes the example and needs no database', async () => {
  const { asked, code, output } = await run('check', exampleCatalogueFolder)
  expect(output).toBe('10 catalogue questions read: 8 general, 2 for a federal state; 0 errors, 0 warnings.')
  expect({ asked, code }).toEqual({ asked: 0, code: 0 })
})

test.each(['check', 'import'])('%s fails on a broken folder, names the file and the field, and needs no database', async (command) => {
  mkdirSync(path.join(directory, 'questions'))
  writeFileSync(path.join(directory, 'questions/a.json'), JSON.stringify([{ number: 1, topic: 'staat', question: 'Was?', options: ['a', 'b', 'c', 'd'], answer: 'z' }]))
  const { asked, code, output } = await run(command, directory)
  expect(output).toMatch(/questions\/a\.json\n {2}error: \[0\]\.answer /)
  if (command === 'import') expect(output).toContain('Nothing was imported.')
  expect({ asked, code }).toEqual({ asked: 0, code: 1 })
})

test('a folder must be named', async () => {
  await expect(run('check')).rejects.toThrow('pnpm lid:check <folder>')
  await expect(run('import', 'a', 'b')).rejects.toThrow('pnpm import:lid <folder>')
})
