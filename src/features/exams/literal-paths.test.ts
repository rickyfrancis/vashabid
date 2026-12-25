import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test } from 'vitest'

/**
 * Exam addresses come from the registry through `paths.ts` (#215). An old `/exam` address stands nowhere but where old
 * ones are moved on, tests included; a new one is spelled out only in tests, which state what is expected.
 */
const roots = ['app', 'src', 'collections', 'public', 'tests', 'messages', 'proxy.ts', 'next.config.ts']
const files = roots
  .flatMap((root) => (statSync(root).isDirectory() ? readdirSync(root, { recursive: true }).map((file) => join(root, String(file))) : [root]))
  .filter((file) => /\.(tsx?|jsx?|json)$/.test(file))

const MOVES_OLD = [
  'src/features/exams/redirects.ts',
  'src/features/exams/redirects.test.ts',
  'src/features/exams/literal-paths.test.ts',
  'public/sw.js',
  'src/features/installable-app/service-worker.test.ts',
  // Asks the running site for the old addresses.
  'tests/e2e/exams-hub.spec.ts',
  'tests/e2e/exam-study.spec.ts',
]
/** Besides the registry and the helper, the worker is a plain file of the site, which can import neither. */
const SPELLS_NEW = ['src/features/exams/registry.ts', 'src/features/exams/paths.ts', 'public/sw.js']

/** The folder of the exam's code is no address: `@/features/exam/parts`, `../exam/lid`. */
const code = (file: string) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.replace(/(from |import\(|vi\.mock\(|importActual(<[^(]*)?\()['"][^'"]*['"]/g, '').replace(/(features|lib)\/exam(?![\w-])/g, ''))

// An address as a string, a template, a regular expression or a route glob.
const OLD = /(\\?\/|%2F)exam(?![\w-])|['"`(|]exam\//i
const NEW = /\\?\/exams\\?\/(dtz-b1|lid)(?![\w-])|['"`(|]exams\/(dtz-b1|lid)/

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
