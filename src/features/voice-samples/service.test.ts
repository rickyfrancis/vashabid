// @vitest-environment node
import { chmod, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { VoiceSampleFiles } from './files'
import { VoiceSampleService } from './service'
import type { VoiceSampleStep } from './steps'
import { InMemoryVoiceSamples } from './test-support/in-memory'
import { tone } from './test-support/tones'

const LEARNER = 7
const OTHER = 8
const DAY = 24 * 60 * 60 * 1000
const learner = { admin: false, id: LEARNER }

let root: string
let folder: string
let now: Date
let rows: InMemoryVoiceSamples
let service: VoiceSampleService

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'vashabid-voice-'))
  folder = path.join(root, 'made-when-needed')
  now = new Date('2026-12-01T09:00:00.000Z')
  rows = new InMemoryVoiceSamples()
  service = new VoiceSampleService(rows, new VoiceSampleFiles(folder), () => now)
})

afterEach(async () => {
  await chmod(folder, 0o700).catch(() => {})
  await rm(root, { force: true, recursive: true })
})

const sound = (step: VoiceSampleStep = 'read-aloud'): { agreed: boolean; agreedAt: null | string; bytes: Buffer; seconds: number; step: string } => ({ agreed: true, agreedAt: now.toISOString(), bytes: tone('webm'), seconds: 61.4, step })
const files = (): Promise<string[]> => readdir(folder).catch(() => [])
async function send(from = LEARNER, sample: Partial<ReturnType<typeof sound>> = {}) {
  const result = await service.send(from, { ...sound(), ...sample })
  if (result.kind !== 'sent') throw new Error(result.reason)
  return result.sample
}

describe('sending a sample', () => {
  test('keeps its sound in a file with a random name, and the facts about it beside', async () => {
    const sample = await send()

    expect(sample).toEqual({
      id: 1,
      keptUntil: '2026-12-31T09:00:00.000Z',
      seconds: 61,
      sentAt: '2026-12-01T09:00:00.000Z',
      step: 'read-aloud',
    })
    const [name] = await files()
    expect(name).toMatch(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.webm$/)
    expect(await readFile(path.join(folder, name))).toEqual(tone('webm'))
    expect(rows.rows).toEqual([
      { agreedAt: now, bytes: 1652, deletedAt: null, file: name, id: 1, learner: LEARNER, seconds: 61, sentAt: now, step: 'read-aloud', type: 'audio/webm' },
    ])
  })

  test.each([
    ['the browser says when', '2026-12-01T08:58:30.000Z', '2026-12-01T08:58:30.000Z'],
    ['it was a day ago', '2026-11-30T09:00:00.000Z', '2026-11-30T09:00:00.000Z'],
    ['it was longer ago', '2026-11-30T08:59:59.000Z', '2026-12-01T09:00:00.000Z'],
    ["the browser's clock is ahead", '2026-12-01T09:00:01.000Z', '2026-12-01T09:00:00.000Z'],
  ])('keeps the time of the agreement, not of the sending: %s', async (_, agreedAt, kept) => {
    await send(LEARNER, { agreedAt })
    expect(rows.rows[0].agreedAt.toISOString()).toBe(kept)

    // The agreement stands while there are samples.
    now = new Date('2026-12-01T10:00:00.000Z')
    await send(LEARNER, { agreedAt: '2026-12-01T09:59:00.000Z', step: 'weekend' })
    expect(rows.rows[1].agreedAt.toISOString()).toBe(kept)
  })

  test('needs a new agreement when no sample is left: deleting the last one withdrew it', async () => {
    const { id } = await send()
    await send(LEARNER, { agreedAt: null, step: 'weekend' })
    await service.delete(LEARNER, id)
    // Another tab of the learner's still has a recording, and the agreement with the sample that is left.
    const { id: last } = await send(LEARNER, { agreedAt: null })
    for (const { id: each } of await service.list(LEARNER)) await service.delete(LEARNER, each)
    expect(await service.listen(learner, last)).toBeNull()

    for (const agreedAt of [null, '', 'yesterday']) {
      expect(await service.send(LEARNER, { ...sound(), agreedAt })).toEqual({ kind: 'refused', reason: 'not-agreed' })
    }
    expect([await files(), rows.rows]).toEqual([[], []])
    expect((await send()).step).toBe('read-aloud')
  })

  test.each(['webm', 'ogg', 'mp4'] as const)('takes what browsers record: %s', async (extension) => {
    await send(LEARNER, { bytes: tone(extension) })
    expect(await files()).toEqual([expect.stringMatching(new RegExp(`\\.${extension}$`))])
  })

  test.each<[string, Partial<ReturnType<typeof sound>>, string]>([
    ['without the agreement', { agreed: false }, 'not-agreed'],
    ['with nothing in it', { bytes: Buffer.alloc(0) }, 'empty'],
    ['over 10 MB', { bytes: Buffer.concat([tone('webm')], 10 * 1024 * 1024 + 1) }, 'too-large'],
    ['longer than two minutes', { seconds: 126 }, 'too-long'],
    ['without a length', { seconds: Number.NaN }, 'invalid'],
    ['with a negative length', { seconds: -1 }, 'invalid'],
    ['for a step there is not', { step: 'singing' as VoiceSampleStep }, 'invalid'],
    ['that is no recording', { bytes: Buffer.from('<!doctype html>') }, 'not-audio'],
  ])('is refused %s, and nothing is kept', async (_, sample, reason) => {
    expect(await service.send(LEARNER, { ...sound(), ...sample })).toEqual({ kind: 'refused', reason })
    expect(await files()).toEqual([])
    expect(rows.rows).toEqual([])
  })

  test('takes one of exactly 10 MB, and one that stopped a moment after two minutes', async () => {
    await send(LEARNER, { bytes: Buffer.concat([tone('webm')], 10 * 1024 * 1024), seconds: 121 })
    expect(await files()).toHaveLength(1)
  })

  test('again for a step replaces the sample, file and all, and leaves the others', async () => {
    const other = await send(OTHER)
    const introduction = await send(LEARNER, { step: 'introduction' })
    await send()
    const before = await files()
    now = new Date(now.getTime() + DAY)

    const second = await send(LEARNER, { bytes: tone('ogg') })

    expect((await service.list(LEARNER)).map(({ id }) => id)).toEqual([second.id, introduction.id])
    expect((await service.list(OTHER)).map(({ id }) => id)).toEqual([other.id])
    const after = await files()
    expect(after).toHaveLength(3)
    expect(after.filter((name) => before.includes(name))).toHaveLength(2)
    // The agreement is the one given with the first sample.
    expect(rows.rows.find(({ id }) => id === second.id)?.agreedAt).toEqual(new Date('2026-12-01T09:00:00.000Z'))
  })

  test('that cannot be recorded leaves no file behind', async () => {
    vi.spyOn(rows, 'replace').mockRejectedValueOnce(new Error('connection lost'))
    await expect(service.send(LEARNER, sound())).rejects.toThrow('connection lost')
    expect(await files()).toEqual([])
  })
})

describe('listening to a sample', () => {
  test('is for the learner and an admin, nobody else', async () => {
    const { id } = await send()
    const heard = { bytes: tone('webm'), step: 'read-aloud', type: 'audio/webm' }

    expect(await service.listen(learner, id)).toMatchObject(heard)
    expect(await service.listen({ admin: true, id: 1 }, id)).toMatchObject(heard)
    expect(await service.listen({ admin: false, id: OTHER }, id)).toBeNull()
    expect(await service.listen(learner, id + 1)).toBeNull()
  })

  test('is over after 30 days, also before its file is removed', async () => {
    const { id } = await send()
    now = new Date(now.getTime() + 30 * DAY + 1)
    expect(await service.listen(learner, id)).toBeNull()
    expect(await service.list(LEARNER)).toEqual([])
  })

  test('answers nothing when the file is gone', async () => {
    const { id } = await send()
    await rm(folder, { recursive: true })
    expect(await service.listen(learner, id)).toBeNull()
  })
})

describe('deleting a sample', () => {
  test('removes the file and the row', async () => {
    const { id } = await send()
    const kept = await send(LEARNER, { step: 'weekend' })

    expect(await service.delete(LEARNER, id)).toBe('deleted')

    expect(await files()).toEqual([rows.rows[0].file])
    expect(rows.rows.map((row) => row.id)).toEqual([kept.id])
    expect(await service.delete(LEARNER, id)).toBe('missing')
  })

  test("is refused for somebody else's", async () => {
    const { id } = await send()
    expect(await service.delete(OTHER, id)).toBe('missing')
    expect(await files()).toHaveLength(1)
  })

  test('says so in the row when the file cannot be removed, gives it to nobody, and tries again', async () => {
    const { id } = await send()
    await chmod(folder, 0o500)

    expect(await service.delete(LEARNER, id)).toBe('pending')
    expect(rows.rows).toMatchObject([{ deletedAt: now, id }])
    expect(await service.list(LEARNER)).toEqual([])
    expect(await service.listen(learner, id)).toBeNull()
    expect(await files()).toHaveLength(1)

    await service.cleanUp()
    expect(rows.rows).toMatchObject([{ id }])

    await chmod(folder, 0o700)
    await service.cleanUp()
    expect(await files()).toEqual([])
    expect(rows.rows).toEqual([])
  })
})

describe('cleaning up', () => {
  test('removes samples sent 30 days ago, files too, and no others', async () => {
    await send()
    now = new Date(now.getTime() + DAY)
    const younger = await send(LEARNER, { step: 'weekend' })

    now = new Date('2026-12-31T08:59:59.000Z')
    await service.cleanUp()
    expect(await files()).toHaveLength(2)

    now = new Date('2026-12-31T09:00:01.000Z')
    await service.cleanUp()
    expect(rows.rows.map(({ id }) => id)).toEqual([younger.id])
    expect(await files()).toEqual([rows.rows[0].file])
  })

  test('removes files no sample has, such as a deleted account left, but not one being sent', async () => {
    await send()
    now = new Date()
    rows.rows[0].sentAt = now
    const left = ['11111111-1111-4111-8111-111111111111.webm', '22222222-2222-4222-8222-222222222222.ogg']
    for (const name of left) await writeFile(path.join(folder, name), 'sound')
    const longAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000)
    await utimes(path.join(folder, left[0]), longAgo, longAgo)

    await service.cleanUp()

    expect((await files()).sort()).toEqual([rows.rows[0].file, left[1]].sort())
  })

  test('has nothing to do before the first sample', async () => {
    await expect(service.cleanUp()).resolves.toBeUndefined()
  })
})
