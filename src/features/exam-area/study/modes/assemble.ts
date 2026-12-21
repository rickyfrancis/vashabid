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
  | { reason: 'not-placed' | 'order' | 'place'; right: false }
)

/**
 * Each sentence is right when it stands in its place and, among the sentences placed there, after those that come
 * before it in the letter. The order counts only among what is placed, so the first sentence placed in a point is not
 * wrong for the sentences still to come.
 */
export function checkPlaced(items: AssembleItem[], placed: Placed): Verdict[] {
  const rank = new Map(items.map(({ id }, index) => [id, index]))
  const where = new Map<string, Place>()
  for (const place of places) for (const id of placed[place] ?? []) where.set(id, place)
  return items.map(({ id, place }): Verdict => {
    const at = where.get(id)
    if (at === undefined) return { belongsIn: place, id, reason: 'not-placed', right: false }
    if (at !== place) return { belongsIn: place, id, reason: 'place', right: false }
    const before = (placed[place] ?? []).slice(0, (placed[place] ?? []).indexOf(id))
    if (before.some((other) => (rank.get(other) ?? 0) > (rank.get(id) ?? 0))) return { belongsIn: place, id, reason: 'order', right: false }
    return { belongsIn: place, id, right: true }
  })
}
