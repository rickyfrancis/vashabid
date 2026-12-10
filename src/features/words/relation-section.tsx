'use client'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Link } from '@/features/i18n/navigation'

/** The heading and frame every word relation section (#25) shares. */
export function RelationSection({
  children,
  icon: Icon,
  id,
  title,
}: {
  children: ReactNode
  icon: LucideIcon
  id: string
  title: string
}) {
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
          <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <h2 className="font-display text-3xl font-semibold tracking-tight text-foreground" id={id}>
          {title}
        </h2>
      </div>
      <div className="mt-6">{children}</div>
    </section>
  )
}

/** A related German word: a link to its page when it is a list word, plain otherwise. */
export function RelatedWord({ className, slug, word }: { className?: string; slug: null | string; word: string }) {
  return slug ? (
    <Link
      className={
        className ??
        'font-semibold text-brand-800 underline underline-offset-4 hover:text-brand-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-brand-200'
      }
      href={`/words/${slug}`}
      lang="de"
    >
      {word}
    </Link>
  ) : (
    <span className="font-semibold text-foreground" lang="de">
      {word}
    </span>
  )
}

/** A German example sentence with its English, as the relation sections show it. */
export function RelationExample({
  englishTranslation,
  germanSentence,
}: {
  englishTranslation: null | string
  germanSentence: string
}) {
  return (
    <div className="mt-2 border-l-2 border-accent-200 pl-3 dark:border-accent-800">
      <p className="text-sm leading-6 text-foreground" lang="de">
        {germanSentence}
      </p>
      {englishTranslation ? (
        <p className="text-sm leading-6 text-muted" lang="en">
          {englishTranslation}
        </p>
      ) : null}
    </div>
  )
}
