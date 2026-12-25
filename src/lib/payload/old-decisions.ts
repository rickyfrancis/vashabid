import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

/**
 * What is decided about a user, in groups: an update that is there to change one field of a group sets all of it. An old
 * address next to the confirmation of a new one would count as confirmed, so these two go together.
 */
const groups: readonly (readonly string[])[] = [['email', 'addressConfirmed'], ['role'], ['accountStatus'], ['features'], ['exams'], ['startPage']]

type Data = Record<string, unknown>

/** The fields the request is about to change, by user. */
const DECIDED = 'decidedAboutUsers'

const decidedIn = (req: Partial<PayloadRequest>) => req.context?.[DECIDED] as Map<string, ReadonlySet<string>> | undefined

const same = (one: unknown, other: unknown) => JSON.stringify(comparable(one)) === JSON.stringify(comparable(other))
const comparable = (value: unknown) => (Array.isArray(value) ? [...value].sort() : value || null)

/**
 * Notes which of these fields an update of a user changes, for `withoutOldDecisions`. Runs after every hook that sets
 * one.
 */
export const noteDecisions: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update') return data

  const changes = (field: string) => data[field] !== undefined && !same(data[field], originalDoc[field])
  // A bulk update changes several users in one request, at the same time.
  const decided = decidedIn(req) ?? new Map<string, ReadonlySet<string>>()
  decided.set(String(originalDoc.id), new Set(groups.filter((group) => group.some(changes)).flat()))
  req.context[DECIDED] = decided
  return data
}

/**
 * The data of an update of a user, with these fields as they are now unless the update is there to change them (#107,
 * #130). The user has to be locked.
 *
 * Payload writes a user back whole, from a copy it read before: at login, at logout and with every change. One that
 * overlaps a confirmation, a suspension, a new role, a feature an admin
 * switches off, an exam an admin takes or grants, or a start page the learner has just chosen would undo it.
 */
export async function withoutOldDecisions(req: PayloadRequest, id: number | string, data: Data): Promise<Data> {
  // Login and logout run no hook, so nothing is noted for them.
  const decided = decidedIn(req)?.get(String(id))
  decidedIn(req)?.delete(String(id))
  const old = groups.filter((group) => group.some((field) => field in data && !decided?.has(field))).flat()
  if (old.length === 0) return data

  const user = await req.payload.db.findOne<Data & { id: number }>({
    collection: 'users',
    req,
    select: Object.fromEntries(old.map((field) => [field, true])),
    where: { id: { equals: id } },
  })
  // Not left out: Payload's insert that updates on conflict needs the address.
  return user ? { ...data, ...Object.fromEntries(old.map((field) => [field, user[field] ?? null])) } : data
}
