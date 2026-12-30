/** What the learner wrote for a study letter and which points she ticked: on this device only, per account and letter (#196). */
export type Draft = Written & {
  /** Texts set aside to write again before they were checked (#264), the latest last: nobody else has them. */
  earlier?: Written[]
}
type Written = { text: string; ticks: boolean[] }
export const emptyDraft = (): Draft => ({ text: '', ticks: [false, false, false, false] })

/** The account is in the name, so another account on the same device neither sees nor changes it. */
export const keyOf = (account: number | string, letterKey: string) => `study-draft:${account}:${letterKey}`

const isWritten = (kept: unknown): kept is Written =>
  typeof kept === 'object' && kept !== null && 'text' in kept && typeof kept.text === 'string' && 'ticks' in kept && Array.isArray(kept.ticks)
const written = ({ text, ticks }: Written): Written => ({ text, ticks: emptyDraft().ticks.map((_, index) => ticks[index] === true) })

/** How many texts are kept aside for a letter. */
const ASIDE = 5
/** The box with another text; what was in it, if anything, is set aside. */
export function withAside(draft: Draft, next: Written, earlier: Written[] = draft.earlier ?? []): Draft {
  const all = draft.text.trim() === '' ? earlier : [...earlier, written(draft)]
  return { ...written(next), ...(all.length > 0 && { earlier: all.slice(-ASIDE) }) }
}
/** The latest text that was set aside, back in the box, in exchange for what is there. */
export function withEarlier(draft: Draft): Draft {
  const earlier = draft.earlier ?? []
  const back = earlier.at(-1)
  if (!back) return draft
  // What it is exchanged for goes to the front of the row, so that pressing again goes through all of them.
  const rest = earlier.slice(0, -1)
  const all = draft.text.trim() === '' ? rest : [written(draft), ...rest]
  return { ...written(back), ...(all.length > 0 && { earlier: all }) }
}

export function readDraft(account: number | string, letterKey: string): Draft {
  try {
    const kept = JSON.parse(localStorage.getItem(keyOf(account, letterKey)) ?? 'null') as unknown
    if (isWritten(kept)) {
      const earlier = 'earlier' in kept && Array.isArray(kept.earlier) ? kept.earlier.filter(isWritten).map(written) : []
      return { ...written(kept), ...(earlier.length > 0 && { earlier }) }
    }
  } catch {
    // Storage may be off or hold something else: start empty.
  }
  return emptyDraft()
}

/** Whether the device kept it; when not, the text holds in the page only until it is left. */
export function keepDraft(account: number | string, letterKey: string, draft: Draft): boolean {
  try {
    localStorage.setItem(keyOf(account, letterKey), JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

export function clearDraft(account: number | string, letterKey: string) {
  try {
    localStorage.removeItem(keyOf(account, letterKey))
  } catch {
    // Nothing kept, nothing to clear.
  }
}
