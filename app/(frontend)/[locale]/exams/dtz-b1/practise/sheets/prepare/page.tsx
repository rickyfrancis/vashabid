import type { Metadata } from 'next'

import { sheetsPageMetadata } from '@/features/exam-area/sheets/page.server'
import { preparePage } from '@/features/exam-area/sheets/prepare-page.server'
import type { Locale } from '@/features/i18n/types'

/** Never shown from the client cache (#190): the tests have moved on. */
export const unstable_dynamicStaleTime = 0

export const generateMetadata = ({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> => sheetsPageMetadata(params)

/** Where an admin prepares tests from outside the site (#261). */
export default function PreparePage() {
  return preparePage()
}
