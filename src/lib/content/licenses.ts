import { cleanText } from './text'

/** A stretch of a license text; `url` where it names a license with a deed of its own. */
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

function deedOf([, terms, version, country, gnu, gnuVersion]: RegExpMatchArray): null | string {
  if (gnu) return GNU_DEEDS[`${gnu} ${gnuVersion}`] ?? null
  if (!version) return 'https://creativecommons.org/publicdomain/zero/1.0/'
  const ported = country ? `${country.toLowerCase()}/` : ''
  return `https://creativecommons.org/licenses/by${(terms ?? '').toLowerCase()}/${version}/${ported}`
}

/** A license text, every word kept, with each license it names linked to its deed. */
export function licenseParts(text: string): LicensePart[] {
  const parts: LicensePart[] = []
  let last = 0
  for (const match of text.matchAll(LICENSE)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), url: null })
    parts.push({ text: match[0], url: deedOf(match) })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), url: null })
  return parts
}

/** The deed of a license given by its name alone; null for any other text. */
export function licenseDeed(name: null | string | undefined): null | string {
  const parts = licenseParts(cleanText(name) ?? '')
  return parts.length === 1 ? parts[0].url : null
}
