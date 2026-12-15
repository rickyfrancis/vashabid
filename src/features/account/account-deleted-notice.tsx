'use client'

import { CircleCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef } from 'react'

import { PageContainer } from '@/components/layout'

/**
 * Confirms on the home page that the account is gone. It takes the focus: a
 * status that is there when its page opens is not read out by itself.
 */
export function AccountDeletedNotice() {
  const t = useTranslations('Account')
  const notice = useRef<HTMLParagraphElement>(null)

  useEffect(() => notice.current?.focus(), [])

  return (
    <PageContainer className="pt-6">
      <p
        className="flex items-center gap-3 rounded-xl border border-success/30 bg-success/10 p-4 text-sm font-semibold text-foreground"
        data-testid="account-deleted"
        ref={notice}
        role="status"
        tabIndex={-1}
      >
        <CircleCheck aria-hidden="true" className="shrink-0 text-success" size={18} />
        {t('deleted')}
      </p>
    </PageContainer>
  )
}
