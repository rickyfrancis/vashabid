import { useTranslations } from 'next-intl'
import { NotFoundContent } from '@/components/layout/not-found-content'
import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'

export default function NotFoundPage() {
  const common = useTranslations('Common')

  return (
    <NotFoundContent>
      <Link className={buttonStyles()} href="/">
        {common('goHome')}
      </Link>
    </NotFoundContent>
  )
}
