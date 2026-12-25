// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { createAccount, PASSWORD, type TestAccount } from '@/features/account/test-support/accounts'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import type { AiService } from '@/lib/ai/service'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import type { WritingService } from '../service'

const DAY = 24 * 60 * 60 * 1000

/** A photo as a phone takes it: large, and with what the camera writes into it. */
const photo = (width = 4000, height = 3000, format: 'jpeg' | 'png' = 'jpeg') =>
  sharp({ create: { background: '#f4f1e8', channels: 3, height, width } })
    .withExif({ IFD0: { Copyright: 'camera note', Make: 'A phone' } })
    .toFormat(format)
    .toBuffer()

/** The beginning of a HEIC file, as an iPhone stores a photo. */
const heic = () => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(200, 1)])

/** Letters written by hand (#157) on a real Postgres, with the example's letter task. */
describe.skipIf(!process.env.DATABASE_URL)('handwritten letters (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let task: number
  let provider: FakeProvider
  let ai: AiService
  let makeAi: () => AiService
  let serviceOf: (account: TestAccount, features?: 'ai'[]) => WritingService
  /** The runner that reads photos, or grades letters. */
  let reader: () => { work: () => Promise<void> }
  let grader: () => { work: () => Promise<void> }
  let learner: TestAccount
  let number = 0
  const gradeSoon = vi.fn()
  const readSoon = vi.fn()
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-handwriting-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('handwriting157'))
    const [{ writingServiceFor }, { AiService: Service }, { GradingRunner }, { readingDesk }] = await Promise.all([
      import('../service'),
      import('@/lib/ai/service'),
      import('../runner'),
      import('./reader'),
    ])
    const getPayload = async () => payload
    reader = () => new GradingRunner({ ai, desk: readingDesk, payload: getPayload })
    grader = () => new GradingRunner({ ai, payload: getPayload })
    makeAi = () => new Service({ getPayload, limits: { dailyRequests: 200, dailyUsd: 2, monthlyUsd: 1_000 }, provider })
    serviceOf = (account, features = ['ai']) =>
      writingServiceFor({ accountStatus: 'active', features, id: account.id }, { ai, gradeSoon, payload: getPayload, readSoon })

    const copy = bundleCopy()
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    const { docs } = await payload.find({ collection: 'exam-tasks', where: { importKey: { equals: 'beispiel-schreiben' } } })
    task = docs[0].id
    await createAccount(payload, 'First Admin', { role: 'admin' })
  }, 180_000)
  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  beforeEach(async () => {
    number += 1
    gradeSoon.mockReset()
    readSoon.mockReset()
    provider = new FakeProvider()
    ai = makeAi()
    learner = await createAccount(payload, `Hand ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] })
    await ai.giveConsent(learner, 'fake')
  })

  const plan = { closing: '', greeting: '', points: ['', '', '', ''] }
  const filesNow = () => (existsSync(path.join(media, 'letter-photos')) ? readdirSync(path.join(media, 'letter-photos')) : [])
  /** The files that are there now and were not before: the folder is shared by the tests. */
  const newFiles = (before: string[]) => filesNow().filter((name) => !before.includes(name))
  const cleanUp = async (now: Date) => (await import('./clean-up')).cleanUpLetterPhotos({ now: () => now, payload: async () => payload })
  const letterOf = async (service: WritingService) => (await service.open(task))!.first!
  const usage = async () => (await payload.find({ collection: 'ai-usage', pagination: false, sort: 'id', where: { learner: { equals: learner.id } } })).docs
  /** What the fake AI reads in the photos: the text as written, with a mistake and a word it could not read. */
  const read = 'Liebe Frau Lorenz,\n\nich kan nächste Woche nicht kommen, weil ich [?] bin.'
  const answerRead = (text = read, readable = true) => (provider.next = { outcome: 'answered', text: JSON.stringify({ readable, text }) })

  /** Begins the letter and says it is written by hand. */
  /** Makes a letter the letter of a mock exam (#151), as the mock begins it. */
  async function ofAMock(letter: number, who: TestAccount = learner) {
    const { id } = await payload.create({ collection: 'exam-attempts', data: { exam: 'dtz-b1', day: '2026-06-01T00:00:00.000Z', kind: 'speaking', learner: who.id }, overrideAccess: true })
    await payload.db.updateOne({ collection: 'exam-submissions', data: { mock: id }, id: letter })
  }

  async function byHand(service = serviceOf(learner)) {
    await service.begin(task, 'practice')
    const { id } = await letterOf(service)
    await service.writeByHand(id)
    return id
  }

  test("a mock exam's letter is not written by hand: it is written under exam conditions (#151)", async () => {
    const service = serviceOf(learner)
    await service.begin(task, 'practice')
    const { id } = await letterOf(service)
    await ofAMock(id)
    await service.writeByHand(id)
    expect(await payload.count({ collection: 'exam-handwritings', overrideAccess: true, where: { letter: { equals: id } } })).toEqual({ totalDocs: 0 })
  })

  describe('photos', () => {
    test('are taken up to 3, made smaller and plain on the server, and shown to their learner only', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const before = filesNow()
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [], state: 'draft' })

      const added = await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })
      expect(added).toEqual({ id: expect.any(Number), kind: 'added' })
      const id = (added as { id: number }).id
      const stored = await service.photo(id)
      const facts = await sharp(stored!).metadata()
      expect(facts).toMatchObject({ format: 'jpeg', height: 1932, width: 2576 })
      expect(facts.exif).toBeUndefined()

      // Sent again after a lost answer: kept once.
      expect(await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })).toEqual({ id, kind: 'added' })
      expect(await service.addPhoto({ bytes: await photo(1200, 1600, 'png'), letter, take: 'p-2' })).toMatchObject({ kind: 'added' })
      expect(await service.addPhoto({ bytes: await photo(), letter, take: 'p-3' })).toMatchObject({ kind: 'added' })
      expect(await service.addPhoto({ bytes: await photo(), letter, take: 'p-4' })).toEqual({ kind: 'refused', reason: 'full' })
      expect((await letterOf(service)).handwriting!.photos).toHaveLength(3)
      expect(newFiles(before)).toHaveLength(3)

      // Nobody else sees them or adds to them.
      const other = serviceOf(await createAccount(payload, `Other ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] }))
      expect(await other.photo(id)).toBeNull()
      expect(await other.addPhoto({ bytes: await photo(), letter, take: 'o-1' })).toEqual({ kind: 'refused', reason: 'closed' })
      await other.removePhoto(id)
      expect(await service.photo(id)).not.toBeNull()
    })

    test('are refused plainly when they are HEIC, no photo or too large', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const before = filesNow()
      expect(await service.addPhoto({ bytes: heic(), letter, take: 'h' })).toEqual({ kind: 'refused', reason: 'heic' })
      expect(await service.addPhoto({ bytes: Buffer.from('Liebe Frau Lorenz'), letter, take: 't' })).toEqual({ kind: 'refused', reason: 'not-a-photo' })
      expect(await service.addPhoto({ bytes: Buffer.alloc(10_000_001), letter, take: 'l' })).toEqual({ kind: 'refused', reason: 'too-large' })
      expect(newFiles(before)).toEqual([])
      expect((await letterOf(service)).handwriting!.photos).toEqual([])
    })

    test('are taken only for a letter being written by hand', async () => {
      const service = serviceOf(learner)
      await service.begin(task, 'practice')
      const { id } = await letterOf(service)
      expect(await service.addPhoto({ bytes: await photo(), letter: id, take: 'p' })).toEqual({ kind: 'refused', reason: 'closed' })
      expect((await letterOf(service)).handwriting).toBeNull()
    })

    test('can be removed while the letter is written', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const before = filesNow()
      const { id } = (await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })) as { id: number }
      await service.addPhoto({ bytes: await photo(), letter, take: 'p-2' })
      await service.removePhoto(id)
      expect(await service.photo(id)).toBeNull()
      expect((await letterOf(service)).handwriting!.photos).toHaveLength(1)
      expect(newFiles(before)).toHaveLength(1)
    })

    test('go when the letter is handed in: the text is confirmed', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const before = filesNow()
      const { id } = (await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })) as { id: number }
      const { revision } = await letterOf(service)
      const text = 'Liebe Frau Lorenz, ich kann nächste Woche leider nicht kommen, weil ich krank bin. Ich fehle eine Woche. Was kann ich üben? Viele Grüße'
      expect(await service.handIn({ base: revision, id: letter, letter: { plan, text }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })

      expect(await service.photo(id)).toBeNull()
      expect(newFiles(before)).toEqual([])
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [], photosGone: true })
    })

    test('go after 7 days at the latest, and so does any file without a photo', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const { id } = (await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })) as { id: number }
      const stray = path.join(media, 'letter-photos', 'stray.jpg')
      writeFileSync(stray, 'x')
      utimesSync(stray, new Date(Date.now() - 2 * 60 * 60 * 1000), new Date(Date.now() - 2 * 60 * 60 * 1000))

      await cleanUp(new Date(Date.now() + 6 * DAY))
      expect(await service.photo(id)).not.toBeNull()
      expect(existsSync(stray)).toBe(false)
      await cleanUp(new Date(Date.now() + 7 * DAY + 60_000))
      expect(await service.photo(id)).toBeNull()
      expect(filesNow()).toEqual([])
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [], photosGone: true })
    })

    test('of a letter with 3 already are refused before they are looked at (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      for (const take of ['p-1', 'p-2', 'p-3']) await service.addPhoto({ bytes: await photo(1200, 900), letter, take })
      // Not even decoded: anything at all is "full".
      expect(await service.addPhoto({ bytes: Buffer.from('Liebe Frau Lorenz'), letter, take: 'p-4' })).toEqual({ kind: 'refused', reason: 'full' })
    })

    test('are refused with more pixels than a phone makes: 50 MP for JPEG, 25 MP for PNG (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      expect(await service.addPhoto({ bytes: await photo(6000, 5000, 'png'), letter, take: 'png-30' })).toEqual({ kind: 'refused', reason: 'too-many-pixels' })
      expect(await service.addPhoto({ bytes: await photo(6000, 5000), letter, take: 'jpeg-30' })).toMatchObject({ kind: 'added' })
      expect(await service.addPhoto({ bytes: await photo(7100, 7100), letter, take: 'jpeg-50' })).toEqual({ kind: 'refused', reason: 'too-many-pixels' })
    }, 60_000)

    test('of one letter go together, 7 days after the first of them (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const first = (await service.addPhoto({ bytes: await photo(1200, 900), letter, take: 'p-1' })) as { id: number }
      const second = (await service.addPhoto({ bytes: await photo(1200, 900), letter, take: 'p-2' })) as { id: number }
      // The first page was taken almost 7 days before the second.
      await payload.db.updateOne({ collection: 'exam-letter-photos', data: { sentAt: new Date(Date.now() - 7 * DAY + 60_000).toISOString() }, id: first.id })
      await cleanUp(new Date(Date.now() + 2 * 60_000))
      expect([await service.photo(first.id), await service.photo(second.id)]).toEqual([null, null])
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [], photosGone: true })
    })

    test('past their 7 days are gone at once, before the clean-up comes (fix 2)', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const old = (await service.addPhoto({ bytes: await photo(1200, 900), letter, take: 'p-1' })) as { id: number }
      await payload.db.updateOne({ collection: 'exam-letter-photos', data: { sentAt: new Date(Date.now() - 7 * DAY - 60_000).toISOString() }, id: old.id })

      // A reading sends nothing of them.
      await service.readPhotos(letter)
      answerRead()
      await reader().work()
      expect(provider.last).toBeUndefined()
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [], photosGone: true, state: 'draft' })

      // A new page begins a new set, with 7 days of its own, and is not lost at the next clean-up.
      const fresh = (await service.addPhoto({ bytes: await photo(1200, 900), letter, take: 'p-2' })) as { id: number }
      await cleanUp(new Date())
      expect(await service.photo(fresh.id)).not.toBeNull()
      expect((await letterOf(service)).handwriting!.photos.map(({ id }) => id)).toEqual([fresh.id])
    })

    test('past their 7 days take no new page into their set (fix 2)', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const old = (await service.addPhoto({ bytes: await photo(1200, 900), letter, take: 'p-1' })) as { id: number }
      await payload.db.updateOne({ collection: 'exam-letter-photos', data: { sentAt: new Date(Date.now() - 7 * DAY - 60_000).toISOString() }, id: old.id })
      const fresh = await service.addPhoto({ bytes: await photo(1200, 900), letter, take: 'p-2' })
      expect(fresh).toMatchObject({ kind: 'added' })
      expect(await service.photo((fresh as { id: number }).id)).not.toBeNull()
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [expect.objectContaining({ id: (fresh as { id: number }).id })] })
    })

    test('go into the download while they are kept', async () => {
      const service = serviceOf(learner)
      const letter = await byHand(service)
      const { id } = (await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })) as { id: number }
      const { AccountService } = await import('@/features/account/service')
      let text = ''
      for await (const part of new AccountService(async () => payload).ownData({ accountStatus: 'active', id: learner.id, role: 'learner' })) text += part
      const data = JSON.parse(text)

      expect(data.examLetterPhotos).toEqual([expect.objectContaining({ id, photo: `data:image/jpeg;base64,${(await service.photo(id))!.toString('base64')}` })])
      expect(data.examLetterPhotos[0]).not.toHaveProperty('file')
      expect(data.examHandwritings).toEqual([expect.objectContaining({ state: 'draft' })])
      expect(data.examHandwritings[0]).not.toHaveProperty('lease')
    })

    test.each([
      [
        'the learner',
        async ({ email, id }: TestAccount) => {
          const { AccountService } = await import('@/features/account/service')
          expect(await new AccountService(async () => payload).deleteOwnAccount({ email, id }, PASSWORD)).toEqual({ kind: 'deleted' })
        },
      ],
      ['an admin', async ({ id }: TestAccount) => void (await payload.delete({ collection: 'users', id, overrideAccess: true }))],
    ])('go with the account when %s deletes it: rows and files', async (_by, deleteAccount) => {
      const leaving = await createAccount(payload, `Leaving ${(number += 1)}`, { exams: ['dtz-b1', 'lid'], features: [] })
      const service = serviceOf(leaving, [])
      const letter = await byHand(service)
      const before = filesNow().length
      await service.addPhoto({ bytes: await photo(), letter, take: 'p-1' })
      expect(filesNow()).toHaveLength(before + 1)

      await deleteAccount(leaving)

      const left = async (collection: 'exam-handwritings' | 'exam-letter-photos') =>
        (await payload.count({ collection, overrideAccess: true, where: { learner: { equals: leaving.id } } })).totalDocs
      expect([await left('exam-handwritings'), await left('exam-letter-photos')]).toEqual([0, 0])
      expect(filesNow()).toHaveLength(before)
    })
  })

  describe('reading the photos', () => {
    /** A letter by hand with two photos. */
    async function photographed(service = serviceOf(learner)) {
      const letter = await byHand(service)
      for (const take of ['p-1', 'p-2']) await service.addPhoto({ bytes: await photo(), letter, take })
      return letter
    }

    test('goes on in the background with one handwriting request, and what was read goes into the empty letter as written', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      expect((await letterOf(service)).handwriting).toMatchObject({ read: null, state: 'waiting' })
      expect(readSoon).toHaveBeenCalledTimes(1)
      // Nothing changes the photos while they are read.
      expect(await service.addPhoto({ bytes: await photo(), letter, take: 'p-3' })).toEqual({ kind: 'refused', reason: 'closed' })

      answerRead()
      await reader().work()
      const sent = provider.last!
      expect(sent.purpose).toBe('handwriting')
      expect(sent.messages[0].parts.filter((part) => typeof part !== 'string')).toEqual([
        { image: expect.any(Uint8Array), type: 'image/jpeg' },
        { image: expect.any(Uint8Array), type: 'image/jpeg' },
      ])
      expect(sent.instructions).toMatch(/never correct/i)
      expect(sent.instructions).toContain('[?]')
      expect((await usage()).map(({ purpose, work }) => [purpose, work])).toEqual([['handwriting', expect.stringMatching(/^exam_handwritings:\d+$/)]])

      const now = await letterOf(service)
      expect(now).toMatchObject({ state: 'draft', text: read })
      expect(now.handwriting).toMatchObject({ filledIn: true, photos: [{ id: expect.any(Number) }, { id: expect.any(Number) }], read: { readable: true, text: read }, state: 'done' })
    })

    test('is corrected in the letter and confirmed by handing it in, then graded like a typed letter without the photos', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      answerRead()
      await reader().work()
      const corrected = 'Liebe Frau Lorenz,\n\nich kan nächste Woche nicht kommen, weil ich krank bin. Ich fehle eine Woche. Was kann ich zu Hause üben? Ich brauche das Material. Viele Grüße'
      const { revision } = await letterOf(service)
      expect(await service.handIn({ base: revision, id: letter, letter: { plan, text: corrected }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })
      expect(gradeSoon).toHaveBeenCalledTimes(1)
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [], photosGone: true })

      provider.next = { outcome: 'answered' }
      await grader().work()
      const graded = provider.last!
      expect(graded.purpose).toBe('grading')
      expect(graded.messages.flatMap(({ parts }) => parts).some((part) => typeof part !== 'string')).toBe(false)
      expect(JSON.stringify(graded.messages)).toContain('weil ich krank bin')
    })

    test('goes not over a letter that has a text: it waits beside it', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      const { revision } = await letterOf(service)
      expect(await service.save({ base: revision, id: letter, letter: { plan, text: 'Liebe Frau' }, revision: 'w-1' })).toEqual({ kind: 'saved' })
      await service.readPhotos(letter)
      answerRead()
      await reader().work()
      const now = await letterOf(service)
      expect(now).toMatchObject({ revision: 'w-1', text: 'Liebe Frau' })
      expect(now.handwriting).toMatchObject({ filledIn: false, read: { readable: true, text: read } })
    })

    test('that finds no letter in the photos says so, and fills nothing in', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      answerRead('', false)
      await reader().work()
      const now = await letterOf(service)
      expect(now.text).toBe('')
      expect(now.handwriting).toMatchObject({ filledIn: false, read: { readable: false, text: '' }, state: 'done' })
    })

    test('is not asked for without AI, consent or photos, and says why', async () => {
      const without = serviceOf(learner, [])
      const letter = await byHand(without)
      await without.readPhotos(letter)
      expect((await letterOf(without)).handwriting).toMatchObject({ state: 'draft' })
      await without.addPhoto({ bytes: await photo(), letter, take: 'p-1' })
      await without.readPhotos(letter)
      expect((await letterOf(without)).handwriting).toMatchObject({ failure: 'not-allowed', state: 'failed' })
      await ai.withdrawConsent(learner)
      await serviceOf(learner).readPhotos(letter)
      expect((await letterOf(without)).handwriting).toMatchObject({ failure: 'no-consent', state: 'failed' })
      expect(readSoon).not.toHaveBeenCalled()
      expect(await usage()).toEqual([])
    })

    test('that failed is asked for again only when the learner wants it, and photos may change meanwhile', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      provider.next = { again: undefined, outcome: 'failed' }
      await reader().work()
      expect((await letterOf(service)).handwriting).toMatchObject({ failure: 'failed', state: 'failed' })
      await reader().work()
      expect(await usage()).toHaveLength(1)

      expect(await service.addPhoto({ bytes: await photo(), letter, take: 'p-3' })).toMatchObject({ kind: 'added' })
      await service.readPhotos(letter)
      answerRead()
      await reader().work()
      expect((await letterOf(service)).handwriting).toMatchObject({ read: { text: read }, state: 'done' })
    })

    test('that found no letter can be read again once the photos change, and then fills in the empty letter (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      answerRead('', false)
      await reader().work()
      expect((await letterOf(service)).handwriting).toMatchObject({ read: { readable: false }, state: 'done' })

      // A clearer photo: the reading is to be done again.
      expect(await service.addPhoto({ bytes: await photo(), letter, take: 'p-3' })).toMatchObject({ kind: 'added' })
      expect((await letterOf(service)).handwriting).toMatchObject({ filledIn: false, read: null, state: 'draft' })
      await service.readPhotos(letter)
      answerRead()
      await reader().work()
      expect(provider.last!.messages[0].parts.filter((part) => typeof part !== 'string')).toHaveLength(3)
      const now = await letterOf(service)
      expect(now.text).toBe(read)
      expect(now.handwriting).toMatchObject({ filledIn: true, read: { readable: true, text: read }, state: 'done' })
      expect((await usage()).map(({ purpose }) => purpose)).toEqual(['handwriting', 'handwriting'])
    })

    test('that was done is to be done again when a photo is removed, and then goes beside the letter it filled (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      answerRead()
      await reader().work()
      const [, second] = (await letterOf(service)).handwriting!.photos
      await service.removePhoto(second.id)
      expect((await letterOf(service)).handwriting).toMatchObject({ photos: [{ id: expect.any(Number) }], read: null, state: 'draft' })
      await service.readPhotos(letter)
      answerRead('Liebe Frau Lorenz, nur eine Seite.')
      await reader().work()
      const now = await letterOf(service)
      expect(now.text).toBe(read)
      expect(now.handwriting).toMatchObject({ filledIn: false, read: { text: 'Liebe Frau Lorenz, nur eine Seite.' }, state: 'done' })
    })

    test('that has not begun is called off when the letter is handed in, and costs nothing (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      const { revision } = await letterOf(service)
      const text = 'Liebe Frau Lorenz, ich kann nächste Woche leider nicht kommen, weil ich krank bin. Ich fehle eine Woche. Was kann ich üben? Viele Grüße'
      expect(await service.handIn({ base: revision, id: letter, letter: { plan, text }, revision: 'r-end' })).toEqual({ kind: 'handed-in' })
      expect((await letterOf(service)).handwriting).toMatchObject({ state: 'draft' })
      answerRead()
      await reader().work()
      expect(provider.last).toBeUndefined()
      expect(await usage()).toEqual([])
    })

    test('"Type it myself" is remembered for the letter (review 1)', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      expect((await letterOf(service)).handwriting).toMatchObject({ typesItself: false })
      await service.typeItself(letter)
      expect((await letterOf(serviceOf(learner))).handwriting).toMatchObject({ typesItself: true })
      // Only for one's own letter.
      const other = serviceOf(await createAccount(payload, `Other ${number}`, { exams: ['dtz-b1', 'lid'], features: ['ai'] }))
      const theirs = await photographed(other)
      await service.typeItself(theirs)
      expect((await letterOf(other)).handwriting).toMatchObject({ typesItself: false })
    })

    test('"Type it myself" is undone by other photos or by asking for a reading (fix 2)', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      const typesItself = async () => (await letterOf(serviceOf(learner))).handwriting!.typesItself

      await service.typeItself(letter)
      const added = await service.addPhoto({ bytes: await photo(), letter, take: 'p-typed' })
      expect(added).toMatchObject({ kind: 'added' })
      expect(await typesItself()).toBe(false)

      await service.typeItself(letter)
      await service.removePhoto(added.kind === 'added' ? added.id : 0)
      expect(await typesItself()).toBe(false)

      await service.typeItself(letter)
      await service.readPhotos(letter)
      expect(await typesItself()).toBe(false)
    })

    test('of photos that are gone meanwhile sends nothing', async () => {
      const service = serviceOf(learner)
      const letter = await photographed(service)
      await service.readPhotos(letter)
      await cleanUp(new Date(Date.now() + 8 * DAY))
      await reader().work()
      expect((await letterOf(service)).handwriting).toMatchObject({ state: 'failed' })
      expect(await usage()).toEqual([])
    })
  })
})
