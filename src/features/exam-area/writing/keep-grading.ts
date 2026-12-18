const EVERY = 60_000

/**
 * Looks for letters that wait for their grade now and every minute, as long as the server runs: those of a server that
 * stopped, and any that was not graded right after it was handed in.
 */
export function keepGrading(work: () => Promise<void>): void {
  void work()
  // The server may stop while it waits.
  setInterval(() => void work(), EVERY).unref?.()
}
