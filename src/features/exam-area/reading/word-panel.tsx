'use client'

import { ExternalLink, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { Button } from '@/components/ui'
import { Link } from '@/features/i18n/navigation'
import { SupportSnippet } from '@/features/words/support-snippet'
import { askServer } from '../item-tasks/ask-server'
import type { TappedWord } from './types'
import { examPath } from '@/features/exams/paths'

/**
 * The meaning of a tapped word, under the thumb. The text stays where it is. The focus comes here, as the panel stands far
 * from the word in the page; Escape closes it from anywhere.
 */
export function WordPanel({ onClose, slug }: { onClose: () => void; slug: string }) {
  const t = useTranslations('ExamReading')
  const [word, setWord] = useState<'failed' | 'loading' | TappedWord>('loading')

  const locale = useLocale()
  const panel = useRef<HTMLElement>(null)
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
  })

  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const gone = new AbortController()
    askServer<null | TappedWord>(`/${locale}${examPath('dtz-b1', 'practise', 'reading', 'words', encodeURIComponent(slug))}`, {}, gone.signal).then(
      (found) => setWord(found && 'headword' in found ? found : 'failed'),
      () => gone.signal.aborted || setWord('failed'),
    )
    return () => gone.abort()
  }, [locale, slug])

  return (
    <section
      aria-label={t('meaning')}
      className="fixed inset-x-2 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg rounded-2xl border border-border-strong bg-surface p-4 shadow-lg focus:outline-none sm:bottom-4"
      ref={panel}
      tabIndex={-1}
    >
      <div className="flex items-start justify-between gap-3">
        <div aria-live="polite" className="min-w-0">
          {word === 'loading' ? <p>{t('meaningLoading')}</p> : null}
          {word === 'failed' ? <p className="text-error dark:text-accent-300">{t('meaningFailed')}</p> : null}
          {typeof word === 'object' ? (
            <>
              <p className="text-lg font-semibold text-foreground" lang="de">{word.article ? `${word.article} ` : ''}{word.headword}</p>
              <SupportSnippet support={word.support} />
              <Link
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-800 underline underline-offset-4 dark:text-brand-200"
                href={`/words/${word.slug}`}
                rel="noopener"
                target="_blank"
              >
                {t('wordPage')}
                <ExternalLink aria-hidden="true" size={14} />
                <span className="sr-only"> ({t('opensInNewTab')})</span>
              </Link>
            </>
          ) : null}
        </div>
        <Button aria-label={t('close')} className="shrink-0 px-3!" onClick={onClose} variant="ghost">
          <X aria-hidden="true" size={18} />
        </Button>
      </div>
    </section>
  )
}
