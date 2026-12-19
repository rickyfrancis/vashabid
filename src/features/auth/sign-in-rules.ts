/** How many wrong passwords in a row lock an account, and for how long: Payload's own defence against guessing. */
export const loginLock = { attempts: 5, minutes: 10 } as const

const DAY_SECONDS = 24 * 60 * 60

/**
 * A session lasts 30 days, and goes on while it is used (#166): a learner who studies every day is not signed out
 * every week, perhaps in the middle of a timed task. A signed-in page renews its token once it is a day old, so at
 * most once a day; and a session ends 90 days after signing in, however it is used, so that a stolen session does not go
 * on for ever: the learner then signs in again. The owner may change these numbers; the privacy policy names them.
 */
export const sessionRules = { lastsSeconds: 30 * DAY_SECONDS, renewAfterSeconds: DAY_SECONDS, signInAgainAfterSeconds: 90 * DAY_SECONDS } as const
