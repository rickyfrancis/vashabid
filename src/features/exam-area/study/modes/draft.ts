/** What the learner wrote for a study letter and which points she ticked: on this device only, per account and letter (#196). */
export type Draft = { text: string; ticks: boolean[] }
export const emptyDraft = (): Draft => ({ text: '', ticks: [false, false, false, false] })

/** The account is in the name, so another account on the same device neither sees nor changes it. */
export const keyOf = (account: number | string, letterKey: string) => `study-draft:${account}:${letterKey}`

export function readDraft(account: number | string, letterKey: string): Draft {
  try {
    const kept = JSON.parse(localStorage.getItem(keyOf(account, letterKey)) ?? 'null') as Partial<Draft> | null
    if (kept && typeof kept.text === 'string' && Array.isArray(kept.ticks)) {
      return { text: kept.text, ticks: emptyDraft().ticks.map((_, index) => kept.ticks![index] === true) }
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
