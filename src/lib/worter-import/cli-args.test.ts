import { describe, expect, test } from 'vitest'

import { formatImportRun, parseCommand } from './cli-args'

describe('Wörter import commands', () => {
  test('reads each command and its options, with git-ignored defaults', () => {
    expect(parseCommand(['import'])).toEqual({ kind: 'import', out: '.worter-import/bundle' })
    expect(parseCommand(['prepare'])).toEqual({ kind: 'prepare', out: '.worter-import/bundle' })
    expect(parseCommand(['prepare', '--out', 'tmp/b'])).toEqual({ kind: 'prepare', out: 'tmp/b' })
    expect(parseCommand(['load', 'tmp/b'])).toEqual({ bundle: 'tmp/b', kind: 'load' })
    // Batch 1 plus das Okay (rank 529), a word without English terms.
    expect(parseCommand(['fixture'])).toEqual({
      batches: [1],
      extraImportKeys: ['Okay|noun'],
      kind: 'fixture',
      out: 'src/lib/worter-import/fixture',
    })
  })

  test('refuses an unknown command or a load without a bundle', () => {
    expect(() => parseCommand(['sync'])).toThrow(/Usage/)
    expect(() => parseCommand(['load'])).toThrow(/Usage/)
    expect(() => parseCommand(['prepare', '--out'])).toThrow(/Usage/)
  })

  test('prints the import run as a console summary', () => {
    expect(
      formatImportRun({
        counts: [
          {
            archived: 0,
            collection: 'words',
            conflicts: 0,
            created: 15033,
            inBundle: 15033,
            untouched: 0,
            updated: 0,
          },
        ],
        durationMs: 754_300,
        worterVersion: 'db-2026-11-28-examples-cefr',
      }),
    ).toBe(
      [
        'Wörter import of db-2026-11-28-examples-cefr finished in 12 min 34 s.',
        'words: 15033 in bundle, 15033 created, 0 updated, 0 archived, 0 untouched, 0 conflicts',
      ].join('\n'),
    )
  })
})
