// @vitest-environment node
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest'

import { register } from '../../../instrumentation'

const { keepGrading } = vi.hoisted(() => ({ keepGrading: vi.fn() }))
vi.mock('@/features/exam-area/writing/keep-grading', () => ({ keepGrading }))
// Both load Payload, which these tests have no settings for.
vi.mock('@/features/exam-area/writing/runner', () => ({ gradingRunner: vi.fn() }))
const { cleanUpEveryHour } = vi.hoisted(() => ({ cleanUpEveryHour: vi.fn() }))
vi.mock('@/features/voice-samples/clean-up', () => ({ cleanUpEveryHour }))
vi.mock('@/features/exam-area/speaking/practice/clean-up', () => ({ cleanUpSpeaking: vi.fn() }))
vi.mock('@/features/exam-area/writing/handwriting/clean-up', () => ({ cleanUpLetterPhotos: vi.fn() }))
// Speaking's grading desk and transcriber load Payload too: slow to load cold, while many tests run at once.
vi.mock('@/features/exam-area/speaking/practice/grader', () => ({ speakingDesk: {} }))
vi.mock('@/features/exam-area/writing/handwriting/reader', () => ({ readingDesk: {} }))
vi.mock('@/features/exam-area/study/check/desk', () => ({ studyDesk: {} }))
vi.mock('@/features/exam-area/speaking/practice/transcriber', () => ({ transcriptionRunner: vi.fn() }))
vi.mock('@/features/voice-samples/create-service', () => ({ voiceSampleService: vi.fn() }))
// The AI partner's turns (#155) load Payload too.
vi.mock('@/features/exam-area/speaking/conversation/partner', () => ({ partnerRunner: vi.fn() }))

const key = 'sk-ant-test-4711'

describe('the AI settings at start', () => {
  let exit: ReturnType<typeof vi.spyOn>
  const said: unknown[][] = []

  beforeEach(() => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    said.length = 0
    for (const method of ['error', 'warn'] as const) vi.spyOn(console, method).mockImplementation((...line) => void said.push(line))
    exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never)
  })
  afterEach(() => void vi.unstubAllEnvs())

  test('say nothing without a provider', async () => {
    await register()

    expect(exit).not.toHaveBeenCalled()
    expect(said).toEqual([])
  })

  test.each([
    // Letters, spoken answers (#149), their recordings to write down, the AI partner's turns (#155) and photos of letters
    // to read (#157), letters written after a study letter (#264).
    ['a server that starts', 'nodejs', 'phase-production-server', 6],
    ['a build, which has no database', 'nodejs', 'phase-production-build', 0],
    ['any other runtime', 'edge', 'phase-production-server', 0],
  ])('work that waits in the background is looked for by %s: %s, %s (#140, #149, #155, #157, #264)', async (_who, runtime, phase, times) => {
    keepGrading.mockReset()
    vi.stubEnv('NEXT_RUNTIME', runtime)
    vi.stubEnv('NEXT_PHASE', phase)
    await register()

    expect(keepGrading).toHaveBeenCalledTimes(times)
  })

  test('the voice samples and the spoken recordings are cleaned up each on their own: one that fails stops not the other (fix 1 of #149)', async () => {
    cleanUpEveryHour.mockReset()
    vi.stubEnv('NEXT_PHASE', 'phase-production-server')
    await register()
    expect(cleanUpEveryHour.mock.calls.map(([, what]) => what)).toEqual(['the voice samples', 'the spoken recordings', 'the photos of letters'])
  })

  test('warn once, and do not stop the app, when the key is missing', async () => {
    vi.stubEnv('AI_PROVIDER', 'anthropic')
    await register()

    expect(exit).not.toHaveBeenCalled()
    expect(said).toEqual([[expect.stringMatching(/^AI is not available: .*ANTHROPIC_API_KEY/)]])
  })

  test.each([
    ['AI_MODEL_GRADING', 'best', 'production'],
    ['AI_PROVIDER', key, 'production'],
    ['AI_PROVIDER', 'fake', 'production'],
  ])('stop the app when %s is %s, without the key in the log', async (name, value, mode) => {
    vi.stubEnv('AI_PROVIDER', 'anthropic')
    vi.stubEnv('ANTHROPIC_API_KEY', key)
    vi.stubEnv('NODE_ENV', mode)
    vi.stubEnv(name, value)
    await register()

    expect(exit).toHaveBeenCalledWith(1)
    expect(said).toEqual([[expect.stringMatching(new RegExp(`^${name} is not valid`))]])
    expect(JSON.stringify(said)).not.toContain(key)
  })
})

describe('the AI of the app', () => {
  const request = { account: { id: 1 }, data: [], instructions: 'Grade it.', purpose: 'grading' } as const
  beforeEach(() => void vi.resetModules())
  afterEach(() => void vi.unstubAllEnvs())

  test('is not available without settings, and needs no database to say so', async () => {
    const { ai } = await import('.')

    expect(await ai().text({ ...request, data: [] })).toEqual({ kind: 'not-available' })
    expect(await ai().consent({ id: 1 })).toEqual({ kind: 'not-available' })
    expect(ai()).toBe(ai())
    // It loads Payload with every collection.
  }, 30_000)

  test.each([
    ['fake', ''],
    ['anthropic', key],
  ])('has the provider of the settings (%s)', async (provider, apiKey) => {
    vi.stubEnv('AI_PROVIDER', provider)
    vi.stubEnv('ANTHROPIC_API_KEY', apiKey)
    // Without a database: nobody has agreed to anything.
    vi.doMock('@/lib/payload', () => ({ getPayloadClient: async () => ({ find: async () => ({ docs: [] }) }) }))
    onTestFinished(() => void vi.doUnmock('@/lib/payload'))
    const { ai } = await import('.')

    expect(await ai().consent({ id: 1 })).toEqual({ kind: 'not-agreed', provider })
  })
})

test('no test can call Anthropic, nor find a key in the environment', async () => {
  expect([process.env.AI_PROVIDER, process.env.ANTHROPIC_API_KEY]).toEqual([undefined, undefined])
  await expect(fetch('https://api.anthropic.com/v1/models')).rejects.toThrow(/No test may call/)
})
