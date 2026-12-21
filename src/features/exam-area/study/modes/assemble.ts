import type { StudyLetter } from '@/features/exam/study-types'

/** Where a sentence of the letter belongs: the opening, one of the four points or the closing. */
export type Place = 'closing' | 'opening' | 1 | 2 | 3 | 4
export const places: Place[] = ['opening', 1, 2, 3, 4, 'closing']
export type AssembleItem = { german: string; id: string; place: Place }
/** The sentences placed so far, in the order the learner put them, by place. */
export type Placed = Partial<Record<Place, string[]>>

/** The opening, the point sentences and the closing in the letter's order (not the greeting and the sign-off). */
export function assembleItems(letter: StudyLetter): AssembleItem[] {
  return [
    ...letter.opening.map((sentence) => ({ german: sentence.german, id: sentence.id, place: 'opening' as const })),
    ...letter.sections.flatMap((section) => section.sentences.map((sentence) => ({ german: sentence.german, id: sentence.id, place: section.point }))),
    ...letter.closing.map((sentence) => ({ german: sentence.german, id: sentence.id, place: 'closing' as const })),
  ]
}

/** A Fisher–Yates shuffle with the given source of luck (`Math.random`, or a fixed one in tests). */
export function shuffle<Item>(items: Item[], random: () => number): Item[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export type Verdict = { belongsIn: Place; id: string } & (
  | { reason?: undefined; right: true }
  | { reason: 'place'; right: false }
  | { position: { n: number; of: number }; reason: 'order'; right: false }
)

/** Indexes of the longest strictly increasing run of the numbers (not necessarily next to each other). */
function longestIncreasing(ranks: number[]): Set<number> {
  const length: number[] = []
  const before: number[] = []
  let best = -1
  ranks.forEach((rank, at) => {
    length[at] = 1
    before[at] = -1
    for (let from = 0; from < at; from++) {
      if (ranks[from] < rank && length[from] + 1 > length[at]) {
        length[at] = length[from] + 1
        before[at] = from
      }
    }
    if (best < 0 || length[at] > length[best]) best = at
  })
  const keep = new Set<number>()
  for (let at = best; at >= 0; at = before[at]) keep.add(at)
  return keep
}

/**
 * Only what is placed is judged. A sentence is right when it stands in its place and is among the fewest that need not
 * move: of the sentences of that place put there, the longest run that follows the letter's order. Sentences of another
 * point in the place are wrong themselves and do not count against the others. Two sentences with the same words are
 * not told apart (the bundle does not forbid them).
 */
export function checkPlaced(items: AssembleItem[], placed: Placed): Verdict[] {
  const byId = new Map(items.map((item, rank) => [item.id, { ...item, rank }]))
  const fits = (id: string, at: Place) => items.some((item) => item.german === byId.get(id)!.german && item.place === at)
  const rankIn = (id: string, at: Place) => items.findIndex((item) => item.german === byId.get(id)!.german && item.place === at)
  const verdicts: Verdict[] = []
  for (const place of places) {
    const ids = (placed[place] ?? []).filter((id) => byId.has(id))
    const belonging = ids.filter((id) => fits(id, place))
    const keep = longestIncreasing(belonging.map((id) => rankIn(id, place)))
    const inPlace = items.filter((item) => item.place === place)
    for (const id of ids) {
      const belongsIn = byId.get(id)!.place
      const at = belonging.indexOf(id)
      if (at < 0) verdicts.push({ belongsIn, id, reason: 'place', right: false })
      else if (keep.has(at)) verdicts.push({ belongsIn: place, id, right: true })
      else verdicts.push({ belongsIn: place, id, position: { n: rankIn(id, place) - items.indexOf(inPlace[0]) + 1, of: inPlace.length }, reason: 'order', right: false })
    }
  }
  return verdicts
}
