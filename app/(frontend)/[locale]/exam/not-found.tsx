import { getTranslations } from 'next-intl/server'

import { NotFoundContent } from '@/components/layout/not-found-content'
import { buttonStyles } from '@/components/ui'
import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { Link } from '@/features/i18n/navigation'
import NotFoundPage from '../not-found'

/** No page in the exam area: the way back is to its overview (#166). Anybody without the feature learns of no exam area. */
export default async function ExamNotFoundPage() {
  const session = await getSession()
  if (!hasFeature(session?.user, 'exam')) return <NotFoundPage />
  const t = await getTranslations('ExamArea')

  return (
    <NotFoundContent>
      <Link className={buttonStyles()} href="/exam">
        {t('backToArea')}
      </Link>
    </NotFoundContent>
  )
}
