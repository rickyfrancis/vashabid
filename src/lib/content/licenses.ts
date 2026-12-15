import { cleanText } from './text'

/** A stretch of a license text; `url` where it names a license with a deed of its own, or is an address itself. */
export interface LicensePart {
  text: string
  url: null | string
}

/**
 * The licenses with one canonical deed, by how Wörter writes them: Creative
 * Commons with a version (and the country it was ported to), CC0, and the GNU
 * licenses. A name without a version points at no single deed, so it has none.
 */
const LICENSE =
  /\bCC BY((?:-(?:NC|SA|ND))*) (1\.0|2\.0|2\.5|3\.0|4\.0)(?!\.?\d)(?: (AT|CH|DE|FR|UK|US)\b)?|\bCC0 1\.0(?!\.?\d)|\b(L?GPL)[ -](2\.0|2\.1|3\.0)(?!\.?\d)(?:(?:-or-later| or later)\b)?/g

const GNU_DEEDS: Record<string, string> = {
  'GPL 2.0': 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html',
  'GPL 3.0': 'https://www.gnu.org/licenses/gpl-3.0.html',
  'LGPL 2.1': 'https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html',
  'LGPL 3.0': 'https://www.gnu.org/licenses/lgpl-3.0.html',
}

/** An address in a license text ("please link to https://…"), without the punctuation after it. */
const ADDRESS = /https:\/\/[^\s<>"']*[^\s<>"'.,;:!?)]/g

function deedOf([, terms, version, country, gnu, gnuVersion]: RegExpMatchArray): null | string {
  if (gnu) return GNU_DEEDS[`${gnu} ${gnuVersion}`] ?? null
  if (!version) return 'https://creativecommons.org/publicdomain/zero/1.0/'
  const ported = country ? `${country.toLowerCase()}/` : ''
  return `https://creativecommons.org/licenses/by${(terms ?? '').toLowerCase()}/${version}/${ported}`
}

/** The text split at every match, each with the link `urlOf` gives it; no word is lost. */
function splitAt(text: string, pattern: RegExp, urlOf: (match: RegExpMatchArray) => null | string): LicensePart[] {
  const parts: LicensePart[] = []
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), url: null })
    parts.push({ text: match[0], url: urlOf(match) })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), url: null })
  return parts
}

/** A license text, every word kept, with each license it names linked to its deed and each address to itself. */
export function licenseParts(text: string): LicensePart[] {
  return splitAt(text, ADDRESS, (match) => match[0]).flatMap((part) =>
    part.url ? [part] : splitAt(part.text, LICENSE, deedOf),
  )
}

/** The deed of a license given by its name alone; null for any other text. */
export function licenseDeed(name: null | string | undefined): null | string {
  const parts = splitAt(cleanText(name) ?? '', LICENSE, deedOf)
  return parts.length === 1 ? parts[0].url : null
}
