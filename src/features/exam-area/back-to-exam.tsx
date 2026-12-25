import { useTranslations } from 'next-intl'

import { PageContainer } from '@/components/layout/page-container'
import { Link } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'

/** The way back from a page of the site that was opened from the exam plan (#170). */
export function BackToExam() {
  const t = useTranslations('ExamArea')
  return (
    <PageContainer className="pt-4" size="narrow">
      <Link
        className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-brand-700 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-300"
        data-testid="back-to-exam"
        href={examPath('dtz-b1')}
      >
        {t('backToExam')}
      </Link>
    </PageContainer>
  )
}
