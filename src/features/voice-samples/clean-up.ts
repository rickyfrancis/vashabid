/** Cleans up now and every hour, as long as the server runs. A failure, such as a database that is not there yet, waits for the next time. */
export function cleanUpEveryHour(cleanUp: () => Promise<void>): void {
  const run = () => void cleanUp().catch((error: unknown) => console.error('Could not clean up the voice samples', error))
  run()
  const timer = setInterval(run, 60 * 60 * 1000)
  // The server may stop while it waits.
  timer.unref?.()
}
