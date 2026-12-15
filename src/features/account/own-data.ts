import type { CollectionSlug, Payload, Where } from 'payload'

import type { SessionUser } from '@/features/auth/types'
import { accountData, namesUser } from './account-data'

/** What the download says about the account itself. */
export const accountFields = ['email', 'addressConfirmed', 'displayName', 'uiLocale', 'supportMode', 'createdAt', 'updatedAt'] as const

/**
 * What it leaves out: the password, tokens and sessions, the state of the
 * login lock, and what admins decide about the account.
 */
export const accountFieldsLeftOut = [
  'salt',
  'hash',
  'resetPasswordToken',
  'resetPasswordExpiration',
  'resetPasswordRequestedAt',
  'passwordResetAt',
  'sessions',
  'loginAttempts',
  'lockUntil',
  'role',
  'accountStatus',
] as const

/** How a document the learner's data points at is named, so the file can be read without Vashabid's ids. */
const namedBy: Partial<Record<CollectionSlug, string>> = {
  examples: 'germanSentence',
  'grammar-exercises': 'prompt',
  'grammar-topics': 'name',
  'reading-pool': 'germanSentence',
  words: 'headword',
}

/** Documents read at a time: a learner can have tens of thousands of review log entries. */
const PAGE_SIZE = 1000

type Data = Record<string, unknown>

/** The names of documents, each read once per download. */
class Names {
  private readonly found = new Map<string, unknown>()

  constructor(private readonly payload: Payload) {}

  async read(collection: CollectionSlug, field: string, ids: unknown[]): Promise<void> {
    const missing = [...new Set(ids)].filter((id) => id !== null && id !== undefined && !this.found.has(`${collection}:${id}`))
    if (missing.length === 0) return
    const { docs } = await this.payload.find({
      collection,
      depth: 0,
      // The learner's data can point at a word that has been archived since.
      overrideAccess: true,
      pagination: false,
      select: { [field]: true },
      where: { id: { in: missing } },
    })
    for (const doc of docs as unknown as Data[]) this.found.set(`${collection}:${doc.id}`, doc[field])
  }

  of(collection: CollectionSlug, field: string, id: unknown) {
    return id === null || id === undefined ? null : { [field]: this.found.get(`${collection}:${id}`) ?? null, id }
  }
}

/**
 * Everything a user's account holds about them, as the text of one JSON file,
 * in parts: the file can be sent while it is read.
 *
 * Feedback is not in it. It names its sender only by a reply address anybody
 * can type, and Vashabid does not verify the address of an account: whoever
 * signs up with somebody else's would get their feedback.
 */
export async function* ownData(
  payload: Payload,
  session: Pick<SessionUser, 'accountStatus' | 'id' | 'role'>,
): AsyncGenerator<string> {
  const user = { ...session, collection: 'users' } as never
  const names = new Names(payload)

  const account = (await payload.findByID({
    collection: 'users',
    depth: 0,
    id: session.id,
    overrideAccess: false,
    select: Object.fromEntries(accountFields.map((field) => [field, true])),
    user,
  })) as unknown as Data
  yield `{\n"account": ${JSON.stringify(Object.fromEntries(accountFields.map((field) => [field, account[field] ?? null])))}`

  for (const data of accountData) {
    if (!data.download) continue
    const named = payload.collections[data.collection].config.flattenedFields.flatMap((field) => {
      const to = field.type === 'relationship' && typeof field.relationTo === 'string' ? (field.relationTo as CollectionSlug) : null
      const by = to && namedBy[to]
      return to && by ? [{ by, name: field.name, to }] : []
    })

    yield `,\n${JSON.stringify(data.download)}: [`
    let last: unknown
    while (true) {
      const own: Where = namesUser(data, session.id)
      const { docs } = await payload.find({
        collection: data.collection,
        depth: 0,
        limit: PAGE_SIZE,
        overrideAccess: false,
        pagination: false,
        sort: 'id',
        user,
        where: last === undefined ? own : { and: [own, { id: { greater_than: last } }] },
      })
      const page = docs as unknown as Data[]
      for (const { by, name, to } of named) await names.read(to, by, page.map((doc) => doc[name]))

      const rows = page.map((doc) => {
        const row = { ...doc }
        delete row[data.field]
        for (const { by, name, to } of named) row[name] = names.of(to, by, doc[name])
        return JSON.stringify(row)
      })
      if (rows.length > 0) yield `${last === undefined ? '' : ','}\n${rows.join(',\n')}`
      if (page.length < PAGE_SIZE) break
      last = page[page.length - 1].id
    }
    yield ']'
  }

  yield '\n}\n'
}
