import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { DictationList } from '@/features/exam-area/dictation/dictation-list'
import { dictationPageMetadata } from '@/features/exam-area/dictation/page.server'
import { dictationServiceFor } from '@/features/exam-area/dictation/service'
import type { Locale } from '@/features/i18n/types'

type DictationListPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: DictationListPageProps): Promise<Metadata> => dictationPageMetadata(params)

/** Every checked task of Hören 1 and 2 with sentences for dictation (#146). */
export default async function DictationListPage() {
  const { user } = await requireFeature('exam')
  return <DictationList tasks={await dictationServiceFor(user).tasks(new Date())} />
}
