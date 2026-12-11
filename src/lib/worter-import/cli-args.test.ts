import { describe, expect, test } from 'vitest'

import { formatImportRun, parseCommand } from './cli-args'

describe('Wörter import commands', () => {
  test('reads each command and its options, with git-ignored defaults', () => {
    expect(parseCommand(['import'])).toEqual({ kind: 'import', out: '.worter-import/bundle' })
    expect(parseCommand(['prepare'])).toEqual({ kind: 'prepare', out: '.worter-import/bundle' })
    expect(parseCommand(['prepare', '--out', 'tmp/b'])).toEqual({ kind: 'prepare', out: 'tmp/b' })
    expect(parseCommand(['load', 'tmp/b'])).toEqual({ bundle: 'tmp/b', kind: 'load' })
    // Batch 1 plus das Okay (rank 529), a word without English terms, and
    // the nouns #20 shows: die Frau, das Mädchen (a gender rule), der Moment
    // (an exception to one); sich freuen, the reflexive verb #21 shows; and
    // anfangen, the separable verb search finds by fängt an (#29).
    expect(parseCommand(['fixture'])).toEqual({
      batches: [1],
      extraImportKeys: [
        'Okay|noun',
        'Frau|noun',
        'Mädchen|noun',
        'Moment|noun',
        'freuen|verb',
        'anfangen|verb',
        'Angst|noun',
        'ängstlich|adjective',
        'Angsthase|noun',
        'leid|adjective',
        // schön (rank 120) and batch 1's schon are easily confused (#33).
        'schön|adjective',
      ],
      // The phrases whose words the fixture all holds, and leid's main phrase (#26).
      extraPhrases: ['es tut mir leid'],
      // A1's topics, and the B1 topic a seed scenario practises, each with
      // the topics it builds on.
      grammarSubset: { cefrLevels: ['A1'], extraTopics: ['relative-clauses'] },
      kind: 'fixture',
      out: 'src/lib/worter-import/fixture',
      // Batch 1's reading sentences, and batch 10's for its reading page (#34).
      readingBatches: [1, 10],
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
            loaded: 15033,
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
        'words: 15033 in bundle, 15033 loaded, 15033 created, 0 updated, 0 archived, 0 untouched, 0 conflicts',
      ].join('\n'),
    )
  })

  test('prints how long preparing, the bundle files and each collection took', () => {
    expect(
      formatImportRun({
        bundleDurationMs: 12_340,
        counts: [
          {
            archived: 0,
            collection: 'words',
            conflicts: 0,
            created: 15033,
            durationMs: 481_000,
            inBundle: 15033,
            loaded: 15033,
            untouched: 0,
            updated: 0,
          },
        ],
        durationMs: 754_300,
        prepareDurationMs: 65_000,
        worterVersion: 'db-2026-11-28-examples-cefr',
      }),
    ).toBe(
      [
        'Wörter import of db-2026-11-28-examples-cefr finished in 12 min 34 s.',
        'Before the load: prepare 1 min 5 s, bundle files 12.3 s.',
        'words: 15033 in bundle, 15033 loaded, 15033 created, 0 updated, 0 archived, 0 untouched, 0 conflicts, in 8 min 1 s',
      ].join('\n'),
    )
  })

  test('a load of a prepared bundle prints only reading the bundle files before the load', () => {
    expect(
      formatImportRun({ bundleDurationMs: 900, durationMs: 1_500, prepareDurationMs: null, worterVersion: 'db-test' }),
    ).toBe(['Wörter import of db-test finished in 1.5 s.', 'Before the load: bundle files 0.9 s.'].join('\n'))
  })

  test('lists the import conflicts and the archived documents, marking edited ones', () => {
    expect(
      formatImportRun({
        archived: [
          { collection: 'words', edited: false, importKey: 'euch|pronoun', title: 'euch' },
          { collection: 'words', edited: true, importKey: 'Okay|noun', title: 'das Okay' },
        ],
        conflicts: [{ collection: 'words', importKey: 'Mann|noun', title: 'der Mann' }],
        counts: [
          {
            archived: 2,
            collection: 'words',
            conflicts: 1,
            created: 0,
            inBundle: 2,
            loaded: 2,
            untouched: 1,
            updated: 0,
          },
        ],
        durationMs: 1_500,
        worterVersion: 'db-test',
      }),
    ).toBe(
      [
        'Wörter import of db-test finished in 1.5 s.',
        'words: 2 in bundle, 2 loaded, 0 created, 0 updated, 2 archived, 1 untouched, 1 conflicts',
        'Import conflicts (edited documents Wörter changed, left as they are):',
        '  words der Mann (Mann|noun)',
        'Archived (no longer in this Wörter version):',
        '  words euch (euch|pronoun)',
        '  words das Okay (Okay|noun), edited',
      ].join('\n'),
    )
  })
})

describe('console summary: warnings', () => {
  test('lists what did not come in cleanly', () => {
    expect(
      formatImportRun({
        durationMs: 1_500,
        warnings: [
          {
            kind: 'explanation',
            message: 'Explanation 1: Markdown left as text: "**Wolfgang **hat…"',
            title: 'Perfekt with haben',
          },
          {
            kind: 'scenario-link',
            message: 'Dropped the link to the word der-termin: no imported word has this slug',
            title: 'Termin beim Arzt',
          },
        ],
        worterVersion: 'db-test',
      }),
    ).toBe(
      [
        'Wörter import of db-test finished in 1.5 s.',
        'Warnings (fix by hand where needed):',
        '  grammar explanation Perfekt with haben: Explanation 1: Markdown left as text: "**Wolfgang **hat…"',
        '  seed scenario link Termin beim Arzt: Dropped the link to the word der-termin: no imported word has this slug',
      ].join('\n'),
    )
  })
})
