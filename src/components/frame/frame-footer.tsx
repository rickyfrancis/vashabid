import { useTranslations } from 'next-intl'

import { Link } from '@/features/i18n/navigation'
import { FrameLanguage } from './frame-language'

const aboutLinks = [
  { href: '/sources', name: 'sources' },
  { href: '/privacy', name: 'privacy' },
  { href: '/legal-notice', name: 'legalNotice' },
  { href: '/terms', name: 'terms' },
] as const

/** The legal links and the language, in the new design. */
export function FrameFooter() {
  const shell = useTranslations('Shell')
  return (
    <footer className="ds-footer" data-testid="site-footer">
      <nav aria-label={shell('about')}>
        <ul>
          {aboutLinks.map(({ href, name }) => (
            <li key={href}>
              <Link href={href}>{shell(name)}</Link>
            </li>
          ))}
        </ul>
      </nav>
      <FrameLanguage name="footer-language" />
    </footer>
  )
}
