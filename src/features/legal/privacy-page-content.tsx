import { useTranslations } from 'next-intl'

import type { Operator } from '@/lib/operator'
import { isMembersOnly } from '@/lib/private-installation'
import { outsideHosts, siteCookies } from './browser-contacts'
import { lastChanged } from './last-changed'
import { EmailLink, LegalPage, NamedPoints, OperatorDetails, Points, Section, TextLink } from './legal-page'

/**
 * The privacy policy. Every sentence says what the code does: whoever changes what is stored, for how long, who sees it
 * or what the browser contacts, changes the text with it, and the date in `lastChanged`.
 */
export function PrivacyPageContent({ operator }: { operator: Operator | null }) {
  const t = useTranslations('Privacy')
  const readers = isMembersOnly() ? 'members' : 'everybody'

  return (
    <LegalPage changed={lastChanged.privacy} description={t('description')} title={t('title')}>
      <Section title={t('responsible.title')}>
        <p>{t('responsible.intro')}</p>
        <OperatorDetails operator={operator} />
      </Section>

      <Section title={t('visit.title')}>
        <p>{t('visit.reading', { readers })}</p>
        <p>{t('visit.address')}</p>
        <p>{t('visit.search')}</p>
        <p>{t('visit.errors')}</p>
      </Section>

      <Section title={t('reports.title')}>
        <p>{t('reports.stored')}</p>
        <p>{t('reports.kept')}</p>
      </Section>

      <Section title={t('account.title')}>
        <p>{t('account.intro')}</p>
        <Points>
          {[
            t('account.identity'),
            t('account.signIns'),
            t('account.profile'),
            t('account.learning'),
            t('account.exam'),
            t('account.hooks'),
            t('account.ai'),
            t('account.links'),
          ]}
        </Points>
        <p>{t('account.invited')}</p>
        <p>{t('account.access')}</p>
        <p>{t('account.kept')}</p>
        <p>{t('account.deletion')}</p>
      </Section>

      <Section title={t('ai.title')}>
        <p>{t('ai.sent')}</p>
        <p>{t('ai.kept')}</p>
        <p>{t('ai.withdraw')}</p>
      </Section>

      <Section title={t('recording.title')}>
        <p>{t('recording.microphone')}</p>
        <p>{t('recording.stays')}</p>
        <p>{t('recording.visitors')}</p>
      </Section>

      <Section title={t('samples.title')}>
        <p>{t('samples.purpose')}</p>
        <p>{t('samples.stored')}</p>
        <p>{t('samples.access')}</p>
        <p>{t('samples.kept')}</p>
      </Section>

      <Section title={t('spoken.title')}>
        <p>{t('spoken.purpose')}</p>
        <p>{t('spoken.service')}</p>
        <p>{t('spoken.stored')}</p>
        <p>{t('spoken.kept')}</p>
      </Section>

      <Section title={t('cookies.title')}>
        <p>{t('cookies.intro')}</p>
        <NamedPoints
          points={siteCookies.map(({ days, key, name }) => ({
            name,
            text: `${t(`cookies.${key}`)} ${t('cookies.lifetime', { days })}`,
          }))}
          testId="cookies"
        />
        <p>{t('cookies.remain')}</p>
      </Section>

      <Section title={t('emails.title')}>
        <p>{t('emails.sent')}</p>
        <p>{t('emails.weekly')}</p>
        <p>{t('emails.provider')}</p>
      </Section>

      <Section title={t('hosts.title')}>
        <p>{t('hosts.intro')}</p>
        <NamedPoints points={outsideHosts.map(({ key, name }) => ({ name, text: t(`hosts.${key}`) }))} testId="outside-hosts" />
        <p>{t('hosts.learns')}</p>
        <p>{t('hosts.server')}</p>
      </Section>

      <Section title={t('location.title')}>
        <p>{t('location.asked')}</p>
        <p>{t('location.used')}</p>
      </Section>

      <Section title={t('providers.title')}>
        <p>{t('providers.intro')}</p>
        <Points>{[t('providers.hosting'), t('providers.network'), t('providers.email'), t('providers.ai')]}</Points>
        <p>{t('providers.abroad')}</p>
      </Section>

      <Section title={t('rights.title')}>
        <p>{t('rights.intro')}</p>
        <Points>
          {[
            t('rights.access'),
            t('rights.correction'),
            t('rights.deletion'),
            t('rights.portability'),
            t('rights.objection'),
            t('rights.complaint'),
          ]}
        </Points>
        <p>{t.rich('rights.settings', { settings: (text) => <TextLink href="/settings">{text}</TextLink> })}</p>
        <p>
          {operator
            ? t.rich('rights.contact', { email: () => <EmailLink address={operator.email} /> })
            : t('rights.contactMissing')}
        </p>
      </Section>
    </LegalPage>
  )
}
