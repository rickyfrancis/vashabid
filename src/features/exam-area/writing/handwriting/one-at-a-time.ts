/**
 * Runs one piece of work at a time, the others in the order they came. One that waits longer than `waitMs` is not run:
 * it answers `busy`, so that its caller can say "try again" (review 1: decoding photos takes a lot of memory).
 */
export class OneAtATime {
  private last: Promise<unknown> = Promise.resolve()

  constructor(private readonly waitMs: number) {}

  run<T>(work: () => Promise<T>): Promise<'busy' | T> {
    const before = this.last
    let timer: ReturnType<typeof setTimeout> | undefined
    const tooLong = new Promise<'busy'>((resolve) => (timer = setTimeout(() => resolve('busy'), this.waitMs)))
    const turn = before.then(
      () => 'turn' as const,
      () => 'turn' as const,
    )
    const result: Promise<'busy' | T> = Promise.race([turn, tooLong]).then(async (first): Promise<'busy' | T> => {
      clearTimeout(timer)
      return first === 'busy' ? 'busy' : work()
    })
    // The next waits for this one's work, or, if it gave up, for the work it waited for.
    this.last = result.then(
      (answer) => (answer === 'busy' ? before : undefined),
      () => undefined,
    )
    return result
  }
}
