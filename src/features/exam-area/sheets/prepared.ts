import 'server-only'

import type { Payload, PayloadRequest } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { withDocumentLock } from '@/lib/worter-import/conflict-lock'
import type { AnswerKey } from './check'
import { isId, maxLengths, partsOf } from './input'
import { testSaves } from './key-change'
import { sourceOf } from './source'
import { parseKey, parseTestParts, storedTestParts } from './stored'
import { acceptedLetters, questionsOf, type SheetPart } from './table'

/** A prepared test with its key: for the admin's page only. */
export interface PreparedTest {
  address: string
  id: number
  key: AnswerKey
  name: string
  parts: SheetPart[]
  unlisted: boolean
}

export type PreparedField = 'entry' | 'name' | 'parts'

export type PreparedSave =
  | { errors: Partial<Record<PreparedField, true>>; kind: 'invalid' }
  /** Another prepared test is of the same video, link or book: that one is to be changed. */
  | { id: number; kind: 'exists' }
  | { id: number; kind: 'saved' }
  | { kind: 'gone' }

const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** The key with the right letters marked for these questions; letters only known to be wrong stay where none was marked. */
function markedKey(before: AnswerKey, parts: readonly SheetPart[], marked: unknown): AnswerKey {
  const letters = (typeof marked === 'object' && marked !== null ? marked : {}) as Record<string, unknown>
  const key = { ...before }
  for (const { number } of questionsOf(parts)) {
    const letter = letters[number]
    if (typeof letter === 'string' && acceptedLetters(number).includes(letter)) key[number] = { right: letter }
    else if (key[number] && 'right' in key[number]) delete key[number]
  }
  return key
}

/**
 * Tests from outside that an admin prepares for the learners of an exam (#261): tests without a learner, with a key that
 * no learner changes. Whoever calls this has to have checked that an admin asks.
 */
export class PreparedTests {
  constructor(
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  /**
   * Does this while no other save of a test goes on, so that what it reads of a test is still so when it writes. All it
   * reads and writes has to pass the request on.
   */
  private async inTurn<T>(work: (req: PayloadRequest | undefined) => Promise<T>): Promise<T> {
    return withDocumentLock(await this.payload(), testSaves, work)
  }

  private async documents(where: Record<string, unknown> = {}, req?: PayloadRequest) {
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'exam-outside-tests',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      sort: 'id',
      where: { and: [{ exam: { equals: this.exam } }, { learner: { exists: false } }, where as never] },
    })
    return docs
  }

  private toTest = (doc: Awaited<ReturnType<PreparedTests['documents']>>[number]): PreparedTest => ({
    address: doc.address,
    id: Number(doc.id),
    key: parseKey(doc.answerKey),
    name: doc.name,
    ...parseTestParts(doc.parts),
  })

  async all(): Promise<PreparedTest[]> {
    const tests = (await this.documents()).map(this.toTest)
    return tests.sort((one, other) => one.name.localeCompare(other.name, 'de', { numeric: true }))
  }

  async find(id: unknown, req?: PayloadRequest): Promise<null | PreparedTest> {
    const [doc] = isId(id) ? await this.documents({ id: { equals: id } }, req) : []
    return doc ? this.toTest(doc) : null
  }

  /** Takes a test from the list, so that no new sheet of it is begun, or puts it back. Nothing is deleted. */
  async setListed(id: unknown, listed: boolean): Promise<boolean> {
    return this.inTurn(async (req) => {
      const test = await this.find(id, req)
      if (!test) return false
      const payload = await this.payload()
      await payload.update({ collection: 'exam-outside-tests', data: { parts: storedTestParts(test.parts, !listed) } as never, id: test.id, overrideAccess: true, req })
      return true
    })
  }

  /** Prepares a test, or with an id changes one. `input`: `name`, `entry` (link or book), `parts` and `key`, by number. */
  async save(id: null | number, input: unknown): Promise<PreparedSave> {
    const sent = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
    const errors: Partial<Record<PreparedField, true>> = {}
    const name = textOf(sent.name)
    if (name === '' || name.length > maxLengths.name) errors.name = true
    const source = sourceOf(textOf(sent.entry), name)
    if (!source) errors.entry = true
    const parts = partsOf(sent.parts)
    if (parts.length === 0) errors.parts = true
    if (!source || Object.keys(errors).length > 0) return { errors, kind: 'invalid' }

    return this.inTurn(async (req) => {
      const before = id === null ? null : await this.find(id, req)
      if (id !== null && !before) return { kind: 'gone' as const }
      const [same] = await this.documents({ sameAs: { equals: source.sameAs } }, req)
      if (same && Number(same.id) !== id) return { id: Number(same.id), kind: 'exists' as const }

      const payload = await this.payload()
      const data = { address: source.address, answerKey: markedKey(before?.key ?? {}, parts, sent.key), name, parts: storedTestParts(parts, before?.unlisted ?? false) }
      const saved = before
        ? await payload.update({ collection: 'exam-outside-tests', data: data as never, id: before.id, overrideAccess: true, req })
        : await payload.create({ collection: 'exam-outside-tests', data: { ...data, exam: this.exam } as never, overrideAccess: true, req })
      return { id: Number(saved.id), kind: 'saved' as const }
    })
  }
}

export const preparedTests = (payload?: () => Promise<Payload>): PreparedTests => new PreparedTests(payload)
