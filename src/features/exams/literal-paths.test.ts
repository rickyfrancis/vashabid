import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

import { describe, expect, test } from 'vitest'

/**
 * Exam addresses come from the registry through `paths.ts` (#215). An old `/exam` address stands nowhere but where old
 * ones are moved on, tests included; a new one is spelled out only in tests, which state what is expected.
 */
/** Every file of code, new ones not yet added too. Not what is generated from it: the types, and the migrations of the schema. */
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => /\.([cm]?[jt]sx?|json)$/.test(file) && file !== 'payload-types.ts' && !file.startsWith('migrations/') && existsSync(file))

const MOVES_OLD = [
  'src/features/exams/redirects.ts',
  'src/features/exams/redirects.test.ts',
  'src/lib/private-installation/return-address.test.ts',
  'src/features/exams/literal-paths.test.ts',
  'public/sw.js',
  'src/features/installable-app/service-worker.test.ts',
  // Asks the running site for the old addresses.
  'tests/e2e/exams-hub.spec.ts',
  'tests/e2e/exam-study.spec.ts',
]
/** The registry, the helper, the redirects, and the worker, a plain file of the site which can import none of them. */
const SPELLS_NEW = ['src/features/exams/registry.ts', 'src/features/exams/paths.ts', 'src/features/exams/redirects.ts', 'public/sw.js']

/** The folder of the exam's code is no address: `@/features/exam/parts`, `../exam/lid`. */
const code = (file: string) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.replace(/(from |import\(|vi\.mock\(|importActual(<[^(]*)?\()['"][^'"]*['"]/g, '').replace(/(features|lib)\/exam(?![\w-])/g, ''))

// An address as a string, a template, a regular expression or a route glob.
const OLD = /(\\?\/|%2F)exam(?![\w-])|['"`(|]exam\//i
const NEW = /\\?\/exams(?=\\?\/|['"`?#]|\$\{)|['"`(|]exams\//

const found = (pattern: RegExp, allowed: readonly string[], skipTests: boolean) =>
  files
    .filter((file) => !allowed.includes(file) && !(skipTests && (/\.(test|spec)\.tsx?$/.test(file) || file.startsWith('tests/'))))
    .flatMap((file) => code(file).flatMap((line, at) => (pattern.test(line) ? [`${file}:${at + 1}: ${line.trim()}`] : [])))

describe('the addresses of the exams in the code', () => {
  test('none of the old ones is left', () => {
    expect(found(OLD, MOVES_OLD, false).join('\n')).toBe('')
  })

  test('the new ones come from the helper', () => {
    expect(found(NEW, SPELLS_NEW, true)).toEqual([])
  })
})

/** The guard itself: each shape an address takes in code. */
test.each(["`/exams/${key}/words`", "'/exams/' + key", 'href="/exams"', "'/exams/lid'", 'page: /^\\/exams\\/dtz-b1$/', "'exams/dtz-b1/words'"])('%s is a new address spelled out', (line) => {
  expect(line).toMatch(NEW)
})
