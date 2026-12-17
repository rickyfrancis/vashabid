import { Download } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'

import { Card, buttonStyles } from '@/components/ui'
import { AiConsentForm } from './ai-consent-form'
import { DeleteAccountForm } from './delete-account-form'

/** The settings page's part about the account itself, for whoever is signed in. */
export function AccountSection({ agreesToAi }: { agreesToAi: boolean }) {
  const locale = useLocale()
  const t = useTranslations('Account')

  return (
    <section aria-labelledby="account-heading" className="mt-12">
      <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground" id="account-heading">
        {t('title')}
      </h2>

      <Card className="mt-6 p-6 sm:p-8">
        <h3 className="text-lg font-semibold text-foreground">{t('downloadTitle')}</h3>
        <p className="mt-2 text-sm leading-6 text-muted">{t('downloadDescription')}</p>
        {/* A plain link: it answers with a file, which the router must neither prefetch nor render. */}
        <a className={buttonStyles({ className: 'mt-5', variant: 'secondary' })} href={`/${locale}/settings/data`}>
          <Download aria-hidden="true" size={17} strokeWidth={1.8} />
          {t('download')}
        </a>
      </Card>

      {agreesToAi ? (
        <Card className="mt-6 p-6 sm:p-8">
          <AiConsentForm />
        </Card>
      ) : null}

      <Card className="mt-6 p-6 sm:p-8">
        <DeleteAccountForm />
      </Card>
    </section>
  )
}
