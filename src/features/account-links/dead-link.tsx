import { useTranslations } from 'next-intl'

import { buttonStyles } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import type { LinkKind } from './kinds'
import { textLink } from './styles'

const texts = {
  'confirm-address': { help: 'confirmDeadHelp', href: '/login', label: 'signIn', why: 'confirmDead' },
  invitation: { help: 'inviteDeadHelp', href: '/login', label: 'signIn', why: 'inviteDead' },
  'reset-password': { help: null, href: '/forgot-password', label: 'askAgain', why: 'resetDead' },
} as const

/** Says why a link may not work and where to get another one. Which reason it is, nobody needs to be told. */
export function DeadLink({ kind }: { kind: LinkKind }) {
  const t = useTranslations('AccountLinks')
  const { help, href, label, why } = texts[kind]

  return (
    <div className="space-y-4" data-testid="dead-link" role="alert">
      <p className="font-semibold text-foreground">{t('deadTitle')}</p>
      <p className="text-sm leading-6 text-muted">{t(why)}</p>
      {help ? <p className="text-sm leading-6 text-muted">{t(help)}</p> : null}
      <Link className={buttonStyles({ className: 'w-full' })} href={href}>
        {t(label)}
      </Link>
      {kind === 'invitation' ? (
        <Link className={textLink} href="/forgot-password">
          {t('forgotLink')}
        </Link>
      ) : null}
    </div>
  )
}
