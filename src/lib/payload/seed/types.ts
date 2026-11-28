export interface SeedSummary {
  created: number
  unchanged: number
  updated: number
}

/** A seed's link to a word that is not among the fixture words, so it was dropped. */
export interface DroppedWordLink {
  seed: string
  word: string
}

/**
 * Seeds that link to words keep the links whose headword slug exists among
 * the fixture words and report the others (the full relink is #30).
 */
export interface WordLinkingSeedSummary extends SeedSummary {
  droppedWordLinks: DroppedWordLink[]
}
