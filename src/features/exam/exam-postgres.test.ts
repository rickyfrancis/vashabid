// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { GRAPHQL_POST, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { SEED_CONTEXT_FLAG } from '../../../collections/hooks/users'
import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { examPartKeys, examParts } from './parts'
import type { ExamService } from './service'

/**
 * Who can read exam tasks: over the API only editors and admins, and the
 * site's normal reader without right answers, explanations and transcript.
 * On a real Postgres, with the example bundle.
 */
const url = process.env.DATABASE_URL
const example = path.resolve('src/lib/exam-import/example')
const handlers = { GET: REST_GET, PATCH: REST_PATCH, POST: REST_POST }
const collections = ['exam-tasks', 'exam-forms', 'exam-study-letters', 'exam-strategy-pages'] as const
type Role = 'admin' | 'editor' | 'learner' | 'visitor'

describe.skipIf(!url)('reading exam tasks (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let media: string
  let service: ExamService
  const tokens: Partial<Record<Role, string>> = {}
  const mediaDirBefore = process.env.MEDIA_DIR

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-exam-media-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('exam_read'))
    for (const role of ['admin', 'editor', 'learner'] as const) {
      const email = `${role}@example.com`
      const password = 'a-long-enough-password'
      await payload.create({
        collection: 'users',
        // Without the seed's mark every new account is a learner.
        context: { [SEED_CONTEXT_FLAG]: true },
        data: { accountStatus: 'active', displayName: role, email, password, role, supportMode: 'en', uiLocale: 'en', startPage: 'home' },
        overrideAccess: true,
      })
      tokens[role] = (await payload.login({ collection: 'users', data: { email, password } })).token
    }
    const copy = bundleCopy()
    copy.addWholeForm(1)
    await loadExamBundle(payload, readExamBundle(copy.directory))
    copy.drop()
    // Imported late: it loads the Payload config, which takes the database as it finds it.
    service = new (await import('./service')).ExamService(async () => payload)
  }, 180_000)

  afterAll(async () => {
    await close?.()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  const headersOf = (as: Role): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(tokens[as] ? { Authorization: `JWT ${tokens[as]}` } : {}),
  })

  async function call(method: keyof typeof handlers, route: string, as: Role, body?: object) {
    const config = (await import('../../../payload.config')).default
    const request = new Request(`http://localhost/api/${route}`, {
      body: body && JSON.stringify(body),
      headers: headersOf(as),
      method,
    })
    const slug = new URL(request.url).pathname.split('/').slice(2)
    const response = await handlers[method](config)(request, { params: Promise.resolve({ slug }) })
    return { body: await response.json(), status: response.status }
  }

  const idOf = async (key: string) =>
    (await payload.find({ collection: 'exam-tasks', overrideAccess: true, where: { importKey: { equals: key } } })).docs[0].id

  describe('over the API', () => {
    test.each(['visitor', 'learner'] as const)('a %s can neither list nor open tasks, forms and their versions', async (role) => {
      const id = await idOf('beispiel-hoeren-1')
      for (const collection of collections) {
        for (const route of [collection, `${collection}/${id}`, `${collection}/count`, `${collection}/versions`]) {
          const { body, status } = await call('GET', `${route}?draft=true&depth=2`, role)
          expect({ route, status }).toEqual({ route, status: 403 })
          expect(JSON.stringify(body)).not.toContain('Werkstatt')
        }
      }
      for (const route of ['import-conflicts', 'import-runs']) expect((await call('GET', route, role)).status).toBe(403)
    })

    test('GraphQL gives an editor the tasks, and the same query gives a learner nothing', async () => {
      const config = (await import('../../../payload.config')).default
      const ask = async (as: Role) => {
        const response = await GRAPHQL_POST(config)(
          new Request('http://localhost/api/graphql', {
            body: JSON.stringify({
              query: '{ ExamTasks(where: { importKey: { equals: "beispiel-hoeren-1" } }) { docs { title items { answer } } } }',
            }),
            headers: headersOf(as),
            method: 'POST',
          }),
        )
        return response.json()
      }
      expect(await ask('editor')).toEqual({
        data: { ExamTasks: { docs: [{ items: [{ answer: 'c' }], title: 'Die Werkstatt braucht länger' }] } },
      })
      for (const role of ['learner', 'visitor'] as const) {
        const body = await ask(role)
        expect(body.errors[0].message).toBe('You are not allowed to perform this action.')
        expect(body.data?.ExamTasks ?? null).toBeNull()
      }
    })

    test('a learner writes none', async () => {
      const id = await idOf('beispiel-hoeren-1')
      expect((await call('PATCH', `exam-tasks/${id}`, 'learner', { title: 'x' })).status).toBe(403)
      expect((await call('POST', 'exam-tasks', 'learner', { title: 'x' })).status).toBe(403)
    })

    test('an editor reads a task with its answers and saves a correction as a draft', async () => {
      const id = await idOf('beispiel-hoeren-2')
      const { body } = await call('GET', `exam-tasks/${id}`, 'editor')
      expect(body).toMatchObject({ items: [{ answer: 'b' }], transcript: { place: 'Radio, Wetterbericht' } })
      const saved = await call('PATCH', `exam-tasks/${id}?draft=true`, 'editor', { title: 'Das Wetter', _status: 'draft' })
      expect(saved.status).toBe(200)
      expect(saved.body.doc).toMatchObject({ _status: 'draft', edited: true, title: 'Das Wetter' })
    })

    test('an admin publishes a correction, but not one that breaks the task', async () => {
      const id = await idOf('beispiel-lesen-3')
      const { body } = await call('GET', `exam-tasks/${id}`, 'admin')
      const withAnswer = (answer: string) => ({
        _status: 'published',
        items: [body.items[0], { ...body.items[1], answer }],
      })
      const broken = await call('PATCH', `exam-tasks/${id}`, 'admin', withAnswer('x'))
      expect(broken.status).toBe(400)
      expect(broken.body.errors[0].data.errors).toEqual([
        { message: expect.stringContaining('items[1].answer'), path: 'items.1.answer' },
      ])
      const corrected = await call('PATCH', `exam-tasks/${id}`, 'admin', withAnswer('c'))
      expect(corrected.status).toBe(200)
      expect(corrected.body.doc).toMatchObject({ edited: true, items: [{}, { answer: 'c' }] })
    })

    test('the photo of a published task keeps its license name', async () => {
      const { photo } = await payload.findByID({ collection: 'exam-tasks', depth: 0, id: await idOf('beispiel-sprechen-2'), overrideAccess: true })
      const { body, status } = await call('PATCH', `media/${photo}`, 'admin', { source: { licenseName: '' } })
      expect(status).toBe(400)
      expect(JSON.stringify(body)).toContain('A published exam task shows this image')
    })
  })

  describe('in the site', () => {
    test('the normal reader leaves out right answers, explanations, transcript and title', async () => {
      const task = await service.getTask(await idOf('beispiel-hoeren-3'))
      expect(task).toEqual({
        exampleAnswer: null,
        id: await idOf('beispiel-hoeren-3'),
        items: [
          { options: [], prompt: 'Mira und Jonas arbeiten zusammen.', type: 'true-false' },
          {
            options: ['Am Freitag früher arbeiten.', 'Am Freitag frei haben.', 'Am Montag tauschen.'],
            prompt: 'Was möchte Mira?',
            type: 'choice',
          },
        ],
        level: 'B1',
        part: 'hoeren-3',
        photo: null,
        points: [],
        pool: 'practice',
        situation: null,
        statements: [],
        texts: [],
        topic: 'arbeit',
      })
    })

    test('nothing a learner must not see is in any task it returns', async () => {
      const { tasks } = readExamBundle(example)
      for (const file of tasks) {
        const read = JSON.stringify(await service.getTask(await idOf(file.key)))
        const hidden = [
          file.key,
          file.title,
          ...('transcript' in file ? [file.transcript.place, ...file.transcript.turns.map(({ text }) => text)] : []),
          ...('items' in file ? file.items.flatMap(({ explanation }) => [explanation.english, explanation.german]) : []),
          ...('modelAnswer' in file ? [file.modelAnswer, file.explanation.english] : []),
          ...('script' in file ? file.script.map(({ text }) => text) : []),
        ]
        for (const text of hidden) expect(read).not.toContain(JSON.stringify(text).slice(1, -1))
        expect(read).not.toMatch(/"(answer|explanation|transcript|modelAnswer|script|speaker)"/)
      }
    })

    test('the example of Hören 4 keeps its answer, and a photo comes with its credit', async () => {
      expect(await service.getTask(await idOf('beispiel-hoeren-4'))).toMatchObject({ exampleAnswer: 'b', statements: { length: 6 } })
      expect((await service.getTask(await idOf('beispiel-sprechen-2')))?.photo).toEqual({
        alt: expect.stringContaining('Markt'),
        credit: {
          attribution: 'Vashabid',
          licenseName: 'CC0 1.0',
          licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
          sourceUrl: null,
        },
        url: expect.stringContaining('/api/media/file/exam-'),
      })
    })

    test('asked for on purpose, a task comes with everything', async () => {
      const hoeren = await service.getTaskWithAnswers(await idOf('beispiel-hoeren-4'))
      expect(hoeren).toMatchObject({
        answers: ['d', 'a', 'e'],
        exampleSpeaker: 'beispiel',
        explanations: [{ english: expect.any(String), german: expect.any(String) }, {}, {}],
        itemSpeakers: ['vater', 'lehrerin', 'schueler'],
        key: 'beispiel-hoeren-4',
        task: { part: 'hoeren-4' },
        title: 'Handys in der Schule',
        transcript: { place: 'Radio, Umfrage', speakers: { length: 4 }, turns: { length: 4 } },
      })
      expect(await service.getTaskWithAnswers(await idOf('beispiel-sprechen-1'))).toMatchObject({
        answers: [],
        script: [{ role: 'examiner', stage: '1A', text: expect.any(String) }, {}, {}, {}],
        transcript: null,
      })
      expect(await service.getTaskWithAnswers(await idOf('beispiel-schreiben'))).toMatchObject({
        explanation: { english: expect.any(String), german: expect.any(String) },
        modelAnswer: expect.stringContaining('Frau Lorenz'),
      })
    })

    test('a whole form comes with its tasks in exam order, without answers', async () => {
      const result = await service.getForm(1)
      if (result?.kind !== 'whole') throw new Error(`Form 1 is ${result?.kind}`)
      expect(result.form).toMatchObject({ number: 1, title: 'Probeprüfung 1' })
      expect(result.form.tasks.map(({ part }) => part)).toEqual(
        examPartKeys.flatMap((part) => Array.from({ length: examParts[part].tasksPerForm }, () => part)),
      )
      expect(JSON.stringify(result)).not.toMatch(/"(answer|explanation|transcript|script)"/)
      expect(await service.getForm(2)).toBeNull()
    })

    test('a form without all its parts is incomplete: its points would lead to no level', async () => {
      expect(await service.getForm(99)).toEqual({ kind: 'incomplete' })
    })

    test('a form is incomplete while one of its tasks is retired, unpublished or deleted', async () => {
      const update = (id: number, data: object) =>
        payload.update({ collection: 'exam-tasks', data, id, overrideAccess: true })
      const id = await idOf('form-1-hoeren-2-3')
      for (const [gone, back] of [
        [{ lifecycleStatus: 'archived' }, { lifecycleStatus: 'active' }],
        [{ _status: 'draft' }, { _status: 'published' }],
      ]) {
        await update(id, gone)
        expect(await service.getForm(1)).toEqual({ kind: 'incomplete' })
        await update(id, back)
        expect(await service.getForm(1)).toMatchObject({ kind: 'whole' })
      }
      await payload.delete({ collection: 'exam-tasks', id, overrideAccess: true })
      expect(await service.getForm(1)).toEqual({ kind: 'incomplete' })
    })

    test('an editor’s draft and a retired task are not given out', async () => {
      const id = await idOf('beispiel-schreiben')
      await payload.update({ collection: 'exam-tasks', data: { situation: 'Ein Entwurf' }, draft: true, id, overrideAccess: true })
      expect((await service.getTask(id))?.situation).toContain('Nähkurs')
      await payload.update({ collection: 'exam-tasks', data: { lifecycleStatus: 'archived' }, id, overrideAccess: true })
      expect(await service.getTask(id)).toBeNull()
      expect(await service.getTaskWithAnswers(id)).toBeNull()
    })
  })
})
