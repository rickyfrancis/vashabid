import {
  WORD_PLACEHOLDER,
  urlPatternProblem,
  type OutsideLinkKind,
  type OutsideLinkTemplate,
} from './templates'

/** One outside link of a word, ready to open. */
export interface OutsideLink {
  licenseNote: null | string
  name: string
  note: null | string
  url: string
}

export interface OutsideLinkGroup {
  kind: OutsideLinkKind
  links: OutsideLink[]
}

/** What a word gives the templates: its lemma (no article) and its own DWDS link. */
export interface OutsideLinkWord {
  dwdsUrl: null | string
  lemma: string
}

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

/** A DWDS dictionary entry (`https://www.dwds.de/wb/{w}`): the word's own DWDS link replaces it. */
function isDwdsEntry(urlPattern: string): boolean {
  try {
    const url = new URL(urlPattern.replace(WORD_PLACEHOLDER, 'wort'))
    return (url.hostname === 'www.dwds.de' || url.hostname === 'dwds.de') && url.pathname.startsWith('/wb/')
  } catch {
    return false
  }
}

function fill(template: OutsideLinkTemplate, word: OutsideLinkWord, lemma: string): string {
  if (word.dwdsUrl && isHttps(word.dwdsUrl) && isDwdsEntry(template.urlPattern)) return word.dwdsUrl
  return template.urlPattern.split(WORD_PLACEHOLDER).join(encodeURIComponent(lemma))
}

/**
 * The outside links of a word: each shown template with `{w}` replaced by
 * the word's lemma, URL-encoded (schön → sch%C3%B6n); the DWDS dictionary
 * template by the word's own DWDS link where it has one (right for
 * homographs). Grouped by kind, groups and links in the templates' order. A
 * template with an unusable pattern is left out.
 */
export function fillOutsideLinks(
  templates: readonly OutsideLinkTemplate[],
  word: OutsideLinkWord,
): OutsideLinkGroup[] {
  const lemma = word.lemma.trim()
  if (!lemma) return []
  const groups = new Map<OutsideLinkKind, OutsideLink[]>()
  for (const template of templates) {
    if (!template.shown || urlPatternProblem(template.urlPattern) !== null) continue
    const links = groups.get(template.kind) ?? []
    links.push({
      licenseNote: template.licenseNote,
      name: template.name,
      note: template.note,
      url: fill(template, word, lemma),
    })
    groups.set(template.kind, links)
  }
  return [...groups].map(([kind, links]) => ({ kind, links }))
}
