import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

/** The users whose address or its confirmation the request is about to change. */
const DECIDED = 'decidedAddresses'

const decidedIn = (req: Partial<PayloadRequest>) => req.context?.[DECIDED] as Set<string> | undefined

/**
 * Notes that an update changes a user's address or whether it is confirmed, for `withoutOldAddress`. Runs after every
 * hook that sets either.
 */
export const decideOnAddress: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update') return data

  const moved = data.email !== undefined && data.email !== originalDoc.email
  const judged = data.addressConfirmed !== undefined && (data.addressConfirmed === true) !== (originalDoc.addressConfirmed === true)
  // A bulk update changes several users in one request, at the same time.
  const decided = decidedIn(req) ?? new Set<string>()
  if (moved || judged) decided.add(String(originalDoc.id))
  else decided.delete(String(originalDoc.id))
  req.context[DECIDED] = decided
  return data
}

/**
 * The data of an update of a user, with the address and its confirmation as they are now unless the update is there to
 * change them (#107). The user has to be locked.
 *
 * Payload writes a user back whole, from a copy it read before: at login, at logout and with every change. One that
 * overlaps a confirmation, an admin's untick or a change of address would undo it. Both go together: an old address
 * next to the confirmation of a new one would count as confirmed.
 */
export async function withoutOldAddress(
  req: PayloadRequest,
  id: number | string,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  // Login and logout run no hook, so nothing is noted for them.
  if (decidedIn(req)?.delete(String(id)) || !('email' in data || 'addressConfirmed' in data)) return data

  const user = await req.payload.db.findOne<{ addressConfirmed?: boolean | null; email: string; id: number }>({
    collection: 'users',
    req,
    select: { addressConfirmed: true, email: true },
    where: { id: { equals: id } },
  })
  // Not left out: Payload's insert that updates on conflict needs the address.
  return user ? { ...data, addressConfirmed: user.addressConfirmed, email: user.email } : data
}
