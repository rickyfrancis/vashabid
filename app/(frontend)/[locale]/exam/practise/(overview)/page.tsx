import type { Metadata } from 'next'

import { newDesign } from '@/features/design/rollout.server'
import { requireFeature } from '@/features/account-features/require-feature.server'
import { newPractise } from '@/features/exam-area/design/screens.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PractisePageContent } from '@/features/exam-area/practise-page-content'
import { mockServiceFor } from '@/features/exam-area/mock/service'
import { listeningServiceFor } from '@/features/exam-area/listening/service'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { speakingServiceFor } from '@/features/exam-area/speaking/service'
import { learningMaterial } from '@/features/exam-area/study/study.server'
import { writingServiceFor } from '@/features/exam-area/writing/service'
import type { Locale } from '@/features/i18n/types'

type PractisePageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: PractisePageProps): Promise<Metadata> => examPageMetadata(params, 'practise')

export default async function ExamPractisePage() {
  const session = await requireFeature('exam')
  const { user } = session
  if (await newDesign('exam', user)) return newPractise(session)
  const [letters, reading, listening, tasks, { open }, { schreiben }] = await Promise.all([
    writingServiceFor(user).tasks(),
    readingServiceFor(user).items.overview(new Date()),
    listeningServiceFor(user).items.overview(new Date()),
    speakingServiceFor(user).tasks(),
    mockServiceFor(user).forms(new Date()),
    learningMaterial(),
  ])
  return <PractisePageContent letters={letters} listening={listening} mock={open} reading={reading} study={schreiben} tasks={tasks} />
}
