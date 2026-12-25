import { getTranslations } from 'next-intl/server'
import { NotFoundContent } from '@/components/layout/not-found-content'
import { buttonStyles } from '@/components/ui'
import { getSession } from '@/features/auth/session.server'
import { startPageHref } from '@/features/exams/start-page'
import { Link } from '@/features/i18n/navigation'

export default async function NotFoundPage() {
  const [common, session] = await Promise.all([getTranslations('Common'), getSession()])

  return (
    <NotFoundContent>
      <Link className={buttonStyles()} href={startPageHref(session?.user)}>
        {common('goHome')}
      </Link>
    </NotFoundContent>
  )
}
