import 'server-only'

import type { Session } from '@/features/auth/types'
import { getDesignPreferences } from '@/features/design/preferences.server'
import { OnScreen } from '@/features/native-navigation/on-screen'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { PayloadExamAttempts } from '../attempts-repository'
import { siteDay } from '../days'
import { listeningServiceFor } from '../listening/service'
import { mockServiceFor } from '../mock/service'
import { overdueAsShown } from '../overdue'
import { PayloadExamProfiles } from '../profile-repository'
import { areasOf, readinessOf } from '../readiness/service'
import { speakingPracticeFor } from '../speaking/practice/service'
import { readingServiceFor } from '../reading/service'
import { sheetServiceFor } from '../sheets/service'
import { speakingServiceFor } from '../speaking/service'
import { sealPlan, todayServiceFor } from '../today.server'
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
  // What is overdue is shown as handed in and stored once the page is on screen (#221); so also on Practise and Progress.
  const rehearsal = await overdueAsShown(user)
  const [today, areas, reading, listening, { open }, practised, preferences, [sheet]] = await Promise.all([
    todayServiceFor(session).today(now),
    areasOf(user, now, getPayloadClient, rehearsal),
    readingServiceFor(user, getPayloadClient, rehearsal).items.overview(now),
    listeningServiceFor(user, getPayloadClient, undefined, rehearsal).items.overview(now),
    mockServiceFor(user, { rehearsal }).forms(now),
    new PayloadExamProfiles(user).practised(),
    getDesignPreferences(),
    sheetServiceFor(user).openSheets(),
  ])
  return (
    <>
      <OnScreen plan={sealPlan(session, today.toKeep)} snapshot />
      <TodayScreen continueTo={continueOf({ listening, mock: open, reading, sheet })} preferences={preferences} readiness={areas} startPage={startChoiceOf(user)} today={today} week={weekMinutes({ ...practised, [today.day]: minutesDone(today) }, today.day)} />
    </>
  )
}

/** Not the plan of the day: Practise and Progress must neither build nor change it. */
async function settingsFor(session: Session) {
  const [{ profile, weeklyEmail }, preferences] = await Promise.all([todayServiceFor(session).settings(), getDesignPreferences()])
  return <SettingsSheet preferences={preferences} profile={profile} startPage={startChoiceOf(session.user)} weeklyEmail={weeklyEmail} />
}

export async function newPractise(session: Session) {
  const { user } = session
  const now = new Date()
  const rehearsal = await overdueAsShown(user)
  const [letters, reading, listening, tasks, { open }, settings, { schreiben }, sheets] = await Promise.all([
    writingServiceFor(user, { rehearsal }).tasks(),
    readingServiceFor(user, getPayloadClient, rehearsal).items.overview(now),
    listeningServiceFor(user, getPayloadClient, undefined, rehearsal).items.overview(now),
    speakingServiceFor(user).tasks(),
    mockServiceFor(user, { rehearsal }).forms(now),
    settingsFor(session),
    learningMaterial(),
    sheetServiceFor(user).openSheets(),
  ])
  return <PractiseScreen letters={letters} listening={listening} mock={open} reading={reading} settings={settings} sheets={sheets} study={schreiben} tasks={tasks} />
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
  const rehearsal = await overdueAsShown(user)
  const [papers, mocks, reading, listening, speaking, letters, { areas, mistakes }, practised, settings, sheets] = await Promise.all([
    new PayloadExamAttempts(user).findPapers(),
    mockServiceFor(user, { rehearsal }).results(now),
    readingServiceFor(user, getPayloadClient, rehearsal).items.overview(now),
    listeningServiceFor(user, getPayloadClient, undefined, rehearsal).items.overview(now),
    speakingPracticeFor(user).progress(),
    writingServiceFor(user, { rehearsal }).tasks(),
    readinessOf(user, now, rehearsal),
    new PayloadExamProfiles(user).practised(),
    settingsFor(session),
    sheetServiceFor(user).results(),
  ])
  return <ProgressScreen areas={areas} letters={letters} listening={listening.firstTry} mistakes={mistakes} mocks={mocks} papers={papers} reading={reading.firstTry} settings={settings} sheets={{ results: sheets, tasks: [...listening.tasks, ...reading.tasks] }} speaking={speaking} today={day} week={weekMinutes(practised, day)} />
}
