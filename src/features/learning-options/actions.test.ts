// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import { saveLearningOptions } from './actions'

const { getSession, save } = vi.hoisted(() => ({ getSession: vi.fn(), save: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('./learning-setup.server', () => ({ writeLearningSetupCookie: vi.fn() }))
vi.mock('./service', () => ({ LearningOptionsService: class { save = save } }))

const exam = { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7, role: 'learner', uiLocale: 'en' }
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.append(name, value)
  return data
}
const saved = { setup: { batch: 1 }, status: 'saved' }

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue({ profile: null, user: exam })
  save.mockResolvedValue({ kind: 'saved', setup: { batch: 1 } })
})

test('an account with the exam area whose form has no phrase card fields saves the rest (#147)', async () => {
  // Without a learner profile the settings show no review card fields, so none are sent.
  expect(await saveLearningOptions({ status: 'idle' }, form())).toEqual(saved)
})

test('phrase card fields that are sent are checked, and kept when they are right (#147)', async () => {
  expect(await saveLearningOptions({ status: 'idle' }, form({ dailyNewPhraseCardLimit: '0' }))).toEqual({ status: 'invalid' })
  expect(save).not.toHaveBeenCalled()

  const right = form({ batch: '1', dailyNewPhraseCardLimit: '3', dailyNewWordLimit: '10', phrasePurpose: 'complain' })
  await saveLearningOptions({ status: 'idle' }, right)
  expect(save.mock.calls[0][0]).toMatchObject({ examCards: { dailyNewPhraseCardLimit: 3, phrasePurposesOff: expect.not.arrayContaining(['complain']) } })
})
