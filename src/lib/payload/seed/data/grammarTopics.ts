/**
 * The seed's links for the imported grammar topics. The grammar topics
 * themselves come from the seed fixture (Wörter); these are the links
 * Vashabid adds and Wörter has no counterpart for: the words that show a
 * topic (they link back from the word page) and the topic tags of the browse
 * filter. Carried over from Vashabid's old seed topics through the mapping
 * in `seed-replacement.ts`; "Perfekt mit haben und sein" became two topics.
 */
export interface GrammarTopicLinkSeed {
  /** Wörter's topic id. */
  topic: string
  topicSlugs: readonly string[]
  /** Headword slugs; words outside the fixture are dropped and reported. */
  wordSlugs: readonly string[]
}

export const grammarTopicLinkSeeds: readonly GrammarTopicLinkSeed[] = [
  { topic: 'articles', topicSlugs: ['grammatik'], wordSlugs: ['der-artikel', 'das-brot', 'der-bahnhof'] },
  { topic: 'accusative', topicSlugs: ['grammatik', 'essen-und-trinken'], wordSlugs: ['essen', 'trinken', 'das-brot'] },
  { topic: 'personal-pronouns', topicSlugs: ['grammatik'], wordSlugs: ['lernen', 'machen'] },
  { topic: 'present-regular', topicSlugs: ['grammatik'], wordSlugs: ['machen', 'lernen', 'arbeiten'] },
  { topic: 'modal-verbs', topicSlugs: ['grammatik'], wordSlugs: ['machen', 'essen', 'lernen'] },
  { topic: 'perfekt-haben', topicSlugs: ['grammatik'], wordSlugs: ['machen', 'arbeiten'] },
  { topic: 'perfekt-sein', topicSlugs: ['grammatik'], wordSlugs: ['reisen'] },
  { topic: 'separable-verbs', topicSlugs: ['grammatik', 'arbeit-und-studium'], wordSlugs: ['arbeiten', 'machen'] },
  { topic: 'relative-clauses', topicSlugs: ['grammatik'], wordSlugs: ['der-termin', 'der-bahnhof'] },
]
