import type { CollectionSlug, Payload, RelationshipField, Where } from 'payload'

import type { SessionUser } from '@/features/auth/types'
import { recordingSound } from '@/features/exam-area/speaking/practice/sound'
import { letterPhotoData } from '@/features/exam-area/writing/handwriting/photo-data'
import { voiceSampleSound } from '@/features/voice-samples/sound'
import { accountData, emptiedWithAccount, namesUser } from './account-data'

/** What the download says about the account itself. */
export const accountFields = ['email', 'addressConfirmed', 'displayName', 'uiLocale', 'supportMode', 'theme', 'colorMode', 'textSize', 'features', 'exams', 'startPage', 'createdAt', 'updatedAt'] as const

/**
 * What it leaves out: the password, tokens and sessions, the state of the
 * login lock, the role and whether the account is active.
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

/**
 * What the download says about a report the learner sent. Not in it: how it
 * was handled and by whom, and so not when it last changed. The learner can't
 * read the collection, so it is read past their access, and only these fields.
 */
const feedbackFields = ['contentType', 'feedbackType', 'message', 'related', 'relatedSlug', 'email', 'submitterLocale', 'createdAt'] as const

/**
 * What the download says about the learner's own tests from outside the site (#256), with the key made of what they
 * marked as right. The collection is closed to learners, since a prepared test's key must not reach them: this reads
 * only the tests that name the learner, past their access, and only these fields.
 */
const outsideTestFields = ['exam', 'name', 'source', 'address', 'videoId', 'parts', 'answerKey', 'letterTasks', 'createdAt', 'updatedAt'] as const

/** Collections a learner can not read, and what of their own documents there is in the download. */
const readPastAccess: Partial<Record<CollectionSlug, readonly string[]>> = { 'exam-outside-tests': outsideTestFields, feedback: feedbackFields }

/** How a document the learner's data points at is named, so the file can be read without Vashabid's ids. */
const namedBy: Partial<Record<CollectionSlug, string>> = {
  examples: 'germanSentence',
  'grammar-exercises': 'prompt',
  'grammar-topics': 'name',
  'reading-pool': 'germanSentence',
  scenarios: 'title',
  words: 'headword',
}

/** Documents read at a time: a learner can have tens of thousands of review log entries. */
const PAGE_SIZE = 1000

type Data = Record<string, unknown>

/** A document that a relationship points at. */
interface Target {
  collection: CollectionSlug
  id: unknown
}

/** What a relationship's value points at; with several collections to choose from, the value names the one. */
function target(relationTo: RelationshipField['relationTo'], value: unknown): null | Target {
  if (value === null || value === undefined) return null
  if (typeof relationTo === 'string') return { collection: relationTo, id: value }
  const { relationTo: collection, value: id } = value as { relationTo: CollectionSlug; value: unknown }
  return { collection, id }
}

/** The names of documents, each read once per download. */
class Names {
  private readonly found = new Map<string, unknown>()

  constructor(private readonly payload: Payload) {}

  async read(targets: (null | Target)[]): Promise<void> {
    const missing = new Map<CollectionSlug, Set<unknown>>()
    for (const pointed of targets) {
      if (!pointed || !namedBy[pointed.collection] || this.found.has(`${pointed.collection}:${pointed.id}`)) continue
      missing.set(pointed.collection, (missing.get(pointed.collection) ?? new Set()).add(pointed.id))
    }
    for (const [collection, ids] of missing) {
      const field = namedBy[collection]!
      const { docs } = await this.payload.find({
        collection,
        depth: 0,
        // The learner's data can point at a word that has been archived since.
        overrideAccess: true,
        pagination: false,
        select: { [field]: true },
        where: { id: { in: [...ids] } },
      })
      for (const doc of docs as unknown as Data[]) this.found.set(`${collection}:${doc.id}`, doc[field])
    }
  }

  /** The id with the document's name; the id alone where documents have none, such as a review card. */
  of(pointed: null | Target): unknown {
    if (!pointed) return null
    const field = namedBy[pointed.collection]
    return field ? { [field]: this.found.get(`${pointed.collection}:${pointed.id}`) ?? null, id: pointed.id } : pointed.id
  }
}

/**
 * Everything a user's account holds about them, as the text of one JSON file,
 * in parts: the file can be sent while it is read.
 *
 * Feedback is in it by its sender, never by its address: anybody can type one,
 * and Vashabid does not verify the address of an account.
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
    // Only admins can read `features` anywhere else. It is the session's own account, and only these fields of it.
    overrideAccess: true,
    select: Object.fromEntries(accountFields.map((field) => [field, true])),
  })) as unknown as Data
  yield `{\n"account": ${JSON.stringify(Object.fromEntries(accountFields.map((field) => [field, account[field] ?? null])))}`

  for (const data of [...accountData, ...emptiedWithAccount]) {
    if (!data.download) continue
    const only = readPastAccess[data.collection] ?? null
    const pointers = payload.collections[data.collection].config.flattenedFields.filter(
      (field) => field.type === 'relationship' && field.name !== data.field && (!only || only.includes(field.name)),
    ) as RelationshipField[]

    yield `,\n${JSON.stringify(data.download)}: [`
    let last: unknown
    while (true) {
      const own: Where = namesUser(data, session.id)
      const { docs } = await payload.find({
        collection: data.collection,
        depth: 0,
        limit: PAGE_SIZE,
        pagination: false,
        sort: 'id',
        where: last === undefined ? own : { and: [own, { id: { greater_than: last } }] },
        ...(only
          ? { overrideAccess: true, select: Object.fromEntries(only.map((field) => [field, true])) }
          : { overrideAccess: false, user }),
      })
      const page = docs as unknown as Data[]
      for (const { name, relationTo } of pointers) await names.read(page.map((doc) => target(relationTo, doc[name])))

      const rows: string[] = []
      for (const doc of page) {
        const row = { ...doc }
        delete row[data.field]
        for (const { name, relationTo } of pointers) {
          const named = names.of(target(relationTo, doc[name]))
          row[name] = typeof relationTo === 'string' || !named ? named : { ...(doc[name] as Data), value: named }
        }
        if (data.collection === 'voice-samples') row.sound = await voiceSampleSound(payload, Number(doc.id))
        if (data.collection === 'exam-recordings') row.sound = await recordingSound(payload, Number(doc.id))
        if (data.collection === 'exam-letter-photos') row.photo = await letterPhotoData(payload, Number(doc.id))
        rows.push(JSON.stringify(row))
      }
      if (rows.length > 0) yield `${last === undefined ? '' : ','}\n${rows.join(',\n')}`
      if (page.length < PAGE_SIZE) break
      last = page[page.length - 1].id
    }
    yield ']'
  }

  yield '\n}\n'
}
