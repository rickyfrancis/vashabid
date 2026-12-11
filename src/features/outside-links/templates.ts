/**
 * Outside link templates (#28): links to dictionaries, corpora, video,
 * translation and pronunciation sites, filled per word. A template's URL
 * pattern holds `{w}` once, which the word's lemma replaces.
 */
export const outsideLinkKinds = ['dictionary', 'corpus', 'video', 'translation', 'audio'] as const

export type OutsideLinkKind = (typeof outsideLinkKinds)[number]

export const outsideLinkKindNames: Record<OutsideLinkKind, string> = {
  audio: 'Audio',
  corpus: 'Corpus',
  dictionary: 'Dictionary',
  translation: 'Translation',
  video: 'Video',
}

/** Where the word goes in a URL pattern. */
export const WORD_PLACEHOLDER = '{w}'

export interface OutsideLinkTemplate {
  kind: OutsideLinkKind
  licenseNote: null | string
  name: string
  note: null | string
  shown: boolean
  urlPattern: string
}

export function isOutsideLinkKind(value: unknown): value is OutsideLinkKind {
  return (outsideLinkKinds as readonly unknown[]).includes(value)
}

/**
 * What is wrong with a URL pattern, or null when it is usable: it must be an
 * https link with exactly one `{w}`.
 */
export function urlPatternProblem(pattern: string): null | string {
  const placeholders = pattern.split(WORD_PLACEHOLDER).length - 1
  if (placeholders !== 1) {
    return `A URL pattern needs exactly one ${WORD_PLACEHOLDER} where the word goes (this one has ${placeholders}).`
  }
  try {
    if (new URL(pattern.replace(WORD_PLACEHOLDER, 'wort')).protocol === 'https:') return null
  } catch {
    // Not a URL at all.
  }
  return 'A URL pattern must be a link starting with https://.'
}
