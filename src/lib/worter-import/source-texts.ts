import type { DatabaseSync } from 'node:sqlite'

import { cleanText, httpsLink } from '@/lib/content'

/**
 * Wörter's license, attribution and author texts as readers see them (#97).
 * Some of Wörter's point at its own tables and files ("Speaker in
 * examples.audio_by"), which mean nothing to a reader. Those have a text
 * written by hand here, kept by Wörter's exact words: when Wörter rewrites
 * one, the old text no longer stands in for it.
 */
const WRITTEN_BY_HAND = new Map([
  [
    'Tatoeba contributors (sentence IDs in examples.source_id; https://tatoeba.org/sentences/show/{id})',
    'Tatoeba contributors',
  ],
  [
    'Tatoeba contributors (sentence IDs in grammar_exercises.source_id; https://tatoeba.org/sentences/show/{id})',
    'Tatoeba contributors',
  ],
  [
    'Tatoeba contributors (sentence in source_id); gap-fill made by Wörter (build/06_build_grammar.py)',
    'Tatoeba contributors; gap-fill made by Wörter',
  ],
  [
    'Per recording (examples.audio_license): CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked',
    'Per recording: CC BY 4.0 or CC BY-NC 4.0. Recordings with no license are not linked',
  ],
  [
    'Speaker in examples.audio_by, attribution link in examples.audio_attribution_url',
    'The speaker named next to each recording',
  ],
  [
    'OpenSubtitles.org; P. Lison and J. Tiedemann (2016), OpenSubtitles2016, LREC 2016; J. Tiedemann (2012), Parallel Data, Tools and Interfaces in OPUS, LREC 2012. examples.source_id is the line number in the v2024 de-en Moses files',
    'OpenSubtitles.org; P. Lison and J. Tiedemann (2016), OpenSubtitles2016, LREC 2016; J. Tiedemann (2012), Parallel Data, Tools and Interfaces in OPUS, LREC 2012',
  ],
  [
    'Wortschatz Leipzig / Leipzig Corpora Collection. D. Goldhahn, T. Eckart, U. Quasthoff: Building Large Monolingual Dictionaries at the Leipzig Corpora Collection: From 100 to 200 Languages. LREC 2012. Original article in examples.source_url',
    'Wortschatz Leipzig / Leipzig Corpora Collection. D. Goldhahn, T. Eckart, U. Quasthoff: Building Large Monolingual Dictionaries at the Leipzig Corpora Collection: From 100 to 200 Languages. LREC 2012',
  ],
  [
    'GPL-3.0-or-later (the program); the IPA is its output, stored in build/data/ipa_espeak.json',
    'GPL-3.0-or-later (the program); the IPA is its output',
  ],
  [
    'Per exercise (grammar_exercises.license); only open licenses kept',
    'Per exercise, named under each; only open licenses kept',
  ],
  ['ZUM.de, authors in grammar_exercises.author', 'ZUM.de and the authors named under each exercise'],
])

/** Pages that moved after Wörter noted them, by Wörter's address. A new address from Wörter is used as it is. */
const MOVED_PAGES = new Map([
  // OPUS rearranged its site; the old address answers 404 (checked 2026-12-15).
  [
    'https://opus.nlpl.eu/OpenSubtitles/de&en/v2024/OpenSubtitles',
    'https://opus.nlpl.eu/datasets/OpenSubtitles?pair=de&en',
  ],
])

/** A source's page: https only, where it is now. */
export function sourcePage(url: null | string): null | string {
  const link = httpsLink(url)
  return link && (MOVED_PAGES.get(link) ?? link)
}

/** A bracket with the space before it: `… (sentence in source_id)`. */
const BRACKET = /\s*\([^()]*\)/g

/** Reads a source's texts: what a reader may see of one, or null. */
export type SourceTextReader = (text: null | string) => null | string

/**
 * A reader of Wörter's source texts that knows the database's own names: its
 * tables and columns (`examples.audio_by`, `grammar_exercises`, `source_id`;
 * a single word such as `examples` counts only with its column) and the files
 * it is built from (`build/…`). A text with one of them is replaced by the
 * one written by hand; without one, a bracket that holds a name is cut, and a
 * text that still holds one is left out.
 */
export function sourceTextReader(database: DatabaseSync): SourceTextReader {
  const columns = database
    .prepare(
      `SELECT m.name AS "table", c.name AS "column" FROM sqlite_master m JOIN pragma_table_info(m.name) c
       WHERE m.type = 'table'`,
    )
    .all() as unknown as { column: string; table: string }[]
  const names = new Set<string>()
  for (const { column, table } of columns) {
    names.add(`${table}.${column}`)
    for (const name of [table, column]) if (name.includes('_')) names.add(name)
  }
  const holdsName = (text: string) =>
    /\bbuild\/\S/.test(text) || (text.match(/\w+(?:\.\w+)*/g) ?? []).some((word) => names.has(word))

  return (value) => {
    const text = cleanText(value)
    if (!text || !holdsName(text)) return text
    const written = WRITTEN_BY_HAND.get(text)
    if (written) return written
    const cut = text.replace(BRACKET, (bracket) => (holdsName(bracket) ? '' : bracket)).trim()
    return cut === '' || holdsName(cut) ? null : cut
  }
}

/**
 * Whether a text is Wörter's own: no link, and a license that says so ("Own
 * text, written for this database"). Nobody else is to be credited for it.
 */
export function isWorterOwnText({ license, url }: { license: null | string; url: null | string }): boolean {
  return !cleanText(url) && /^own (?:text|list)\b/i.test(cleanText(license) ?? '')
}
