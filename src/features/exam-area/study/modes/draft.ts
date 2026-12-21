/** What the learner wrote for a study letter and which points she ticked: on this device only, per letter (#196). */
export type Draft = { text: string; ticks: boolean[] }
export const emptyDraft = (): Draft => ({ text: '', ticks: [false, false, false, false] })

const keyOf = (letterKey: string) => `study-draft:${letterKey}`

export function readDraft(letterKey: string): Draft {
  try {
    const kept = JSON.parse(localStorage.getItem(keyOf(letterKey)) ?? 'null') as Partial<Draft> | null
    if (kept && typeof kept.text === 'string' && Array.isArray(kept.ticks)) {
      return { text: kept.text, ticks: emptyDraft().ticks.map((_, index) => kept.ticks![index] === true) }
    }
  } catch {
    // Storage may be off or hold something else: start empty.
  }
  return emptyDraft()
}

export function keepDraft(letterKey: string, draft: Draft) {
  try {
    localStorage.setItem(keyOf(letterKey), JSON.stringify(draft))
  } catch {
    // Storage may be off or full: the text holds until the page is left.
  }
}

export function clearDraft(letterKey: string) {
  try {
    localStorage.removeItem(keyOf(letterKey))
  } catch {
    // Nothing kept, nothing to clear.
  }
}
