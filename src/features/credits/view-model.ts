import { cleanText, httpsLink } from '@/lib/content'

/** The outside page a grammar explanation comes from, as the topic's page credits it (#97, ADR 0007). */
export interface ExplanationCredit {
  license: null | string
  title: null | string
  url: null | string
}

/** Who wrote a grammar exercise, as the exercise player credits it (#97, ADR 0007). */
export interface ExerciseCredit {
  author: null | string
  license: null | string
  url: null | string
  /** The linked page shows the exercise's answer: link it only after the learner has answered. */
  urlShowsAnswer: boolean
}

interface StoredCredit {
  sourceLicense?: null | string
  sourceUrl?: null | string
}

/** The fields of an exercise `toExerciseCredit` reads, for a repository's `select`. */
export const exerciseCreditSelect = { sourceAuthor: true, sourceLicense: true, sourceUrl: true } as const

/** A Tatoeba sentence's page, in any interface language: it shows the sentence a gap-fill was made from. */
const TATOEBA_SENTENCE = /^https:\/\/tatoeba\.org\/(?:[a-z-]+\/)?sentences\/show\//i

/** A stored explanation's credit; null for one of our own. */
export function toExplanationCredit(row: StoredCredit & { sourceTitle?: null | string }): ExplanationCredit | null {
  const credit = {
    license: cleanText(row.sourceLicense),
    title: cleanText(row.sourceTitle),
    url: httpsLink(row.sourceUrl),
  }
  return credit.license || credit.title || credit.url ? credit : null
}

/** A stored exercise's credit; null for one of our own. */
export function toExerciseCredit(exercise: StoredCredit & { sourceAuthor?: null | string }): ExerciseCredit | null {
  const credit = {
    author: cleanText(exercise.sourceAuthor),
    license: cleanText(exercise.sourceLicense),
    url: httpsLink(exercise.sourceUrl),
  }
  if (!credit.author && !credit.license && !credit.url) return null
  return { ...credit, urlShowsAnswer: credit.url !== null && TATOEBA_SENTENCE.test(credit.url) }
}
