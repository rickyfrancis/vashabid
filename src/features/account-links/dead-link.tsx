import { useTranslations } from 'next-intl'

import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { LinkKind } from './kinds'

/** Says why a link may not work and where to get another one. Which reason it is, nobody needs to be told. */
export function DeadLink({ kind }: { kind: LinkKind }) {
  const t = useTranslations('AccountLinks')
  const resets = kind === 'reset-password'

  return (
    <div className="space-y-4" data-testid="dead-link" role="alert">
      <p className="font-semibold text-foreground">{t('deadTitle')}</p>
      <p className="text-sm leading-6 text-muted">{resets ? t('resetDead') : t('confirmDead')}</p>
      {resets ? null : <p className="text-sm leading-6 text-muted">{t('confirmDeadHelp')}</p>}
      <Link className={buttonStyles({ className: 'w-full' })} href={resets ? '/forgot-password' : '/login'}>
        {resets ? t('askAgain') : t('signIn')}
      </Link>
    </div>
  )
}
