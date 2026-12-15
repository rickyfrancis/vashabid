import type { PayloadRequest } from 'payload'

/** What a password reset decides about a user, and a copy from before it must not write back. */
const credentials = ['hash', 'salt', 'sessions', 'loginAttempts', 'lockUntil', 'passwordResetAt'] as const

/**
 * The data of an update of a user, without credentials from before the last password reset (#107).
 *
 * Payload writes a user back whole, from a copy it read before: at login, at logout and with every change. One that
 * overlaps a reset would bring back the old password and the sessions the reset ended. `passwordResetAt` in the copy
 * tells which side of the reset it was read on. The user has to be locked.
 */
export async function withoutOldCredentials(
  req: PayloadRequest,
  id: number | string,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!('hash' in data) && !('sessions' in data)) return data

  const user = await req.payload.db.findOne<{ id: number; passwordResetAt?: null | string }>({
    collection: 'users',
    req,
    select: { passwordResetAt: true },
    where: { id: { equals: id } },
  })
  if (time(data.passwordResetAt) === time(user?.passwordResetAt)) return data

  return Object.fromEntries(Object.entries(data).filter(([name]) => !credentials.some((credential) => credential === name)))
}

const time = (value: unknown) => (value ? new Date(value as string).getTime() : null)
