import type { CollectionCounts } from './load'
import type { GrammarSubset } from './prepare-grammar-topics'

/** Prepared bundles and downloads go here by default (git-ignored). */
export const WORK_DIRECTORY = '.worter-import'
export const DEFAULT_BUNDLE_DIRECTORY = `${WORK_DIRECTORY}/bundle`
export const DOWNLOAD_CACHE_DIRECTORY = `${WORK_DIRECTORY}/downloads`
/** The checked-in seed fixture `pnpm seed` loads. */
export const SEED_FIXTURE_DIRECTORY = 'src/lib/worter-import/fixture'
export const SEED_FIXTURE_BATCHES = [1] as const
/**
 * Words added to batch 1 so the fixture covers what batch 1 lacks: das Okay
 * (rank 529) has no English terms, like 379 Wörter words; die Frau (all four
 * cases in both numbers), das Mädchen (follows the -chen gender rule) and der
 * Moment (an exception to the -ment rule) show noun forms; sich freuen (rank
 * 387) shows a reflexive verb with its prepositions; anfangen (rank 295) is
 * the separable verb search finds by fängt an; die Angst (rank 232) shows a
 * fixed preposition (vor + Dat) and collocations, and links to ängstlich (a
 * member of its family) and der Angsthase (a compound, built from Angst +
 * Hase) (#25); leid (rank 145) has a main phrase, es tut mir leid (#26);
 * schön (rank 120) is easily confused with batch 1's schon, through their
 * grammar mistakes (#33).
 */
export const SEED_FIXTURE_EXTRA_WORDS = [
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
  'schön|adjective',
] as const

/**
 * Phrases added to those whose words the fixture all holds (#26): leid's
 * main phrase, whose leidtun is not in the fixture.
 */
export const SEED_FIXTURE_EXTRA_PHRASES = ['es tut mir leid'] as const
/**
 * The fixture's grammar topics: every A1 topic, and relative clauses (B1),
 * which a seed scenario practises, each with the topics it builds on.
 */
export const SEED_FIXTURE_GRAMMAR: GrammarSubset = {
  cefrLevels: ['A1'],
  extraTopics: ['relative-clauses'],
}

/** The batches whose reading sentences the fixture holds: batch 1's, and batch 10's for its reading page (#34). */
export const SEED_FIXTURE_READING_BATCHES = [1, 10] as const

export type ImportCommand =
  | {
      batches: number[]
      extraImportKeys: string[]
      extraPhrases: string[]
      grammarSubset: GrammarSubset
      kind: 'fixture'
      out: string
      readingBatches: number[]
    }
  | { bundle: string; kind: 'load' }
  | { kind: 'import'; out: string }
  | { kind: 'prepare'; out: string }

const USAGE = `Usage:
  import:worter                       prepare and load
  import:worter:prepare [--out <dir>] prepare a bundle only
  import:worter:load <bundle>         load a prepared bundle
  import:worter:fixture               prepare the seed fixture (batch 1 + a few words and their phrases, A1 grammar + relative clauses, reading batches 1 and 10)`

function readOut(options: string[]): string {
  if (options.length === 0) return DEFAULT_BUNDLE_DIRECTORY
  if (options[0] === '--out' && options[1] && options.length === 2) return options[1]
  throw new Error(USAGE)
}

export function parseCommand(argv: readonly string[]): ImportCommand {
  const [kind, ...options] = argv
  switch (kind) {
    case 'import':
    case 'prepare':
      return { kind, out: readOut(options) }
    case 'load':
      if (options.length !== 1) throw new Error(USAGE)
      return { bundle: options[0], kind }
    case 'fixture':
      if (options.length !== 0) throw new Error(USAGE)
      return {
        batches: [...SEED_FIXTURE_BATCHES],
        extraImportKeys: [...SEED_FIXTURE_EXTRA_WORDS],
        extraPhrases: [...SEED_FIXTURE_EXTRA_PHRASES],
        grammarSubset: {
          cefrLevels: [...SEED_FIXTURE_GRAMMAR.cefrLevels],
          extraTopics: [...SEED_FIXTURE_GRAMMAR.extraTopics],
        },
        kind,
        out: SEED_FIXTURE_DIRECTORY,
        readingBatches: [...SEED_FIXTURE_READING_BATCHES],
      }
    default:
      throw new Error(USAGE)
  }
}

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

interface ListedDocument {
  collection: string
  edited?: boolean | null
  importKey: string
  title: string
}

const listed = (entry: ListedDocument) =>
  `  ${entry.collection} ${entry.title} (${entry.importKey})${entry.edited ? ', edited' : ''}`

const warningKinds: Record<string, string> = {
  explanation: 'grammar explanation',
  'scenario-link': 'seed scenario link',
}

/** What happened before the load: preparing (none for a prepared bundle) and the bundle files. */
function phasesLine(run: { bundleDurationMs?: null | number; prepareDurationMs?: null | number }): string[] {
  const phases = [
    ...(run.prepareDurationMs == null ? [] : [`prepare ${formatDuration(run.prepareDurationMs)}`]),
    ...(run.bundleDurationMs == null ? [] : [`bundle files ${formatDuration(run.bundleDurationMs)}`]),
  ]
  return phases.length > 0 ? [`Before the load: ${phases.join(', ')}.`] : []
}

export function formatImportRun(run: {
  archived?: null | ListedDocument[]
  bundleDurationMs?: null | number
  conflicts?: null | ListedDocument[]
  counts?: null | (CollectionCounts & { collection: string; durationMs?: null | number; loaded: number })[]
  durationMs: number
  prepareDurationMs?: null | number
  warnings?: null | { kind: string; message: string; title: string }[]
  worterVersion: string
}): string {
  const conflicts = run.conflicts ?? []
  const archived = run.archived ?? []
  const warnings = run.warnings ?? []
  return [
    `Wörter import of ${run.worterVersion} finished in ${formatDuration(run.durationMs)}.`,
    ...phasesLine(run),
    ...(run.counts ?? []).map(
      (c) =>
        `${c.collection}: ${c.inBundle} in bundle, ${c.loaded} loaded, ${c.created} created, ${c.updated} updated, ${c.archived} archived, ${c.untouched} untouched, ${c.conflicts} conflicts` +
        (c.durationMs == null ? '' : `, in ${formatDuration(c.durationMs)}`),
    ),
    ...(conflicts.length > 0
      ? [
          'Import conflicts (edited documents Wörter changed, left as they are):',
          ...conflicts.map((entry) => listed({ ...entry, edited: false })),
        ]
      : []),
    ...(archived.length > 0
      ? ['Archived (no longer in this Wörter version):', ...archived.map(listed)]
      : []),
    ...(warnings.length > 0
      ? [
          'Warnings (fix by hand where needed):',
          ...warnings.map(
            (warning) =>
              `  ${warningKinds[warning.kind] ?? warning.kind} ${warning.title}: ${warning.message}`,
          ),
        ]
      : []),
  ].join('\n')
}
