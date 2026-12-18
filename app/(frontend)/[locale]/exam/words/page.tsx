import type { Metadata } from 'next'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { examPageMetadata } from '@/features/exam-area/page.server'
import { examWordsFor } from '@/features/exam-area/words/service.server'
import { WordsPageContent } from '@/features/exam-area/words/words-page-content'
import type { Locale } from '@/features/i18n/types'

type WordsPageProps = { params: Promise<{ locale: Locale }> }

export const generateMetadata = ({ params }: WordsPageProps): Promise<Metadata> => examPageMetadata(params, 'words')

export default async function ExamWordsPage() {
  const words = examWordsFor(await requireFeature('exam'))
  const [overview, examPath] = await Promise.all([words.overview(), words.examPath()])
  return <WordsPageContent examPath={examPath} overview={overview} />
}
