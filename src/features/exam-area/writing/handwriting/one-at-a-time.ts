/** Resolves to `busy` after `ms`, unless `clear` is called first. */
function busyAfter(ms: number): { clear: () => void; promise: Promise<'busy'> } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<'busy'>((resolve) => (timer = setTimeout(() => resolve('busy'), ms)))
  return { clear: () => clearTimeout(timer), promise }
}

/**
 * Runs one piece of work at a time, the others in the order they came. One that waits longer than `waitMs` is not run:
 * it answers `busy`, so that its caller can say "try again" (review 1: decoding photos takes a lot of memory). Work that
 * takes longer than `workMs` answers `busy` as well and frees the turn (fix 2), so that one that never ends doesn't
 * keep everything after it waiting; it should be stopped by its own limit too.
 */
export class OneAtATime {
  private last: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly waitMs: number,
    private readonly workMs = Number.POSITIVE_INFINITY,
  ) {}

  run<T>(work: () => Promise<T>): Promise<'busy' | T> {
    const before = this.last
    const waiting = busyAfter(this.waitMs)
    const turn = before.then(
      () => 'turn' as const,
      () => 'turn' as const,
    )
    const result: Promise<'busy' | T> = Promise.race([turn, waiting.promise]).then(async (first): Promise<'busy' | T> => {
      waiting.clear()
      if (first === 'busy') return 'busy'
      if (this.workMs === Number.POSITIVE_INFINITY) return work()
      const working = busyAfter(this.workMs)
      try {
        return await Promise.race([work(), working.promise])
      } finally {
        working.clear()
      }
    })
    // The next waits for this one's work, or, if it gave up, for the work it waited for.
    this.last = result.then(
      (answer) => (answer === 'busy' ? before : undefined),
      () => undefined,
    )
    return result
  }
}
