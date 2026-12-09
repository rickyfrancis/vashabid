import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import type { FormLookup, LinkCandidate } from '@/features/token-links'
import { seedFixtureDirectory } from '../payload/seed/seedFixtureWords'

/**
 * The slice of Wörter's form lookup some sentences asked for: every form and
 * split form the linker looked up, with the words it found. Replayed, it links
 * those sentences as the whole lookup does, without the Wörter database, so a
 * test can run the current linker over the seed fixture (whose sentences link
 * to Wörter words outside it). A linker change that asks for new forms finds
 * nothing for them until the fixture is made again.
 */
export interface RecordedFormLookup {
  forms: Record<string, string[]>
  splitForms: Record<string, string[]>
  words: Record<string, Omit<LinkCandidate<string>, 'ref'>>
}

/** Where the seed fixture keeps its recorded lookup. */
export const FIXTURE_FORM_LOOKUP_FILE = 'form-lookup.json'

/** A lookup that answers as `lookup` does and records what it was asked. */
export function recordingFormLookup(lookup: FormLookup<string>): {
  lookup: FormLookup<string>
  recorded: () => RecordedFormLookup
} {
  const recorded: RecordedFormLookup = { forms: {}, splitForms: {}, words: {} }
  const remember = (index: Record<string, string[]>, key: string, candidates: readonly LinkCandidate<string>[]) => {
    index[key] = candidates.map(({ ref, ...candidate }) => {
      recorded.words[ref] = candidate
      return ref
    })
    return candidates
  }
  return {
    lookup: {
      verbsWithSplitForm: (finite, particle) =>
        remember(recorded.splitForms, `${finite} ${particle}`, lookup.verbsWithSplitForm(finite, particle)),
      wordsWithForm: (form) => remember(recorded.forms, form, lookup.wordsWithForm(form)),
    },
    recorded: () => sortedKeys(recorded),
  }
}

/** The recorded lookup, answering what was recorded and nothing else. */
export function replayedFormLookup(recorded: RecordedFormLookup): FormLookup<string> {
  const candidates = (refs: string[] | undefined) => (refs ?? []).map((ref) => ({ ...recorded.words[ref], ref }))
  return {
    verbsWithSplitForm: (finite, particle) => candidates(recorded.splitForms[`${finite} ${particle}`]),
    wordsWithForm: (form) => candidates(recorded.forms[form]),
  }
}

export function writeFixtureFormLookup(directory: string, recorded: RecordedFormLookup): void {
  writeFileSync(path.join(directory, FIXTURE_FORM_LOOKUP_FILE), `${JSON.stringify(recorded, null, 2)}\n`)
}

export function readFixtureFormLookup(directory = seedFixtureDirectory): RecordedFormLookup {
  return JSON.parse(readFileSync(path.join(directory, FIXTURE_FORM_LOOKUP_FILE), 'utf8')) as RecordedFormLookup
}

/** Sorted keys: the file diffs cleanly when the fixture is made again. */
function sortedKeys(recorded: RecordedFormLookup): RecordedFormLookup {
  const sorted = <Value>(record: Record<string, Value>) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  return { forms: sorted(recorded.forms), splitForms: sorted(recorded.splitForms), words: sorted(recorded.words) }
}
