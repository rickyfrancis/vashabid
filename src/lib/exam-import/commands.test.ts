// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { runExamCommand } from './commands'
import { bundleCopy } from './test-support/bundle-copy'

let copy: ReturnType<typeof bundleCopy>
beforeEach(() => {
  copy = bundleCopy()
})
afterEach(() => copy.drop())

/** A command's exit code and what it printed; asking for a database fails the test. */
async function run(...args: string[]) {
  const lines: string[] = []
  const payload = vi.fn(() => Promise.reject(new Error('asked for a database')))
  const code = await runExamCommand(args, { payload, print: (line) => lines.push(line) })
  return { asked: payload.mock.calls.length, code, output: lines.join('\n') }
}

test('check lists what it finds per file and passes a folder with warnings only', async () => {
  const { asked, code, output } = await run('check', copy.directory)
  expect(output).toBe(
    'forms/form-99.json\n' +
      '  warning: tasks has no tasks of hoeren-1, hoeren-2, hoeren-3, lesen-3, schreiben, sprechen-2\n' +
      '13 exam tasks, 1 exam forms and 4 exam phrases read: 0 errors, 1 warnings.',
  )
  expect({ asked, code }).toEqual({ asked: 0, code: 0 })
})

test.each(['check', 'import'])('%s fails on a broken folder, names the file and the field, and needs no database', async (command) => {
  copy.change('tasks/beispiel-lesen-1.json', (task) => delete task.items[0].explanation)
  const { asked, code, output } = await run(command, copy.directory)
  expect(output).toContain('tasks/beispiel-lesen-1.json\n  error: items[0].explanation is missing')
  expect({ asked, code }).toEqual({ asked: 0, code: 1 })
})

test('a folder must be named', async () => {
  await expect(run('check')).rejects.toThrow('pnpm exam:check <folder>')
  await expect(run('import', 'a', 'b')).rejects.toThrow('pnpm import:exam <folder>')
})
