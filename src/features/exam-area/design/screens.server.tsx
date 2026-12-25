import 'server-only'

import type { Session } from '@/features/auth/types'
import { getDesignPreferences } from '@/features/design/preferences.server'
import { PayloadExamAttempts } from '../attempts-repository'
import { siteDay } from '../days'
import { listeningServiceFor } from '../listening/service'
import { mockServiceFor } from '../mock/service'
import { PayloadExamProfiles } from '../profile-repository'
import { areasOf, readinessOf } from '../readiness/service'
import { speakingPracticeFor } from '../speaking/practice/service'
import { readingServiceFor } from '../reading/service'
import { speakingServiceFor } from '../speaking/service'
import { todayServiceFor } from '../today.server'
import { writingServiceFor } from '../writing/service'
import { continueOf } from './continue-card'
import { PractiseScreen } from './practise-screen'
import { ProgressScreen } from './progress-screen'
import { SettingsSheet } from './settings-sheet'
import { TodayScreen } from './today-screen'
import { minutesDone, weekMinutes } from './week'
import { learningMaterial } from '../study/study.server'
import { LearningScreen } from '../learning/learning-screens'

import { startChoiceOf } from '@/features/exams/start-page'

/** The three exam pages in the new design (#174), with the data the old pages show: same services, same numbers. */

export async function newToday(session: Session) {
  const now = new Date()
  const { user } = session
  const [today, areas, reading, listening, { open }, practised, preferences] = await Promise.all([
    todayServiceFor(session).today(now),
    areasOf(user, now),
    readingServiceFor(user).items.overview(now),
    listeningServiceFor(user).items.overview(now),
    mockServiceFor(user).forms(now),
    new PayloadExamProfiles(user).practised(),
    getDesignPreferences(),
  ])
  return <TodayScreen continueTo={continueOf({ listening, mock: open, reading })} preferences={preferences} readiness={areas} startPage={startChoiceOf(user)} today={today} week={weekMinutes({ ...practised, [today.day]: minutesDone(today) }, today.day)} />
}

/** Not the plan of the day: Practise and Progress must neither build nor change it. */
async function settingsFor(session: Session) {
  const [{ profile, weeklyEmail }, preferences] = await Promise.all([todayServiceFor(session).settings(), getDesignPreferences()])
  return <SettingsSheet preferences={preferences} profile={profile} startPage={startChoiceOf(session.user)} weeklyEmail={weeklyEmail} />
}

export async function newPractise(session: Session) {
  const { user } = session
  const now = new Date()
  const [letters, reading, listening, tasks, { open }, settings, { schreiben }] = await Promise.all([
    writingServiceFor(user).tasks(),
    readingServiceFor(user).items.overview(now),
    listeningServiceFor(user).items.overview(now),
    speakingServiceFor(user).tasks(),
    mockServiceFor(user).forms(now),
    settingsFor(session),
    learningMaterial(),
  ])
  return <PractiseScreen letters={letters} listening={listening} mock={open} reading={reading} settings={settings} study={schreiben} tasks={tasks} />
}

/** The Learning tab of Practise (#206), with the settings button Practise has. */
export async function newLearning(session: Session) {
  const [material, settings] = await Promise.all([learningMaterial(), settingsFor(session)])
  return <LearningScreen material={material} settings={settings} />
}

export async function newProgress(session: Session) {
  const { user } = session
  const now = new Date()
  const day = siteDay(now)
  const [papers, mocks, reading, listening, speaking, letters, { areas, mistakes }, practised, settings] = await Promise.all([
    new PayloadExamAttempts(user).findPapers(),
    mockServiceFor(user).results(now),
    readingServiceFor(user).items.overview(now),
    listeningServiceFor(user).items.overview(now),
    speakingPracticeFor(user).progress(),
    writingServiceFor(user).tasks(),
    readinessOf(user, now),
    new PayloadExamProfiles(user).practised(),
    settingsFor(session),
  ])
  return <ProgressScreen areas={areas} letters={letters} listening={listening.firstTry} mistakes={mistakes} mocks={mocks} papers={papers} reading={reading.firstTry} settings={settings} speaking={speaking} today={day} week={weekMinutes(practised, day)} />
}
