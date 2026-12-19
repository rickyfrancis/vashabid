import { useTranslations } from 'next-intl'

import { buttonClass } from '@/components/ds'
import { SignupLink } from '@/features/auth/signup-link'
import { Link } from '@/features/i18n/navigation'
import { SupportSnippet } from '@/features/words/support-snippet'
import type { HomePageViewModel } from './types'

/** The public start page in the new design (#172): the same content as today's, in the new look. */
export function PublicStartContent({ home }: { home: HomePageViewModel }) {
  const t = useTranslations('Home')
  const start = useTranslations('Frame.start')
  const words = [...(home.featuredWord ? [home.featuredWord] : []), ...home.beginnerWords]

  return (
    <div className="ds-page ds-start">
      <section className="ds-start-hero">
        <p className="ds-t-meta">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p className="ds-hero-text">{t('description')}</p>
        <div className="ds-start-actions">
          <Link className={buttonClass()} href="/login">{start('signIn')}</Link>
          <SignupLink className={buttonClass({ variant: 'secondary' })}>{start('signUp')}</SignupLink>
          <Link className={buttonClass({ variant: 'secondary' })} href="/words">{start('browse')}</Link>
        </div>
        <form action="search" aria-label={t('searchTitle')} method="get" role="search">
          <label className="ds-t-meta" htmlFor="start-search">{t('searchLabel')}</label>
          <div className="ds-start-actions">
            <input className="ds-input" id="start-search" name="q" placeholder={t('searchPlaceholder')} type="search" />
            <button className={buttonClass({ variant: 'secondary' })} type="submit">{t('searchAction')}</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="start-words">
        <h2 className="ds-t-section" id="start-words">{t('beginnerTitle')}</h2>
        {words.length > 0 ? (
          <ul className="ds-start-words" data-testid="beginner-word-grid">
            {words.map((word) => (
              <li className="ds-word-card" data-testid={`word-card-${word.slug}`} key={word.slug}>
                <Link href={`/words/${word.slug}`} lang="de">{word.headword}</Link>
                <SupportSnippet support={word.support} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="ds-t-meta">{t('emptyWordsDescription')}</p>
        )}
      </section>

      {home.topics.length > 0 ? (
        <section aria-labelledby="start-topics">
          <h2 className="ds-t-section" id="start-topics">{t('topicsTitle')}</h2>
          <ul className="ds-start-words">
            {home.topics.map((topic) => (
              <li className="ds-word-card" key={topic.slug}>
                <span lang="de">{topic.name}</span>
                <SupportSnippet support={topic.description} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
