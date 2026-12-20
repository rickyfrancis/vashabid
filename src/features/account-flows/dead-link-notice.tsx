'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useId } from 'react'

import { Notice } from '@/components/ds'
import type { LinkKind } from '@/features/account-links/kinds'
import { deadLinkTexts } from '@/features/account-links/link-texts'
import { FlowLink } from './flow-parts'

/** Says why a link may not work and where to get another one. Which reason it is, nobody needs to be told. */
export function DeadLinkNotice({ arrived, kind }: {
  /** It has just taken the place of a form, so the focus goes with it. */
  arrived?: boolean
  kind: LinkKind
}) {
  const t = useTranslations('AccountLinks')
  const { help, href, label, why } = deadLinkTexts[kind]
  const body = useId()
  const focus = useCallback((node: HTMLDivElement | null) => {
    if (arrived) node?.focus()
  }, [arrived])
  return (
    <div aria-describedby={arrived ? body : undefined} aria-label={arrived ? t('deadTitle') : undefined} className="flow-form" data-testid="dead-link" ref={focus} role={arrived ? 'group' : undefined} tabIndex={-1}>
      <Notice live={!arrived} title={t('deadTitle')} tone="danger">
        <div id={body}>
          <p>{t(why)}</p>
          {help ? <p>{t(help)}</p> : null}
        </div>
      </Notice>
      <FlowLink href={href} variant="primary">{t(label)}</FlowLink>
      {kind === 'invitation' ? <p className="flow-aside"><FlowLink href="/forgot-password" variant="standalone">{t('forgotLink')}</FlowLink></p> : null}
    </div>
  )
}
