/**
 * Mistakes that come back (#161), pure: grammar topics named by the corrections of letters and by wrong items, and the
 * criteria of Schreiben and Sprechen judged below B1. Once is no pattern; twice is.
 */

export interface GrammarTopicLink {
  name: string
  slug: string
}

export type MistakeSource = 'item' | 'letter'

/** A criterion a grade judged; `belowB1` when it was judged lower than B1. */
export interface JudgedCriterion {
  area: 'schreiben' | 'sprechen'
  belowB1: boolean
  criterion: string
}

export interface FrequentMistakes {
  kinds: { area: JudgedCriterion['area']; criterion: string; times: number }[]
  /** `cards`: the learner's mistake cards of the topic (#147). */
  topics: { cards: number; sources: MistakeSource[]; times: number; topic: GrammarTopicLink }[]
}

/** How often something has to come back to be shown, and how many of each are shown. */
export const RECURS = 2
const SHOWN = 5

export function frequentMistakes({ criteria, mistakeCards, topics }: {
  criteria: readonly JudgedCriterion[]
  /** By the slug of the grammar topic. */
  mistakeCards: ReadonlyMap<string, number>
  topics: readonly { source: MistakeSource; topic: GrammarTopicLink }[]
}): FrequentMistakes {
  const byTopic = new Map<string, FrequentMistakes['topics'][number]>()
  for (const { source, topic } of topics) {
    const counted = byTopic.get(topic.slug) ?? { cards: mistakeCards.get(topic.slug) ?? 0, sources: [], times: 0, topic }
    counted.times += 1
    if (!counted.sources.includes(source)) counted.sources.push(source)
    byTopic.set(topic.slug, counted)
  }
  const byKind = new Map<string, FrequentMistakes['kinds'][number]>()
  for (const { area, belowB1, criterion } of criteria) {
    if (!belowB1) continue
    const key = `${area} ${criterion}`
    const counted = byKind.get(key) ?? { area, criterion, times: 0 }
    counted.times += 1
    byKind.set(key, counted)
  }
  const often = <T extends { times: number }>(all: Iterable<T>) => [...all].filter(({ times }) => times >= RECURS).sort((a, b) => b.times - a.times).slice(0, SHOWN)
  return { kinds: often(byKind.values()), topics: often(byTopic.values()) }
}
