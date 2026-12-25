import { getTranslations } from 'next-intl/server'

import { NotFoundContent } from '@/components/layout/not-found-content'
import { buttonStyles } from '@/components/ui'
import { examsOf } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { exams } from '@/features/exams/registry'
import { Link } from '@/features/i18n/navigation'
import NotFoundPage from '../not-found'

/**
 * No page in the exam area: the way back is to the home of the first exam the account may use (#166, #213). Anybody
 * without one learns of no exam area.
 */
export default async function ExamNotFoundPage() {
  const session = await getSession()
  const [first] = examsOf(session?.user)
  if (!first) return <NotFoundPage />
  const t = await getTranslations('ExamArea')

  return (
    <NotFoundContent>
      <Link className={buttonStyles()} href={exams[first].home}>
        {t('backToArea')}
      </Link>
    </NotFoundContent>
  )
}
