import { ArrowRight, Flame } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Card, ListGroup, ListRow, buttonClass } from '@/components/ds'
import { navIcons } from '@/components/frame/nav-icons'
import { Link } from '@/features/i18n/navigation'
import type { PersonalHome } from './personal-home'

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
  const next = home.continue

  return (
    <div className="ds-home">
      <header>
        <h1 className="ds-t-display">{t('title', { name })}</h1>
        <p className="ds-t-meta">{t('subtitle')}</p>
      </header>

      <section aria-labelledby="home-continue">
        <Card className="ds-home-hero">
          <h2 id="home-continue">{t('continueTitle')}</h2>
          <p className="ds-hero-text">
            {next.kind === 'review'
              ? t('continueReview', { count: next.count })
              : next.kind === 'new'
                ? t('continueNew', { count: next.count })
                : t('continueNone')}
          </p>
          <div>
            <Link className={buttonClass()} href={next.kind === 'browse' ? '/batches' : '/review'}>
              {next.kind === 'browse' ? t('continueBrowse') : t('continueAction')}
              <ArrowRight aria-hidden="true" className="ds-icon" />
            </Link>
          </div>
        </Card>
      </section>

      <section aria-labelledby="home-today">
        <Card className="ds-home-hero">
          <h2 id="home-today">{t('todayTitle')}</h2>
          <div className="ds-home-figures">
            <p className="ds-home-figure">
              <strong>{home.today.due}</strong>
              <span className="ds-t-meta">{t('due')}</span>
            </p>
            <p className="ds-home-figure">
              <strong>{home.today.new}</strong>
              <span className="ds-t-meta">{t('newWords')}</span>
            </p>
          </div>
          {home.today.done ? <p className="ds-t-meta">{t('allDone')}</p> : null}
        </Card>
      </section>

      <section aria-labelledby="home-activity">
        <h2 className="ds-t-section" id="home-activity">{t('activityTitle')}</h2>
        {home.activity.last7 === 0 && home.activity.streak === 0 ? (
          <p className="ds-t-meta">{t('noActivity')}</p>
        ) : (
          <ListGroup>
            <ListRow leading={<Flame aria-hidden="true" className="ds-icon" />} title={t('streak', { count: home.activity.streak })} />
            <ListRow title={t('last7', { count: home.activity.last7 })} />
          </ListGroup>
        )}
      </section>

      <section aria-label={t('sectionsTitle')} className="ds-home-links-section">
        <ul className="ds-home-links">
          {sections.map(({ href, name: item }) => {
            const Icon = navIcons[item]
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
