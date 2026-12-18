import { kindOf } from '@/lib/error-kind'

/**
 * Cleans up now and every hour, as long as the server runs. A failure, such as a database that is not there yet, waits
 * for the next time. The log names `what` and the kind of error: its message can hold the values of a query.
 */
export function cleanUpEveryHour(cleanUp: () => Promise<void>, what = 'the voice samples'): void {
  const run = () => void cleanUp().catch((error: unknown) => console.error(`Could not clean up ${what} (${kindOf(error)}).`))
  run()
  const timer = setInterval(run, 60 * 60 * 1000)
  // The server may stop while it waits.
  timer.unref?.()
}
