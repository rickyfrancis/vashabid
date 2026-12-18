import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { ExamDayContent } from '@/features/exam-area/day/exam-day-content'
import { PayloadDayPhrases } from '@/features/exam-area/day/phrases-repository'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { PayloadExamProfiles } from '@/features/exam-area/profile-repository'
import type { Locale } from '@/features/i18n/types'

type ExamDayPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: ExamDayPageProps): Promise<Metadata> => examPageMetadata(params, 'day')

export default async function ExamDayPage() {
  const { user } = await requireFeature('exam')
  const [profile, phrases] = await Promise.all([new PayloadExamProfiles(user).find(), new PayloadDayPhrases(user).list()])
  return <ExamDayContent examDate={profile?.examDate ?? null} phrases={phrases} />
}
