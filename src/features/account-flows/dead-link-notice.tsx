'use client'

import { useTranslations } from 'next-intl'

import { Notice } from '@/components/ds'
import type { LinkKind } from '@/features/account-links/kinds'
import { buttonClass } from '@/components/ds'
import { FlowLink } from './flow-parts'

const texts = {
  'confirm-address': { help: 'confirmDeadHelp', href: '/login', label: 'signIn', why: 'confirmDead' },
  invitation: { help: 'inviteDeadHelp', href: '/login', label: 'signIn', why: 'inviteDead' },
  'reset-password': { help: null, href: '/forgot-password', label: 'askAgain', why: 'resetDead' },
} as const

/** Says why a link may not work and where to get another one. Which reason it is, nobody needs to be told. */
export function DeadLinkNotice({ kind }: { kind: LinkKind }) {
  const t = useTranslations('AccountLinks')
  const { help, href, label, why } = texts[kind]
  return (
    <div className="flow-form" data-testid="dead-link">
      <Notice title={t('deadTitle')} tone="danger">
        <p>{t(why)}</p>
        {help ? <p>{t(help)}</p> : null}
      </Notice>
      <FlowLink className={buttonClass({ block: true, size: 'lg' })} href={href}>{t(label)}</FlowLink>
      {kind === 'invitation' ? <p className="flow-aside"><FlowLink href="/forgot-password">{t('forgotLink')}</FlowLink></p> : null}
    </div>
  )
}
