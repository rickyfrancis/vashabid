/**
 * A page that asks before it is left (#166): what leaves it without a link, such as a change of language, goes through
 * here, so that the page may ask first. Only one page asks at a time.
 */
type Ask = (leave: () => void) => void

let asking: Ask | null = null

/** While set, `leaveWith` asks first; the function it returns stops it. */
export function askBeforeLeaving(ask: Ask): () => void {
  asking = ask
  return () => {
    if (asking === ask) asking = null
  }
}

/** Leaves the page with `leave`, once the page that asks has had its answer; at once when none asks. */
export function leaveWith(leave: () => void): void {
  if (asking) asking(leave)
  else leave()
}
