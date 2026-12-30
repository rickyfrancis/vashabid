// @vitest-environment node
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

/** The wiring of the three pages of the new design (#174): the services of the old pages, and nothing they don't need. */
const { listening, mock, openSheets, practised, profile, reading, today, todayService } = vi.hoisted(() => {
  const overview = (firstTry: object) => ({ again: [], doneToday: [], firstTry, open: [], tasks: [] })
  const profile = { examDate: '2026-12-29', minutesPerDay: 60 }
  const today = {
    day: '2026-06-01',
    entries: [
      { kind: 'review', minutes: 20, ticked: true },
      { kind: 'writing', minutes: 15, ticked: false },
    ],
    profile,
    weeklyEmail: null,
  }
  return {
    listening: overview({ 'hoeren-1': { isEnough: false, right: 0, total: 0 } }),
    mock: { forms: vi.fn(async (): Promise<{ open: null | number }> => ({ open: 7 })), results: vi.fn(async () => ['a mock']) },
    openSheets: vi.fn(async (): Promise<object[]> => []),
    practised: vi.fn(async (): Promise<Record<string, number>> => ({ '2026-05-31': 12, '2026-06-01': 30 })),
    profile,
    reading: overview({ 'lesen-1': { isEnough: true, right: 4, total: 5 } }),
    today,
    todayService: { settings: vi.fn(async () => ({ profile, weeklyEmail: null })), today: vi.fn(async () => today) },
  }
})

vi.mock('server-only', () => ({}))
vi.mock('@/features/design/preferences.server', () => ({ getDesignPreferences: async () => ({ mode: 'system', textSize: 'normal', theme: 'coded' }) }))
vi.mock('../today.server', () => ({ sealPlan: () => 'sealed plan', todayServiceFor: () => todayService }))
vi.mock('../profile-repository', () => ({ PayloadExamProfiles: class { practised = practised } }))
vi.mock('../attempts-repository', () => ({ PayloadExamAttempts: class { findPapers = async () => ['a paper'] } }))
vi.mock('../readiness/service', () => ({ areasOf: async () => ['areas'], readinessOf: async () => ({ areas: ['areas'], mistakes: 'mistakes' }) }))
vi.mock('../reading/service', () => ({ readingServiceFor: () => ({ items: { overview: async () => reading } }) }))
vi.mock('../listening/service', () => ({ listeningServiceFor: () => ({ items: { overview: async () => listening } }) }))
vi.mock('../mock/service', () => ({ mockServiceFor: () => mock }))
vi.mock('../speaking/practice/service', () => ({ speakingPracticeFor: () => ({ progress: async () => 'speaking' }) }))
vi.mock('../speaking/service', () => ({ speakingServiceFor: () => ({ tasks: async () => ['speaking task'] }) }))
vi.mock('../sheets/service', () => ({ sheetServiceFor: () => ({ openSheets, results: async () => ({ sheets: ['a sheet'], teile: [] }) }) }))
vi.mock('../writing/service', () => ({ writingServiceFor: () => ({ tasks: async () => ['letter'] }) }))
vi.mock('../study/study.server', () => ({ learningMaterial: async () => ({ schreiben: { letters: { studied: 1, total: 3 }, strategy: true } }) }))
vi.mock('../learning/learning-screens', () => ({ LearningScreen: () => null }))
vi.mock('./today-screen', () => ({ TodayScreen: () => null }))
vi.mock('./practise-screen', () => ({ PractiseScreen: () => null }))
vi.mock('./progress-screen', () => ({ ProgressScreen: () => null }))
vi.mock('./settings-sheet', () => ({ SettingsSheet: () => null }))

import { newLearning, newPractise, newProgress, newToday } from './screens.server'

const session = { user: { id: 1, role: 'learner' } } as unknown as Parameters<typeof newToday>[0]
type Props = Record<string, unknown> & { week: { day: string; minutes: number }[] }
const propsOf = async (page: Promise<ReactElement>) => (await page).props as Props
/** Today stands beside what stores its plan once shown (#221). */
const todayOf = async () => {
  const [onScreen, screen] = (await propsOf(newToday(session))).children as ReactElement<Props>[]
  return { onScreen: onScreen!.props as Record<string, unknown>, screen: screen!.props }
}

beforeEach(() => vi.clearAllMocks())

describe('the pages of the new design', () => {
  test('Today gets the plan, readiness, Continue and the week of the services', async () => {
    const { onScreen, screen: props } = await todayOf()
    expect(onScreen).toEqual({ plan: 'sealed plan', snapshot: true })
    expect(props.today).toBe(today)
    expect(props.readiness).toEqual(['areas'])
    expect(props.continueTo).toMatchObject({ href: '/exams/dtz-b1/mock/7' })
    expect(props.week.at(-2)).toEqual({ day: '2026-05-31', minutes: 12 })
  })

  test('Today offers the newest open answer sheet where no mock exam is open (#259)', async () => {
    mock.forms.mockResolvedValueOnce({ open: null })
    openSheets.mockResolvedValueOnce([{ handedIn: false, id: 4, parts: ['lesen-1'], test: { name: 'Modelltest 3' } }, { handedIn: false, id: 3, parts: ['lesen-2'], test: { name: 'Modelltest 2' } }])
    expect((await todayOf()).screen.continueTo).toMatchObject({ href: '/exams/dtz-b1/practise/sheets/4' })
  })

  test('the bar of today is what the plan shown counts, not what was kept before it was built (G2)', async () => {
    expect((await todayOf()).screen.week.at(-1)).toEqual({ day: today.day, minutes: 20 })
  })

  test.each([['Practise', newPractise], ['Progress', newProgress], ['Learning', newLearning]] as const)('%s reads the settings without building the plan of the day (G1)', async (_, page) => {
    const settings = (await propsOf(page(session))).settings as ReactElement<{ profile: unknown }>
    expect(settings.props.profile).toBe(profile)
    expect(todayService.today).not.toHaveBeenCalled()
  })

  test('Practise gets the tasks, letters and the open mock of the services', async () => {
    expect(await propsOf(newPractise(session))).toMatchObject({ letters: ['letter'], listening, mock: 7, reading, study: { letters: { studied: 1, total: 3 }, strategy: true }, tasks: ['speaking task'] })
  })

  test('Progress gets what the Results page shows', async () => {
    expect(await propsOf(newProgress(session))).toMatchObject({
      areas: ['areas'], letters: ['letter'], listening: listening.firstTry, mistakes: 'mistakes', mocks: ['a mock'], papers: ['a paper'], reading: reading.firstTry, sheets: { results: { sheets: ['a sheet'] } }, speaking: 'speaking',
    })
  })
})
