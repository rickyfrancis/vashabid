'use client'

import { ExternalLink, Telescope } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { OutsideLinkGroup } from './fill'

/**
 * A word's outside links (#28) under "Look further": dictionaries, corpora,
 * video, translation and pronunciation sites, grouped by kind, each with its
 * note and license note. They open in a new tab.
 */
export function WordOutsideLinks({ groups }: { groups: readonly OutsideLinkGroup[] }) {
  const t = useTranslations('OutsideLinks')
  if (groups.length === 0) return null

  return (
    <section aria-labelledby="word-outside-links-title" data-testid="word-outside-links">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
          <Telescope aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('eyebrow')}</p>
          <h2
            className="font-display text-3xl font-semibold tracking-tight text-foreground"
            id="word-outside-links-title"
          >
            {t('title')}
          </h2>
        </div>
      </div>
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        {groups.map((group) => (
          <div key={group.kind}>
            <h3
              className="text-xs font-bold uppercase tracking-[0.16em] text-muted"
              id={`word-outside-links-${group.kind}`}
            >
              {t(`kinds.${group.kind}`)}
            </h3>
            <ul aria-labelledby={`word-outside-links-${group.kind}`} className="mt-3 grid gap-3">
              {group.links.map((link) => (
                <li className="rounded-2xl border border-border bg-surface p-4" key={`${link.name}-${link.url}`}>
                  <a
                    className="inline-flex items-center gap-1.5 rounded-md font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    href={link.url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {link.name}
                    <ExternalLink aria-hidden="true" size={14} />
                    <span className="sr-only"> ({t('opensInNewTab')})</span>
                  </a>
                  {link.note ? <p className="mt-1 text-sm leading-6 text-muted">{link.note}</p> : null}
                  {link.licenseNote ? (
                    <p className="mt-2 text-xs text-muted">{t('license', { license: link.licenseNote })}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
