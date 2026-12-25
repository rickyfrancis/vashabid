import { ArrowRight, Flame } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Card, ListGroup, ListRow, buttonClass } from '@/components/ds'
import { navIcon } from '@/components/frame/nav-icons'
import { Link } from '@/features/i18n/navigation'
import type { PersonalHome } from './personal-home'
import { examPath } from '@/features/exams/paths'

const sections = [
  { href: '/words', name: 'browseWords' },
  { href: '/batches', name: 'batches' },
  { href: '/phrases', name: 'phrases' },
  { href: '/grammar', name: 'grammar' },
  { href: '/scenarios', name: 'scenarios' },
  { href: '/progress', name: 'siteProgress' },
] as const

/** The general Home of a signed-in account without the exam goal (#172): where to go on, today's review, recent activity. */
export function PersonalHomeContent({ home, name }: { home: PersonalHome; name: string }) {
  const t = useTranslations('Frame.personal')
  const nav = useTranslations('Frame.nav')
  const { continue: next, figures } = home
  const lead =
    next.kind === 'review'
      ? { action: t('continueAction'), href: '/review', text: t('continueReview', { count: next.count }) }
      : next.kind === 'today'
        ? { action: t('continueToday'), href: examPath('dtz-b1'), text: t('todayText') }
        : { action: t('continueBrowse'), href: '/batches', text: figures ? t('continueNewWords') : t('continueUnknown') }

  return (
    <div className="ds-home">
      <header>
        <h1 className="ds-t-display">{t('title', { name })}</h1>
        <p className="ds-t-meta">{t('subtitle')}</p>
      </header>

      <section aria-labelledby="home-continue">
        <Card className="ds-home-hero">
          <h2 id="home-continue">{t('continueTitle')}</h2>
          <p className="ds-hero-text">{lead.text}</p>
          <div className="ds-hero-actions">
            <Link className={buttonClass()} href={lead.href}>
              {lead.action}
              <ArrowRight aria-hidden="true" className="ds-icon" />
            </Link>
            {/* With nothing due, the review is still where new words arrive (#184). */}
            {next.kind === 'browse' ? (
              <Link className={buttonClass({ variant: 'secondary' })} href="/review">{t('continueOpenReview')}</Link>
            ) : null}
          </div>
        </Card>
      </section>

      {figures ? (
        <>
          <section aria-labelledby="home-today">
            <Card className="ds-home-card">
              <h2 id="home-today">{t('todayTitle')}</h2>
              <div className="ds-home-figures">
                <p className="ds-home-figure">
                  <strong>{figures.due}</strong>
                  <span className="ds-t-meta">{t('due')}</span>
                </p>
              </div>
              {figures.due === 0 ? <p className="ds-t-meta">{t('allDone')}</p> : null}
            </Card>
          </section>

          <section aria-labelledby="home-activity">
            <h2 className="ds-t-section" id="home-activity">{t('activityTitle')}</h2>
            {figures.last7 === 0 && figures.streak === 0 ? (
              <p className="ds-t-meta">{t('noActivity')}</p>
            ) : (
              <ListGroup>
                <ListRow leading={<Flame aria-hidden="true" className="ds-icon" />} title={t('streak', { count: figures.streak })} />
                <ListRow title={t('last7', { count: figures.last7 })} />
              </ListGroup>
            )}
          </section>
        </>
      ) : null}

      <section aria-label={t('sectionsTitle')} className="ds-home-links-section">
        <ul className="ds-home-links">
          {sections.map(({ href, name: item }) => {
            const Icon = navIcon({ href, name: item })
            return (
              <li key={href}>
                <Link className="ds-home-link" href={href}>
                  <Icon aria-hidden="true" className="ds-icon" />
                  {nav(item)}
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
