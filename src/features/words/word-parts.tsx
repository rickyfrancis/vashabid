'use client'

import { Puzzle } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { RelatedWord, RelationSection } from './relation-section'
import type { WordDetailWordPartViewModel } from './relations-view-model'

/** How the word is built, part by part (die Abfahrt = ab + Fahrt), parts linked when list words. */
export function WordParts({
  headword,
  wordParts,
}: {
  headword: string
  wordParts: readonly WordDetailWordPartViewModel[]
}) {
  const t = useTranslations('WordRelations')
  if (wordParts.length === 0) return null

  return (
    <RelationSection icon={Puzzle} id="word-parts-title" title={t('partsTitle')}>
      <p className="flex flex-wrap items-start gap-x-3 gap-y-2 text-lg">
        <span className="font-display font-semibold text-foreground" lang="de">
          {headword}
        </span>
        <span aria-hidden="true" className="text-muted">
          =
        </span>
        {wordParts.map((part, index) => (
          <span className="flex items-start gap-x-3" key={`${part.form ?? part.lemma}-${index}`}>
            {index > 0 ? (
              <span aria-hidden="true" className="text-muted">
                +
              </span>
            ) : null}
            <span className="flex flex-col">
              <RelatedWord slug={part.slug} word={part.lemma ?? part.form ?? ''} />
              {part.role !== 'part' ? (
                <span className="text-xs text-muted">{t(`roles.${part.role}`)}</span>
              ) : null}
            </span>
          </span>
        ))}
      </p>
    </RelationSection>
  )
}
