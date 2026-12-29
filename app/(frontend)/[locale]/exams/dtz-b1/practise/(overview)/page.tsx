import type { Metadata } from 'next'

import { newDesign } from '@/features/design/rollout.server'
import { requireExam } from '@/features/account-features/require-feature.server'
import { newPractise } from '@/features/exam-area/design/screens.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PractisePageContent } from '@/features/exam-area/practise-page-content'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { overdueAsShown } from '@/features/exam-area/overdue'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { sheetServiceFor } from '@/features/exam-area/sheets/service'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import { learningMaterial } from '@/features/exam-area/study/study.server'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import { OnScreen } from '@/features/native-navigation/on-screen'
import type { Locale } from '@/features/i18n/types'
import { getPayloadClient } from '@/lib/payload/getPayload'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const session = await requireExam('dtz-b1')
  const { user } = session
  if (await newDesign('exam', user)) {
    return (
      <>
        <OnScreen />
        {await newPractise(session)}
      </>
    )
  }
  // What is overdue is shown as handed in and stored once the page is on screen (#221).
  const rehearsal = await overdueAsShown(user)
  const [letters, reading, listening, tasks, { open }, { schreiben }, sheets] = await Promise.all([
    writingServiceFor(user, { rehearsal }).tasks(),
    readingServiceFor(user, getPayloadClient, rehearsal).items.overview(new Date()),
    listeningServiceFor(user, getPayloadClient, undefined, rehearsal).items.overview(new Date()),
    speakingServiceFor(user).tasks(),
    mockServiceFor(user, { rehearsal }).forms(new Date()),
    learningMaterial(),
    sheetServiceFor(user).openSheets(),
  ])
  return (
    <>
      <OnScreen />
      <PractisePageContent letters={letters} listening={listening} mock={open} reading={reading} sheets={sheets} study={schreiben} tasks={tasks} />
    </>
  )
}
