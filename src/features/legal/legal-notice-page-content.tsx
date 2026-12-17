import { useTranslations } from 'next-intl'

import type { Operator } from '@/lib/operator'
import { lastChanged } from './last-changed'
import { LegalPage, OperatorDetails, Section, TextLink } from './legal-page'

/** The legal notice (Impressum): who runs this site. */
export function LegalNoticePageContent({ operator }: { operator: Operator | null }) {
  const t = useTranslations('LegalNotice')

  return (
    <LegalPage changed={lastChanged.legalNotice} description={t('description')} title={t('title')}>
      <Section title={t('operatorTitle')}>
        <OperatorDetails operator={operator} />
      </Section>
      <Section title={t('contentTitle')}>
        <p>{t.rich('content', { sources: (text) => <TextLink href="/sources">{text}</TextLink> })}</p>
      </Section>
    </LegalPage>
  )
}
