import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, test } from 'vitest'

import sources from './fixture/sources.json'

const root = process.cwd()
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), 'utf8')

describe("the seed fixture's license note", () => {
  test.each(sources.map((source) => [source.name, source] as const))('credits %s', (_name, source) => {
    const note = read('src/lib/worter-import/fixture/LICENSE.md')

    expect(note).toContain(`[${source.name}](${source.url})`)
    expect(note).toContain(source.license)
    expect(note).toContain(source.attribution)
  })

  test('is pointed to where the repository states its license', () => {
    expect(read('README.md')).toContain('(src/lib/worter-import/fixture/LICENSE.md)')
  })
})
