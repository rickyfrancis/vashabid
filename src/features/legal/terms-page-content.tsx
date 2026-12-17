import { useTranslations } from 'next-intl'

import { isMembersOnly, isSignupOpen } from '@/lib/private-installation'
import { lastChanged } from './last-changed'
import { LegalPage, Points, Section, TextLink } from './legal-page'

/** The terms of use. */
export function TermsPageContent() {
  const t = useTranslations('Terms')
  const readers = isMembersOnly() ? 'members' : 'everybody'
  const signup = isSignupOpen() ? 'open' : 'invitation'
  const linkTo = (href: string) =>
    function To(text: React.ReactNode) {
      return <TextLink href={href}>{text}</TextLink>
    }

  return (
    <LegalPage changed={lastChanged.terms} description={t('description')} title={t('title')}>
      <Section title={t('offer.title')}>
        <p>{t.rich('offer.text', { legal: linkTo('/legal-notice'), readers })}</p>
      </Section>

      <Section title={t('accounts.title')}>
        <Points>
          {[
            t('accounts.need'),
            t('accounts.own', { signup }),
            t.rich('accounts.delete', { privacy: linkTo('/privacy') }),
            t('accounts.suspend'),
          ]}
        </Points>
      </Section>

      <Section title={t('use.title')}>
        <p>{t('use.intro')}</p>
        <Points>{[t('use.access'), t('use.disturb'), t('use.reports')]}</Points>
      </Section>

      <Section title={t('content.title')}>
        <p>{t.rich('content.sources', { sources: linkTo('/sources') })}</p>
        <p>{t('content.yours')}</p>
      </Section>

      <Section title={t('guarantee.title')}>
        <p>{t('guarantee.text')}</p>
      </Section>

      <Section title={t('changes.title')}>
        <p>{t.rich('changes.text', { settings: linkTo('/settings') })}</p>
      </Section>
    </LegalPage>
  )
}
