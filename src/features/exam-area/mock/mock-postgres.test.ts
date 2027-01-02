// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { readExamBundle } from '@/lib/exam-import/bundle'
import { loadExamBundle } from '@/lib/exam-import/load'
import { bundleCopy } from '@/lib/exam-import/test-support/bundle-copy'
import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { FakeProvider } from '@/lib/ai/fake/adapter'
import { examPartKeys, examParts } from '@/features/exam/parts'
import { sprechenCriteria } from '@/features/exam/scoring'
import { restApi } from '@/test/rest-api'
import type { MockService } from './service'
import type { MockView } from './types'

vi.hoisted(() => Object.assign(process.env, { API_RATE_LIMIT: '1000', SIGNUP_RATE_LIMIT: '1000' }))

const minutes = (count: number) => count * 60_000
const later = (from: Date, ms: number) => new Date(from.getTime() + ms)

/** Mock exams (#151) on a real Postgres: the server holds the clock of each section, and tells no answer before the end. */
describe.skipIf(!process.env.DATABASE_URL)('mock exams (real Postgres)', () => {
  let payload: Payload
  let close: () => Promise<void>
  let mockServiceFor: typeof import('./service').mockServiceFor
  let learners: { id: number }[]
  let media: string
  let bundle: ReturnType<typeof bundleCopy>
  let ids: Record<string, number>
  const mediaDirBefore = process.env.MEDIA_DIR
  let day = 0
  /** Each test on a day of its own, with a learner of its own. */
  const fresh = async (): Promise<{ learner: { id: number }; now: Date; service: MockService }> => {
    day += 1
    const learner = await restApi(payload).account(`mock-learner-${day}`, 'learner')
    learners.push(learner)
    return { learner, now: new Date(Date.UTC(2026, 5, day % 28, 8 + Math.floor(day / 28))), service: mockServiceFor({ features: [], id: learner.id }, { payload: async () => payload }) }
  }
  /** The right answers of form 1, by the number of the item. */
  let rightAnswers: string[]

  beforeAll(async () => {
    media = mkdtempSync(path.join(tmpdir(), 'vashabid-mock-'))
    process.env.MEDIA_DIR = media
    ;({ close, payload } = await realPayload('mock151'))
    learners = []
    bundle = bundleCopy()
    // A whole form with its recordings (the example's, by the same transcripts), and one without them.
    const whole = bundle.addWholeForm(1)
    // A third whole form, for the tests that change its tasks.
    const third = bundle.addWholeForm(3)
    bundle.change('audio/manifest.json', (manifest) => {
      for (const key of [...whole, ...third].filter((each) => each.includes('hoeren'))) manifest.tasks[key] = manifest.tasks[`beispiel-${key.split('-').slice(2, 4).join('-')}`]
    })
    // Audio belongs to its transcript: a changed one has none.
    bundle.addWholeForm(2)
    bundle.change('tasks/form-2-hoeren-1-1.json', (task) => {
      task.transcript.turns[0].text += ' Und noch etwas.'
    })
    await loadExamBundle(payload, readExamBundle(bundle.directory))
    const { docs } = await payload.find({ collection: 'exam-tasks', overrideAccess: true, pagination: false })
    ids = Object.fromEntries(docs.map(({ id, importKey }) => [importKey, id]))
    ;({ mockServiceFor } = await import('./service'))
    const keys = examPartKeys.filter((part) => /hoeren|lesen/.test(part)).flatMap((part) => Array.from({ length: examParts[part].tasksPerForm }, (_, index) => `form-1-${part}-${index + 1}`))
    rightAnswers = []
    for (const key of keys) {
      const { items } = await payload.findByID({ collection: 'exam-tasks', id: ids[key], overrideAccess: true })
      rightAnswers.push(...(items ?? []).map(({ answer }) => answer))
    }
  }, 240_000)
  afterAll(async () => {
    await close?.()
    bundle?.drop()
    if (mediaDirBefore === undefined) delete process.env.MEDIA_DIR
    else process.env.MEDIA_DIR = mediaDirBefore
    rmSync(media, { force: true, recursive: true })
  })

  const sectionOf = (view: MockView | null) => {
    if (view?.kind !== 'section') throw new Error(`no open section: ${JSON.stringify(view)?.slice(0, 200)}`)
    return view
  }

  test('offers a whole form with its recordings; one without audio or not whole is listed as unavailable', async () => {
    const { service } = await fresh()

    expect((await service.forms()).forms).toEqual([
      { done: 0, number: 1, status: 'available', title: 'Probeprüfung 1' },
      { done: 0, number: 2, status: 'no-audio', title: 'Probeprüfung 2' },
      { done: 0, number: 3, status: 'available', title: 'Probeprüfung 3' },
      { done: 0, number: 99, status: 'incomplete', title: 'Beispielprüfung (Auszug)' },
    ])
  })

  test('a mock begins with Hören: its items numbered from 1, the clock by the server, and nothing that tells an answer', async () => {
    const { now, service } = await fresh()
    const begun = await service.begin(1, now)
    expect(begun).toMatchObject({ kind: 'begun' })
    const view = sectionOf(await service.view(begun.kind === 'begun' ? begun.mock : 0, now))

    expect(view).toMatchObject({ form: { number: 1, title: 'Probeprüfung 1' }, msLeft: minutes(25), section: 'hoeren' })
    if (view.section !== 'hoeren') throw new Error('not Hören')
    expect(view.tasks.flatMap(({ items }) => items.map(({ number }) => number))).toEqual(Array.from({ length: 20 }, (_, index) => index + 1))
    expect(view.run).toHaveLength(14)
    expect(view.tasks.at(-1)).toMatchObject({ example: { statement: 'b' }, part: 'hoeren-4' })

    const json = JSON.stringify(view)
    for (const id of view.tasks.map((task) => task.id)) {
      const { items, title, transcript } = await payload.findByID({ collection: 'exam-tasks', id, overrideAccess: true })
      for (const { explanation } of items ?? []) expect(json).not.toContain(explanation.english.slice(0, 30))
      for (const { text } of transcript?.turns ?? []) expect(json).not.toContain(text.slice(0, 30))
      expect(json).not.toContain(title)
    }
    expect(json).not.toMatch(/"(answer|right|explanation|transcript|checked)"/)
  })

  const begin = async (service: MockService, now: Date, number = 1) => {
    const begun = await service.begin(number, now)
    if (begun.kind !== 'begun') throw new Error(`not begun: ${JSON.stringify(begun)}`)
    return begun.mock
  }
  const change = (answer: string, at: number) => ({ answer, at })

  test('one mock is open at a time: a second begin, also at the same moment, goes on with it', async () => {
    const { now, service } = await fresh()
    const [first, second] = await Promise.all([service.begin(1, now), service.begin(1, now)])
    const ids = [first, second].map((begun) => (begun.kind === 'unavailable' ? 0 : begun.mock))

    expect(ids[0]).toBe(ids[1])
    expect([first.kind, second.kind].toSorted()).toEqual(['begun', 'open'])
    expect(await service.begin(1, later(now, 1000))).toEqual({ kind: 'open', mock: ids[0] })
    expect((await service.forms(now)).open).toBe(ids[0])
    expect(await service.begin(2, now)).toEqual({ kind: 'open', mock: ids[0] })
  })

  test('answers are kept; of two windows the one given last stays, and an older one arriving late changes nothing', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    const at = now.getTime()

    expect(await service.save(mock, 'hoeren', { 1: change('b', at + 2), 2: change('c', at + 1) }, later(now, 10))).toMatchObject({ answers: { 1: 'b', 2: 'c' }, kind: 'open' })
    // The other window gave its answer to item 1 earlier, and it arrives now.
    expect(await service.save(mock, 'hoeren', { 1: change('a', at + 1) }, later(now, 20))).toMatchObject({ answers: { 1: 'b', 2: 'c' } })
    // Not an answer to any item of Hören: item 30 belongs to Lesen, and `d` is no option.
    expect(await service.save(mock, 'hoeren', { 3: change('d', at + 3), 30: change('a', at + 3) }, later(now, 30))).toMatchObject({ answers: { 1: 'b', 2: 'c' } })
    expect(sectionOf(await service.view(mock, later(now, 40)))).toMatchObject({ answers: { 1: 'b', 2: 'c' } })
  })

  test('a section closes when its time is up, also when the page is closed, and the next one began at that moment', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await service.save(mock, 'hoeren', { 1: change('a', now.getTime() + 1) }, now)

    // Nobody looked for ten minutes after the end of Hören.
    const back = later(now, minutes(35))
    const view = sectionOf(await service.view(mock, back))
    expect(view).toMatchObject({ msLeft: minutes(35), section: 'lesen' })
    if (view.section !== 'lesen') throw new Error('not Lesen')
    expect(view.tasks.flatMap(({ items }) => items.map(({ number }) => number))).toEqual(Array.from({ length: 25 }, (_, index) => index + 21))
    expect(view.answers).toEqual({ 1: 'a' })
  })

  test('an answer arriving after the deadline is not counted, and an answer just before it is', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    const deadline = now.getTime() + minutes(25)

    expect(await service.save(mock, 'hoeren', { 1: change('a', deadline - 100) }, new Date(deadline + 2000))).toMatchObject({ kind: 'open', msLeft: 0 })
    expect(await service.save(mock, 'hoeren', { 2: change('a', deadline + 5500) }, new Date(deadline + 5500))).toEqual({ kind: 'finished' })
    await service.endSection(mock, 'hoeren', { 3: change('a', deadline + 6000) }, new Date(deadline + 6000))
    const view = sectionOf(await service.view(mock, new Date(deadline + 7000)))
    expect(view).toMatchObject({ answers: { 1: 'a' }, section: 'lesen' })
    expect(view.msLeft).toBe(minutes(45) - 7000)
  })

  test('no going back: once Lesen is open, Hören takes nothing and can not be ended again', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await service.endSection(mock, 'hoeren', { 1: change('a', now.getTime() + 1) }, later(now, 1000))

    expect(sectionOf(await service.view(mock, later(now, 2000)))).toMatchObject({ msLeft: minutes(45) - 1000, section: 'lesen' })
    expect(await service.save(mock, 'hoeren', { 2: change('b', now.getTime() + 3000) }, later(now, 3000))).toEqual({ kind: 'finished' })
    await service.endSection(mock, 'hoeren', {}, later(now, 4000))
    expect(sectionOf(await service.view(mock, later(now, 5000)))).toMatchObject({ answers: { 1: 'a' }, section: 'lesen' })
    // Within Lesen an answer can be changed until it closes.
    await service.save(mock, 'lesen', { 21: change('a', now.getTime() + 6000) }, later(now, 6000))
    await service.save(mock, 'lesen', { 21: change('b', now.getTime() + 7000) }, later(now, 7000))
    expect(sectionOf(await service.view(mock, later(now, 8000)))).toMatchObject({ answers: { 1: 'a', 21: 'b' } })
  })

  test('nobody else reads, answers or ends a mock', async () => {
    const { now, service } = await fresh()
    const { service: other } = await fresh()
    const mock = await begin(service, now)

    expect(await other.view(mock, now)).toBeNull()
    expect(await other.save(mock, 'hoeren', { 1: change('a', now.getTime() + 1) }, now)).toEqual({ kind: 'gone' })
    await other.endSection(mock, 'hoeren', {}, now)
    expect(sectionOf(await service.view(mock, now))).toMatchObject({ answers: {}, section: 'hoeren' })
  })

  /** Answers the first `right` items right and the rest wrong, then ends every section. */
  /** A sheet of Sprechen's criteria that adds up to `total`. */
  const sheetOf = (total: number) => {
    let left = total
    return Object.fromEntries(Object.entries(sprechenCriteria).map(([criterion, max]) => {
      const points = Math.min(max, left)
      left -= points
      return [criterion, points]
    }))
  }
  /** Schreiben with a letter long enough to be read: without AI it waits for the points a person gives it. */
  async function writeLetter(service: MockService, mock: number, at: Date) {
    const view = sectionOf(await service.view(mock, at))
    if (view.section !== 'schreiben') throw new Error('not Schreiben')
    await service.chooseLetter(mock, view.tasks[0].id, at)
    const chosen = sectionOf(await service.view(mock, at))
    if (chosen.section !== 'schreiben' || !chosen.letter) throw new Error('no letter')
    const text = 'Sehr geehrte Frau Lorenz, ich kann nächste Woche leider nicht kommen, weil ich arbeiten muss. Ich fehle nur einmal. Was kann ich zu Hause üben? Welches Material brauche ich? Mit freundlichen Grüßen'
    const letter = { plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text }
    expect(await service.saveLetter(mock, { base: chosen.letter.revision, id: chosen.letter.id, letter, revision: 'w-1' }, at)).toEqual({ kind: 'saved' })
  }

  async function takeWritten(service: MockService, mock: number, now: Date, right: number, { letter = false } = {}) {
    const answers = (from: number, to: number) =>
      Object.fromEntries(rightAnswers.slice(from - 1, to).map((answer, offset) => {
        const number = from + offset
        const wrong = answer === 'richtig' ? 'falsch' : answer === 'falsch' ? 'richtig' : answer === 'a' ? 'b' : 'a'
        return [number, change(number <= right ? answer : wrong, now.getTime() + number)]
      }))
    await service.endSection(mock, 'hoeren', answers(1, 20), later(now, 1000))
    await service.endSection(mock, 'lesen', answers(21, 45), later(now, 2000))
    if (letter) await writeLetter(service, mock, later(now, 2500))
    await service.endSection(mock, 'schreiben', {}, later(now, 3000))
  }
  const resultOf = (view: MockView | null) => {
    if (view?.kind !== 'result') throw new Error(`no result: ${JSON.stringify(view)?.slice(0, 200)}`)
    return view.result
  }

  test('Hören and Lesen are scored when the written exam closes; only then come the right answers, why, and the proof', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await service.endSection(mock, 'hoeren', { 1: change(rightAnswers[0], now.getTime() + 1) }, later(now, 1000))
    const lesen = JSON.stringify(await service.view(mock, later(now, 1500)))
    expect(lesen).not.toMatch(/"(right|isRight|explanation|proof)"/)

    await service.endSection(mock, 'lesen', { 21: change(rightAnswers[20], now.getTime() + 2) }, later(now, 2000))
    expect(JSON.stringify(await service.view(mock, later(now, 2500)))).not.toMatch(/"(right|isRight|explanation|proof)"/)
    await service.endSection(mock, 'schreiben', {}, later(now, 3000))
    const result = resultOf(await service.view(mock, later(now, 4000)))

    expect(result.points).toMatchObject({ 'hoeren-lesen': 2, hoerenLesenMax: 45 })
    expect(result.items).toHaveLength(45)
    expect(result.items[0]).toMatchObject({ given: rightAnswers[0], isRight: true, number: 1, part: 'hoeren-1', right: rightAnswers[0] })
    expect(result.items[0].explanation.german).toBeTruthy()
    expect(result.items[1]).toMatchObject({ given: null, isRight: false, number: 2 })
    // Lesen 5, the first gap: the sentence around it, with the right answer.
    expect(result.items[39]).toMatchObject({ number: 40, part: 'lesen-5', proof: 'Sehr geehrte Damen und Herren,' })
    expect(result.attemptNumber).toBe(1)
  })

  test('each recording plays once, and none outside Hören', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    const view = sectionOf(await service.view(mock, now))
    if (view.section !== 'hoeren') throw new Error('not Hören')
    const [first, second] = view.run.map(({ task }) => task)

    expect((await service.recording(mock, first, now))?.length).toBeGreaterThan(10_000)
    await service.played(mock, first, later(now, 20_000))
    expect(await service.recording(mock, first, later(now, 21_000))).toBeNull()
    expect(sectionOf(await service.view(mock, later(now, 22_000)))).toMatchObject({ played: [first] })
    // A task that is not in this mock has nothing to play.
    expect(await service.recording(mock, ids['beispiel-hoeren-1'], now)).toBeNull()

    await service.endSection(mock, 'hoeren', {}, later(now, 30_000))
    expect(await service.recording(mock, second, later(now, 31_000))).toBeNull()
  })

  test('Schreiben: task A or B; the letter is kept until the time is up, then handed in as it was saved; without AI it waits for points typed in', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await service.endSection(mock, 'hoeren', {}, later(now, 1000))
    await service.endSection(mock, 'lesen', {}, later(now, 2000))
    const view = sectionOf(await service.view(mock, later(now, 3000)))
    if (view.section !== 'schreiben') throw new Error('not Schreiben')
    expect(view).toMatchObject({ letter: null, msLeft: minutes(30) - 1000 })
    expect(view.tasks).toHaveLength(2)
    expect(JSON.stringify(view)).not.toContain('Mit freundlichen Grüßen\nDaniela')

    // A mock never shows where the idea for a topic came from (#282): the tasks have a credit, no page is given it.
    for (const { id } of view.tasks) expect((await payload.findByID({ collection: 'exam-tasks', id, overrideAccess: true })).topicIdea).toBe('Beispiel-Verlag')
    expect(JSON.stringify(view)).not.toContain('Beispiel-Verlag')
    await service.chooseLetter(mock, view.tasks[1].id, later(now, 4000))
    await service.chooseLetter(mock, view.tasks[0].id, later(now, 4500))
    const chosen = sectionOf(await service.view(mock, later(now, 5000)))
    if (chosen.section !== 'schreiben' || !chosen.letter) throw new Error('no letter')
    expect(JSON.stringify(chosen)).not.toContain('Beispiel-Verlag')
    const { id, revision } = chosen.letter
    const letter = (text: string) => ({ plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text })
    const written = 'Sehr geehrte Frau Lorenz, ich kann nächste Woche leider nicht kommen, weil ich arbeiten muss. Ich fehle nur einmal. Was kann ich zu Hause üben? Welches Material brauche ich? Mit freundlichen Grüßen'
    expect(await service.saveLetter(mock, { base: revision, id, letter: letter(written), revision: 'w-1' }, later(now, 6000))).toEqual({ kind: 'saved' })
    // After the deadline nothing more is taken.
    const end = now.getTime() + 2000 + minutes(30)
    expect(await service.saveLetter(mock, { base: 'w-1', id, letter: letter(`${written} Noch mehr.`), revision: 'w-2' }, new Date(end + 6000))).toEqual({ kind: 'closed' })

    const result = resultOf(await service.view(mock, new Date(end + 7000)))
    expect(result.letter).toMatchObject({ task: { id: view.tasks[1].id }, text: written })
    expect(result.letter?.model?.text).toBeTruthy()
    expect(JSON.stringify(result)).not.toContain('Beispiel-Verlag')
    expect(result.schreiben).toEqual({ kind: 'open', why: 'no-ai' })
    expect(result.points.schreiben).toBeNull()

    expect(await service.typePoints(mock, 'schreiben', 21)).toBe(false)
    expect(await service.typePoints(mock, 'schreiben', 12)).toBe(true)
    expect(resultOf(await service.view(mock, new Date(end + 8000)))).toMatchObject({ points: { schreiben: 12 }, schreiben: { kind: 'typed', points: 12 } })
  })

  test('with AI and consent the letter is graded, and its grade gives Schreiben its points', async () => {
    const { learner, now } = await fresh()
    const provider = new FakeProvider()
    const { AiService } = await import('@/lib/ai/service')
    const ai = new AiService({ getPayload: async () => payload, limits: { dailyRequests: 20, dailyUsd: 2, monthlyUsd: 100 }, provider })
    await payload.update({ collection: 'users', data: { exams: ['dtz-b1', 'lid'], features: ['ai'] }, id: learner.id, overrideAccess: true })
    await ai.giveConsent({ exams: ['dtz-b1', 'lid'], features: ['ai'], id: learner.id } as never, 'fake')
    const gradeSoon = vi.fn()
    const service = mockServiceFor({ features: ['ai'], id: learner.id }, { ai, gradeSoon, payload: async () => payload })
    const mock = await begin(service, now)
    await service.endSection(mock, 'hoeren', {}, later(now, 1000))
    await service.endSection(mock, 'lesen', {}, later(now, 2000))
    const view = sectionOf(await service.view(mock, later(now, 3000)))
    if (view.section !== 'schreiben') throw new Error('not Schreiben')
    await service.chooseLetter(mock, view.tasks[0].id, later(now, 4000))
    const { letter } = sectionOf(await service.view(mock, later(now, 5000))) as Extract<MockView, { section: 'schreiben' }>
    const text = 'Sehr geehrte Frau Lorenz, leider kann ich nächste Woche nicht kommen, weil ich arbeiten muss. Ich fehle nur einmal. Was kann ich zu Hause üben? Welches Material brauche ich? Mit freundlichen Grüßen'
    await service.saveLetter(mock, { base: letter!.revision, id: letter!.id, letter: { plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text }, revision: 'w-1' }, later(now, 6000))
    await service.endSection(mock, 'schreiben', {}, later(now, 7000))

    expect(resultOf(await service.view(mock, later(now, 8000))).schreiben).toEqual({ kind: 'grading' })
    expect(gradeSoon).toHaveBeenCalled()
    const judged = { level: 'A2', quotes: ['weil ich arbeiten muss'], reason: { english: 'Why.', german: 'Warum.' } }
    provider.next = { outcome: 'answered', text: JSON.stringify({ aboutTask: true, communication: judged, correctness: judged, corrections: [], task: judged, vocabulary: judged }) }
    const { GradingRunner } = await import('../writing/runner')
    await new GradingRunner({ ai, payload: async () => payload }).work()

    const graded = resultOf(await service.view(mock, later(now, 9000)))
    expect({ points: graded.points, schreiben: graded.schreiben }).toMatchObject({ points: { schreiben: 8 }, schreiben: { byAi: true, kind: 'graded', points: 8 } })
    expect(await service.typePoints(mock, 'schreiben', 12)).toBe(false)
  })

  test.each([
    { hoerenLesen: 33, overall: 'B1', schreiben: 7, sprechen: 75 },
    { hoerenLesen: 32, overall: 'A2', schreiben: 14, sprechen: 75 },
    { hoerenLesen: 45, overall: 'A2', schreiben: 20, sprechen: 74.5 },
    { hoerenLesen: 20, overall: 'A2', schreiben: 0, sprechen: 35 },
    { hoerenLesen: 19, overall: 'below-A2', schreiben: 6, sprechen: 100 },
    { hoerenLesen: 45, overall: 'below-A2', schreiben: 20, sprechen: 34.5 },
  ])('the overall result by the rule of November 2026: $hoerenLesen, $schreiben, $sprechen is $overall', async ({ hoerenLesen, overall, schreiben, sprechen }) => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await takeWritten(service, mock, now, hoerenLesen, { letter: true })
    const before = resultOf(await service.view(mock, later(now, 4000)))
    expect(before.points['hoeren-lesen']).toBe(hoerenLesen)
    // Without Sprechen, there is no overall result.
    expect(before.result?.overall).toBeNull()

    expect(await service.typePoints(mock, 'schreiben', schreiben)).toBe(true)
    expect(await service.rateSprechen(mock, sheetOf(sprechen))).toBe(true)
    expect(resultOf(await service.view(mock, later(now, 5000))).result?.overall).toBe(overall)
  })

  test('a second mock of the same form is marked as a repeat', async () => {
    const { now, service } = await fresh()
    await takeWritten(service, await begin(service, now), now, 0)
    const again = await begin(service, later(now, minutes(200)))

    expect((await service.forms(later(now, minutes(201)))).forms[0]).toMatchObject({ done: 1, number: 1 })
    await takeWritten(service, again, later(now, minutes(200)), 0)
    expect(resultOf(await service.view(again, later(now, minutes(210))))).toMatchObject({ attemptNumber: 2 })
  })

  test('the results list closed mocks, the newest first, with their points; an open one is not listed', async () => {
    const { now, service } = await fresh()
    const first = await begin(service, now)
    await takeWritten(service, first, now, 0)
    expect(await service.rateSprechen(first, sheetOf(80))).toBe(true)
    const second = await begin(service, later(now, minutes(200)))

    expect(await service.results(later(now, minutes(201)))).toEqual([
      expect.objectContaining({ attemptNumber: 1, form: { number: 1, title: expect.any(String) }, id: first, isWhole: true, points: expect.objectContaining({ sprechen: 80 }) }),
    ])
    await takeWritten(service, second, later(now, minutes(200)), 0)
    const listed = await service.results(later(now, minutes(400)))
    expect(listed.map(({ attemptNumber, id }) => [id, attemptNumber])).toEqual([[second, 2], [first, 1]])
    expect(listed[1].result?.areas.sprechen).toMatchObject({ level: 'B1', points: 80 })
  })

  test('the marks of the printed answer sheet, typed in afterwards, are scored the same; Schreiben then waits for its points', async () => {
    const { now, service } = await fresh()
    const sheet = await service.sheet(1)
    if (!sheet) throw new Error('no sheet')
    expect(sheet.items.map(({ number }) => number)).toEqual(Array.from({ length: 45 }, (_, index) => index + 1))
    expect(sheet.items[0].choices).toContain(rightAnswers[0])
    // The sheet itself tells no answer.
    expect(JSON.stringify(sheet)).not.toMatch(/"(right|answer|explanation)"/)

    const marks = { 1: rightAnswers[0], 2: rightAnswers[1], 21: rightAnswers[20], 22: 'not an answer' }
    const typed = await service.typeSheet(1, marks, now)
    if (typed.kind !== 'typed') throw new Error(JSON.stringify(typed))
    const result = resultOf(await service.view(typed.mock, later(now, 1000)))
    expect(result.points).toMatchObject({ 'hoeren-lesen': 3 })
    expect(result.items[21]).toMatchObject({ given: null, number: 22 })
    expect(result.schreiben).toEqual({ kind: 'open', why: 'paper' })
    expect(result.points.schreiben).toBeNull()
    // Typed marks open no mock: the next one begins.
    expect((await service.begin(1, later(now, 2000))).kind).toBe('begun')
    expect(await service.typeSheet(99, marks, now)).toEqual({ kind: 'unavailable' })
  })

  test('the files of a form: the answer key is kept back while a mock is open', async () => {
    const { now, service } = await fresh()
    const before = await service.printable(1, now)
    expect(before?.key).toHaveLength(45)
    expect(before?.key?.[0]).toMatchObject({ number: 1, right: rightAnswers[0] })
    expect(before?.tasks.filter(({ part }) => part === 'schreiben').map(({ letter }) => letter)).toEqual(['A', 'B'])

    const mock = await begin(service, now)
    const during = await service.printable(1, later(now, 1000))
    expect(during?.key).toBeNull()
    expect(JSON.stringify(during)).not.toMatch(/"(right|explanation)"/)
    await takeWritten(service, mock, now, 0)
    expect((await service.printable(1, later(now, minutes(200))))?.key).toHaveLength(45)
  })

  test('Sprechen with a partner: the parts of the form in order once the written exam is closed, then points per criterion', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    expect(await service.speaking(mock, now)).toBeNull()
    await takeWritten(service, mock, now, 33)

    const parts = await service.speaking(mock, later(now, minutes(10)))
    // Part 2 has a task for A and one for B, each with its own photo.
    expect(parts?.map(({ part }) => part)).toEqual(['sprechen-1', 'sprechen-2', 'sprechen-2', 'sprechen-3'])
    expect(Object.keys(parts?.[0].examiner ?? {}).length).toBeGreaterThan(0)
    // What a partner could say stays out of the exam.
    expect(JSON.stringify(parts)).not.toMatch(/"partner"/)

    const sheet = { '1A': 4, '1B': 4, '2A': 8, '2B': 7.5, '3': 15, correctness: 11, fluency: 8, pronunciation: 8, vocabulary: 10 }
    expect(await service.rateSprechen(mock, { ...sheet, '1A': 6 })).toBe(false)
    expect(await service.rateSprechen(mock, { ...sheet, '1A': undefined })).toBe(false)
    expect(await service.rateSprechen(mock, sheet)).toBe(true)
    const result = resultOf(await service.view(mock, later(now, minutes(20))))
    expect(result.sprechen).toBe(75.5)
    expect(result.result?.areas.sprechen).toMatchObject({ level: 'B1', points: 75.5 })
  })

  test('a letter too short to be read gets 0 points by the rules, and no grade by AI is offered for it', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await service.endSection(mock, 'hoeren', {}, later(now, 1000))
    await service.endSection(mock, 'lesen', {}, later(now, 2000))
    const view = sectionOf(await service.view(mock, later(now, 3000)))
    if (view.section !== 'schreiben') throw new Error('not Schreiben')
    await service.chooseLetter(mock, view.tasks[0].id, later(now, 4000))
    const chosen = sectionOf(await service.view(mock, later(now, 5000)))
    if (chosen.section !== 'schreiben' || !chosen.letter) throw new Error('no letter')
    const sent = { base: chosen.letter.revision, id: chosen.letter.id, letter: { plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text: 'Ich bin krank.' }, revision: 's-1' }
    expect(await service.handInLetter(mock, sent, later(now, 6000))).toMatchObject({ kind: 'handed-in' })

    const result = resultOf(await service.view(mock, later(now, 7000)))
    expect(result.schreiben).toEqual({ byAi: false, kind: 'graded', points: 0 })
    expect((await service.letterToRate(mock, true))?.aiGrade).toBeNull()
    expect((await service.letterToRate(mock, false))?.text).toBe('Ich bin krank.')
  })

  test('Sprechen alone: parts 1 and 2 recorded once each under the mock, not as practice; the result says what is missing', async () => {
    const { learner, now, service } = await fresh()
    const [{ speakingPracticeFor }, { TranscriptionRunner }, { FakeSpeechToText }, { tone }] = await Promise.all([
      import('../speaking/practice/service'),
      import('../speaking/practice/transcriber'),
      import('@/lib/speech/fake'),
      import('@/features/voice-samples/test-support/tones'),
    ])
    // The transcriber takes only recordings of accounts that may use the exam area.
    await payload.update({ collection: 'users', data: { exams: ['dtz-b1', 'lid'], features: [] }, id: learner.id, overrideAccess: true })
    const speech = new FakeSpeechToText()
    const practice = speakingPracticeFor(
      { accountStatus: 'active', features: [], id: learner.id },
      { payload: async () => payload, speech: () => speech, transcribeSoon: () => {} },
    )
    const transcribe = () => new TranscriptionRunner({ payload: async () => payload, speech: () => speech }).work()
    const mock = await begin(service, now)
    const partOne = ids['form-1-sprechen-1-1']
    // Not before the written exam is closed, and never as practice.
    expect(await practice.open(partOne, { mock })).toBeNull()
    await takeWritten(service, mock, now, 33)
    expect(await practice.open(partOne)).toBeNull()

    const before = resultOf(await service.view(mock, later(now, minutes(10))))
    const [, partTwo] = (await service.speaking(mock, later(now, minutes(10))))!
    expect(before.alone).toEqual({
      parts: [
        { part: 'sprechen-1', points: null, state: 'not-begun', task: partOne },
        { part: 'sprechen-2', points: null, state: 'not-begun', task: partTwo.id },
      ],
      points: null,
    })
    // B's task of part 2 is not the learner's.
    const [, , taskOfB] = (await service.speaking(mock, later(now, minutes(10))))!
    expect(await practice.open(taskOfB.id, { mock })).toBeNull()

    for (const { task } of before.alone!.parts) {
      await practice.begin(task, { mock })
      await practice.begin(task, { mock })
      const answer = (await practice.open(task, { mock }))!.answer!
      expect(answer.state).toBe('draft')
      for (let index = 0; index < answer.stepCount; index += 1) {
        const { id } = (await practice.record({ answer: answer.id, bytes: tone('webm'), index, kind: 'step', seconds: 3, take: `t-${index}` })) as { id: number }
        // As in the exam: said once.
        expect(await practice.record({ answer: answer.id, bytes: tone('webm'), index, kind: 'step', seconds: 3, take: `again-${index}` })).toEqual({ kind: 'refused', reason: 'once' })
        await transcribe()
        const { revision } = (await practice.open(task, { mock }))!.answer!.steps[index].recording!
        expect(await practice.correct({ base: revision, recording: id, revision: `r-${index}`, text: 'Ich heiße Ada und wohne in Kassel.' })).toEqual({ kind: 'saved' })
      }
      expect(await practice.handIn(answer.id)).toEqual({ kind: 'handed-in' })
    }
    // The practice of the same tasks knows nothing of it.
    expect(await practice.progress()).toMatchObject({ 'sprechen-1': { answers: 0 }, 'sprechen-2': { answers: 0 } })

    const after = resultOf(await service.view(mock, later(now, minutes(20))))
    // Without AI no points: they wait for the partner's sheet.
    expect(after.alone?.parts.map(({ state }) => state)).toEqual(['failed', 'failed'])
    expect(after.alone?.points).toBeNull()
    expect(after.sprechen).toBeNull()
    expect(after.result).toMatchObject({ areas: { sprechen: null }, overall: null })
  })

  /** A mock of form 1 at Schreiben, with the two letter tasks. */
  async function atSchreiben(service: MockService, now: Date, number = 1) {
    const mock = await begin(service, now, number)
    await service.endSection(mock, 'hoeren', {}, later(now, 1000))
    await service.endSection(mock, 'lesen', {}, later(now, 2000))
    const view = sectionOf(await service.view(mock, later(now, 3000)))
    if (view.section !== 'schreiben') throw new Error('not Schreiben')
    return { mock, tasks: view.tasks.map(({ id }) => id) }
  }
  const letterOf = (text: string) => ({ plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text })
  const lettersOfMock = async (mock: number) =>
    (await payload.find({ collection: 'exam-submissions', overrideAccess: true, pagination: false, where: { mock: { equals: mock } } })).docs

  test('fix 1: no marks are typed in while a mock is open, so no key comes out of them', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    expect(await service.typeSheet(1, { 1: rightAnswers[0] }, later(now, 1000))).toEqual({ kind: 'open', mock })
    expect(await service.typeSheet(3, {}, later(now, 1000))).toEqual({ kind: 'open', mock })
    expect(await service.results(later(now, 1000))).toEqual([])
    expect((await service.forms(later(now, 1000))).forms.find(({ number }) => number === 1)?.done).toBe(0)
    await takeWritten(service, mock, now, 0)
    expect(await service.typeSheet(1, {}, later(now, minutes(200)))).toMatchObject({ kind: 'typed' })
  })

  test('fix 2: the practice route of letters never writes the letter of a mock, in time or after it', async () => {
    const { learner, now, service } = await fresh()
    const { mock, tasks } = await atSchreiben(service, now)
    await service.chooseLetter(mock, tasks[0], later(now, 4000))
    const [stored] = await lettersOfMock(mock)
    const { writingServiceFor } = await import('../writing/service')
    const practice = writingServiceFor({ accountStatus: 'active', features: [], id: learner.id }, { gradeSoon: () => {}, payload: async () => payload })
    const sent = { base: stored.revision, id: stored.id, letter: letterOf('Später geschrieben.'), revision: 'p-1' }

    expect(await practice.save(sent)).toEqual({ kind: 'closed' })
    expect(await practice.handIn(sent)).toEqual({ kind: 'closed' })
    // The mock's own way still takes it.
    expect(await service.saveLetter(mock, { ...sent, letter: letterOf('In der Zeit.'), revision: 'm-1' }, later(now, 5000))).toEqual({ kind: 'saved' })
    // After the deadline, with nobody looking, neither takes it.
    const after = later(now, 2000 + minutes(31))
    expect(await practice.save({ ...sent, base: 'm-1', revision: 'p-2' })).toEqual({ kind: 'closed' })

    const result = resultOf(await service.view(mock, after))
    expect(result.letter?.text).toBe('In der Zeit.')
    // Handed in, it is no first version for practice to build a second on.
    await practice.beginSecond(tasks[0])
    const all = (await payload.find({ collection: 'exam-submissions', overrideAccess: true, pagination: false, where: { learner: { equals: learner.id } } })).docs
    expect(all).toHaveLength(1)
  })

  test('fix 2b: a letter is kept with the mock locked and in time, so Schreiben can not end in between', async () => {
    const { learner, now, service } = await fresh()
    const { mock } = await atSchreiben(service, now)
    const { PayloadMocks } = await import('./repository')
    const mocks = new PayloadMocks({ id: learner.id } as never, async () => payload)
    // After the deadline, even before anybody has closed the section, nothing is kept.
    expect(await mocks.whileSchreibenOpen(mock, later(now, 2000 + minutes(31)), async () => 'kept')).toBeNull()

    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const order: string[] = []
    const saving = mocks.whileSchreibenOpen(mock, later(now, 4000), async () => {
      await held
      order.push('saved')
      return 'kept'
    })
    await new Promise((resolve) => setTimeout(resolve, 200))
    const ending = service.endSection(mock, 'schreiben', {}, later(now, 5000)).then(() => order.push('ended'))
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(order).toEqual([])
    release()
    expect(await saving).toBe('kept')
    await ending
    expect(order).toEqual(['saved', 'ended'])
  })

  test('fix 3: two windows choosing A and B at the same moment give the mock one letter', async () => {
    const { now, service } = await fresh()
    const { mock, tasks } = await atSchreiben(service, now)
    const chosen = await Promise.all([service.chooseLetter(mock, tasks[0], later(now, 4000)), service.chooseLetter(mock, tasks[1], later(now, 4000))])
    expect([...chosen].sort()).toEqual(['chosen', 'chosen'])
    expect(await lettersOfMock(mock)).toHaveLength(1)
  })

  test('fix 4: a letter of an earlier mock still being graded does not keep a repeat from writing the same task', async () => {
    const { now, service } = await fresh()
    const first = await atSchreiben(service, now)
    expect(await service.chooseLetter(first.mock, first.tasks[0], later(now, 4000))).toBe('chosen')
    await service.endSection(first.mock, 'schreiben', {}, later(now, 5000))
    const [letter] = await lettersOfMock(first.mock)
    await payload.update({ collection: 'exam-submissions', data: { state: 'waiting' }, id: letter.id, overrideAccess: true })

    const start = later(now, minutes(200))
    const second = await atSchreiben(service, start)
    expect(await service.chooseLetter(second.mock, second.tasks[0], later(start, 4000))).toBe('chosen')
    expect(sectionOf(await service.view(second.mock, later(start, 5000)))).toMatchObject({ letterTask: second.tasks[0] })
    // Too late, or not a task of the form: the page is told.
    expect(await service.chooseLetter(second.mock, ids['beispiel-schreiben'], later(start, 6000))).toBe('failed')
  })

  test('fix 5 and 6: while a mock of a form is open, neither its questions nor the key, review or letter task of its earlier mocks are shown', async () => {
    const { now, service } = await fresh()
    const first = await begin(service, now)
    await takeWritten(service, first, now, 10, { letter: true })
    const start = later(now, minutes(200))
    expect(resultOf(await service.view(first, start))).toMatchObject({ letter: { text: expect.stringContaining('Sehr geehrte') }, withheld: false })
    expect(await service.letterToRate(first, false, start)).not.toBeNull()
    expect(await service.printable(1, start)).toMatchObject({ questions: true })

    const second = await begin(service, start)
    const during = await service.printable(1, later(start, 1000))
    expect(during).toMatchObject({ key: null, questions: false, tasks: [] })
    const old = resultOf(await service.view(first, later(start, 1000)))
    // Nor the task of Schreiben written then: it is one of the open form's.
    expect(old).toMatchObject({ items: [], letter: null, withheld: true })
    expect(JSON.stringify(old)).not.toMatch(/"(right|explanation|proof|situation)"/)
    expect(await service.letterToRate(first, false, later(start, 1000))).toBeNull()
    // Another form's earlier results are not withheld.
    expect((await service.printable(3, later(start, 1000)))?.questions).toBe(true)

    await takeWritten(service, second, start, 0)
    expect(resultOf(await service.view(first, later(start, minutes(200))))).toMatchObject({ letter: { text: expect.stringContaining('Sehr geehrte') }, withheld: false })
    expect(await service.letterToRate(first, false, later(start, minutes(200)))).not.toBeNull()
  })

  test('fix 7 and 8: a mock keeps its numbering, its form and its title when a task of the form is taken back or retired', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now, 3)
    const hoeren = sectionOf(await service.view(mock, now))
    if (hoeren.section !== 'hoeren') throw new Error('not Hören')
    const [gone] = hoeren.tasks
    const goneNumbers = gone.items.map(({ number }) => number)
    await service.endSection(mock, 'hoeren', { 20: change('a', now.getTime() + 1) }, later(now, 1000))
    // An editor takes a task of Hören back and archives one of Lesen while the mock is open.
    await payload.update({ collection: 'exam-tasks', data: { _status: 'draft' }, id: gone.id, overrideAccess: true })
    await payload.update({ collection: 'exam-tasks', data: { lifecycleStatus: 'archived' }, id: ids['form-3-lesen-1-1'], overrideAccess: true })
    try {
      const lesen = sectionOf(await service.view(mock, later(now, 1500)))
      if (lesen.section !== 'lesen') throw new Error('not Lesen')
      expect(lesen.form).toEqual({ number: 3, title: 'Probeprüfung 3' })
      expect(lesen.tasks[0].items[0].number).toBe(21)
      expect(await service.save(mock, 'lesen', { 21: change('a', now.getTime() + 2) }, later(now, 1600))).toMatchObject({ answers: { 20: 'a', 21: 'a' } })
      await service.endSection(mock, 'lesen', {}, later(now, 2000))
      await service.endSection(mock, 'schreiben', {}, later(now, 3000))

      const result = resultOf(await service.view(mock, later(now, 4000)))
      expect(result.form).toEqual({ number: 3, title: 'Probeprüfung 3' })
      expect(result.points.hoerenLesenMax).toBe(45)
      expect(result.items.map(({ number }) => number)).toEqual(Array.from({ length: 45 }, (_, index) => index + 1).filter((number) => !goneNumbers.includes(number)))
      expect(result.items.find(({ number }) => number === 21)).toMatchObject({ given: 'a' })
      const listed = await service.results(later(now, 4000))
      expect(listed[0].form).toEqual({ number: 3, title: 'Probeprüfung 3' })
      expect((await service.forms(later(now, 4000))).forms.find(({ number }) => number === 3)).toMatchObject({ done: 1, status: 'incomplete' })
    } finally {
      await payload.update({ collection: 'exam-tasks', data: { _status: 'published' }, id: gone.id, overrideAccess: true })
      await payload.update({ collection: 'exam-tasks', data: { lifecycleStatus: 'active' }, id: ids['form-3-lesen-1-1'], overrideAccess: true })
    }
  })

  test('fix 9: Sprechen only by the sheet of a form that has it; no points over a letter never written', async () => {
    const { now, service } = await fresh()
    const mock = await begin(service, now)
    await takeWritten(service, mock, now, 0)
    const result = resultOf(await service.view(mock, later(now, 5000)))
    expect(result.schreiben).toEqual({ kind: 'not-written' })
    expect(await service.typePoints(mock, 'schreiben', 12)).toBe(false)
    // No single total for Sprechen: only the sheet of its criteria.
    expect(await service.typePoints(mock, 'sprechen', 60)).toBe(false)
    expect(resultOf(await service.view(mock, later(now, 6000)))).toMatchObject({ points: { schreiben: 0 }, sprechen: null })
  })

  test('fix 10: a letter whose grading failed for a passing reason can be sent to be graded again from the mock', async () => {
    const { learner, now } = await fresh()
    const provider = new FakeProvider()
    const { AiService } = await import('@/lib/ai/service')
    const ai = new AiService({ getPayload: async () => payload, limits: { dailyRequests: 20, dailyUsd: 2, monthlyUsd: 100 }, provider })
    await payload.update({ collection: 'users', data: { exams: ['dtz-b1', 'lid'], features: ['ai'] }, id: learner.id, overrideAccess: true })
    await ai.giveConsent({ exams: ['dtz-b1', 'lid'], features: ['ai'], id: learner.id } as never, 'fake')
    const gradeSoon = vi.fn()
    const service = mockServiceFor({ features: ['ai'], id: learner.id }, { ai, gradeSoon, payload: async () => payload })
    const { mock, tasks } = await atSchreiben(service, now)
    await service.chooseLetter(mock, tasks[0], later(now, 4000))
    await service.endSection(mock, 'schreiben', {}, later(now, 5000))
    const [letter] = await lettersOfMock(mock)
    // The provider was out when it was its turn.
    await payload.update({ collection: 'exam-submissions', data: { failure: 'timeout', state: 'failed' }, id: letter.id, overrideAccess: true })
    expect(resultOf(await service.view(mock, later(now, 6000))).schreiben).toEqual({ kind: 'open', why: 'failed' })

    gradeSoon.mockClear()
    expect(await service.gradeLetterAgain(mock)).toBe(true)
    expect(gradeSoon).toHaveBeenCalled()
    // Asked again from another tab: it is on its way already, which is what that tab is told.
    expect(await service.gradeLetterAgain(mock)).toBe(true)
    expect(resultOf(await service.view(mock, later(now, 7000))).schreiben).toEqual({ kind: 'grading' })
    // Without AI there is nothing to send again.
    const { now: then, service: plain } = await fresh()
    const other = await atSchreiben(plain, then)
    await plain.chooseLetter(other.mock, other.tasks[0], later(then, 4000))
    await plain.endSection(other.mock, 'schreiben', {}, later(then, 5000))
    expect(await plain.gradeLetterAgain(other.mock)).toBe(false)
  })
})
