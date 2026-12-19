import { ArrowRight } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'

import { Badge, Card, buttonClass } from '@/components/ds'
import { SignupLink, WhenSignupOpen } from '@/features/auth/signup-link'
import { Link } from '@/features/i18n/navigation'
import { SupportSnippet } from '@/features/words/support-snippet'
import type { HomePageViewModel } from './types'

/** The public start page in the new design (#172): everything today's start page shows, in the new look. */
export function PublicStartContent({ home }: { home: HomePageViewModel }) {
  const locale = useLocale()
  const t = useTranslations('Home')
  const wordType = useTranslations('WordTypes')
  const start = useTranslations('Frame.start')
  const featured = home.featuredWord
  const next = [
    { action: t('grammarAction'), description: t('grammarDescription'), href: '/grammar', title: t('grammarTitle') },
    { action: t('scenariosAction'), description: t('scenariosDescription'), href: '/scenarios', title: t('scenariosTitle') },
  ]

  return (
    <div className="ds-page ds-start">
      <section className="ds-start-hero">
        <p className="ds-t-meta">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p className="ds-hero-text">{t('description')}</p>
        <div className="ds-start-actions">
          <Link className={buttonClass()} href="/login">{start('signIn')}</Link>
          <WhenSignupOpen>
            <SignupLink className={buttonClass({ variant: 'secondary' })}>{start('signUp')}</SignupLink>
          </WhenSignupOpen>
          <Link className={buttonClass({ variant: 'secondary' })} href="/words">{start('browse')}</Link>
        </div>
      </section>

      <Card className="ds-start-search">
        <h2 className="ds-t-section">{t('searchTitle')}</h2>
        <form action={`/${locale}/search`} aria-describedby="start-search-note" method="get" role="search">
          <label className="ds-t-meta" htmlFor="start-search">{t('searchLabel')}</label>
          <div className="ds-start-actions">
            <input className="ds-input" id="start-search" name="q" placeholder={t('searchPlaceholder')} type="search" />
            <button className={buttonClass({ variant: 'secondary' })} type="submit">{t('searchAction')}</button>
          </div>
          <p className="ds-t-meta" id="start-search-note">{t('searchDescription')}</p>
        </form>
      </Card>

      <section aria-labelledby="start-featured">
        <h2 className="ds-t-section" id="start-featured">{t('featuredTitle')}</h2>
        {featured ? (
          <Card className="ds-start-featured" data-testid={`featured-word-${featured.slug}`}>
            <div className="ds-start-badges">
              <Badge tone="info">{t('newestBadge')}</Badge>
              <Badge>{featured.cefrLevel}</Badge>
              <Badge>{wordType(featured.wordType)}</Badge>
            </div>
            <h3 className="ds-t-display" lang="de">{featured.headword}</h3>
            <SupportSnippet support={featured.support} />
            <div>
              <Link className={buttonClass()} href={`/words/${featured.slug}`}>
                {t('openWord')}
                <ArrowRight aria-hidden="true" className="ds-icon" />
              </Link>
            </div>
          </Card>
        ) : (
          <p className="ds-t-meta">{t('emptyWordsDescription')}</p>
        )}
      </section>

      <section aria-labelledby="start-words">
        <h2 className="ds-t-section" id="start-words">{t('beginnerTitle')}</h2>
        <p className="ds-t-meta">{t('beginnerDescription')}</p>
        {home.beginnerWords.length > 0 ? (
          <ul className="ds-start-words" data-testid="beginner-word-grid">
            {home.beginnerWords.map((word) => (
              <li className="ds-word-card" data-testid={`word-card-${word.slug}`} key={word.slug}>
                <span className="ds-start-badges">
                  <Badge>{word.cefrLevel}</Badge>
                  <Badge>{wordType(word.wordType)}</Badge>
                </span>
                <h3><Link href={`/words/${word.slug}`} lang="de">{word.headword}</Link></h3>
                <SupportSnippet support={word.support} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="ds-t-meta">{t('emptyWordsDescription')}</p>
        )}
      </section>

      <section aria-labelledby="start-topics">
        <h2 className="ds-t-section" id="start-topics">{t('topicsTitle')}</h2>
        <p className="ds-t-meta">{t('topicsDescription')}</p>
        {home.topics.length > 0 ? (
          <ul className="ds-start-words">
            {home.topics.map((topic) => (
              <li className="ds-word-card" key={topic.slug}>
                <h3 lang="de">{topic.name}</h3>
                <SupportSnippet support={topic.description} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="ds-t-meta">{t('emptyTopicsDescription')}</p>
        )}
      </section>

      <section aria-labelledby="start-next">
        <h2 className="ds-t-section" id="start-next">{t('nextTitle')}</h2>
        <ul className="ds-start-words">
          {next.map(({ action, description, href, title }) => (
            <li className="ds-word-card" key={href}>
              <h3><Link href={href}>{title}</Link></h3>
              <p>{description}</p>
              <p aria-hidden="true" className="ds-t-meta">{action}</p>
            </li>
          ))}
        </ul>
        <p className="ds-t-meta">{t('roadmapNote')}</p>
      </section>
    </div>
  )
}
