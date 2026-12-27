/**
 * A real Postgres on which every page that can be fetched ahead has something it could write: an account with both exams
 * whose time ran out at a reading task, a mock exam (in Schreiben, with a letter begun) and a test "Leben in
 * Deutschland", with no plan for the day and no progress snapshot.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { loadExampleCatalogue } from '@/lib/lid-import/load'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { restApi, type ApiAccount } from '@/test/rest-api'

const DAY = 86_400_000

export interface AheadFixture {
  /** A learner with these exams (both, unless said) and the grammar path, with everything overdue as above. */
  addLearner(name: string, exams?: ('dtz-b1' | 'lid')[]): Promise<ApiAccount>
  close(): Promise<void>
  payload: Payload
}

export async function aheadFixture(suffix: string): Promise<AheadFixture> {
  const mediaDirBefore = process.env.MEDIA_DIR
  const media = mkdtempSync(path.join(tmpdir(), 'vashabid-ahead-'))
  process.env.MEDIA_DIR = media
  // Never a real provider, whatever the environment says.
  const providerBefore = process.env.AI_PROVIDER
  process.env.AI_PROVIDER = 'fake'
  const { close, payload } = await realPayload(suffix)
  const api = restApi(payload)

  const bundle = bundleCopy()
  const whole = bundle.addWholeForm(1)
  bundle.change('audio/manifest.json', (manifest) => {
    for (const key of whole.filter((each) => each.includes('hoeren'))) manifest.tasks[key] = manifest.tasks[`beispiel-${key.split('-').slice(2, 4).join('-')}`]
  })
  // A reading task to practise; the example's own belong to its practice exam.
  bundle.write('tasks/frei-1.json', { ...bundle.read('tasks/beispiel-lesen-1.json'), key: 'frei-1', pool: 'practice' })
  await loadExamBundle(payload, readExamBundle(bundle.directory))
  await loadExampleCatalogue(payload)
  const { docs: tasks } = await payload.find({ collection: 'exam-tasks', overrideAccess: true, pagination: false })
  const taskId = Object.fromEntries(tasks.map(({ id, importKey }) => [importKey, id]))

  const addLearner = async (name: string, exams: ('dtz-b1' | 'lid')[] = ['dtz-b1', 'lid']) => {
    const account = await api.account(name, 'learner')
    await payload.update({ collection: 'users', id: account.id, data: { exams, features: ['ai'] }, overrideAccess: true })
    await payload.create({ collection: 'learner-profiles', data: { dailyStudyTarget: '30', germanLevel: 'A2', learningGoal: 'study', learningOptions: { grammarPath: true }, practiceStyle: 'grammar', primarySupportLanguage: 'en', user: account.id }, overrideAccess: true })

    const { ai } = await import('@/lib/ai')
    if ((await ai().giveConsent({ id: account.id }, 'fake')).kind !== 'agreed') throw new Error('No consent was given')

    const { mockServiceFor } = await import('@/features/exam-area/mock/service')
    const { itemTaskServiceFor } = await import('@/features/exam-area/item-tasks/service')
    const { lidServiceFor } = await import('@/features/exam-area/lid/service')
    const started = new Date(Date.now() - 2 * DAY)
    const get = async () => payload

    const reading = itemTaskServiceFor({ id: account.id }, ['lesen-1'], get)
    if ((await reading.begin(taskId['frei-1'], 'exam', started)) === null) throw new Error('No reading attempt began')

    const lid = lidServiceFor({ accountStatus: 'active', id: account.id, role: 'learner' }, get)
    await lid.saveSettings({ date: null, state: 'bayern' })
    if (typeof (await lid.beginTest(started, Math.random)) !== 'number') throw new Error('No test began')

    const mocks = mockServiceFor({ features: [], id: account.id }, { payload: get })
    const begun = await mocks.begin(1, started)
    if (begun.kind !== 'begun') throw new Error('No mock began')
    let now = started
    let view = await mocks.view(begun.mock, now)
    while (view?.kind === 'section' && view.section !== 'schreiben') {
      now = new Date(now.getTime() + view.msLeft + 1000)
      view = await mocks.view(begun.mock, now)
    }
    if (view?.kind !== 'section' || view.section !== 'schreiben') throw new Error('The mock is not in Schreiben')
    if ((await mocks.chooseLetter(begun.mock, view.tasks[0].id, now)) !== 'chosen') throw new Error('No letter was chosen')
    const { SubmissionRepository } = await import('@/features/exam-area/writing/repository')
    const letter = (await new SubmissionRepository({ id: account.id }, get).findOfMock(begun.mock))!
    // Long enough to be graded: its hand-in asks whether it may be, on the way to waiting for a grade.
    const text = 'Sehr geehrte Damen und Herren, ich habe eine Frage zu meinem Kurs am Montag. '.repeat(6)
    const saved = await mocks.saveLetter(begun.mock, { base: letter.revision, id: letter.id, letter: { plan: letter.plan, text }, revision: crypto.randomUUID() }, now)
    if (saved.kind !== 'saved') throw new Error(`The letter was not saved: ${saved.kind}`)
    return account
  }

  return {
    addLearner,
    close: async () => {
      await close()
      bundle.drop()
      if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
      else process.env.MEDIA_DIR = mediaDirBefore
      if (providerBefore === undefined) delete process.env.AI_PROVIDER
      else process.env.AI_PROVIDER = providerBefore
      rmSync(media, { force: true, recursive: true })
    },
    payload,
  }
}

/** Every statement that changes a row, as it reaches Postgres, from now on. */
export async function recordWrites(payload: Payload): Promise<{ stop(): void; writes: string[] }> {
  const pool = (payload.db as unknown as { pool: { connect(): Promise<{ release(): void }> } }).pool
  const client = await pool.connect()
  const prototype = Object.getPrototypeOf(client) as { query: (...args: unknown[]) => unknown }
  client.release()
  const original = prototype.query
  const writes: string[] = []
  prototype.query = function (this: unknown, ...args: unknown[]) {
    const [first] = args
    const text = typeof first === 'string' ? first : ((first as { text?: string } | undefined)?.text ?? '')
    if (/^\s*(insert|update|delete)\b|\b(insert\s+into|delete\s+from)\b|\bupdate\s+"[a-z0-9_]+"\s+set\b/i.test(text)) writes.push(text.replace(/\s+/g, ' ').trim().slice(0, 90))
    return original.apply(this, args)
  }
  return { stop: () => void (prototype.query = original), writes }
}
