/** How many wrong passwords in a row lock an account, and for how long: Payload's own defence against guessing. */
export const loginLock = { attempts: 5, minutes: 10 } as const
