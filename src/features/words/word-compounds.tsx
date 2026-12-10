'use client'

import { Blocks } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { RelatedWord, RelationSection } from './relation-section'
import type { WordDetailCompoundViewModel } from './relations-view-model'

/** The common compounds that contain the word, linked when list words. */
export function WordCompounds({ compounds }: { compounds: readonly WordDetailCompoundViewModel[] }) {
  const t = useTranslations('WordRelations')
  if (compounds.length === 0) return null

  return (
    <RelationSection icon={Blocks} id="word-compounds-title" title={t('compoundsTitle')}>
      <ul aria-label={t('compoundsTitle')} className="flex flex-wrap gap-x-4 gap-y-2">
        {compounds.map((compound) => (
          <li key={`${compound.lemma}-${compound.wordType}`}>
            <RelatedWord slug={compound.slug} word={compound.lemma} />
          </li>
        ))}
      </ul>
    </RelationSection>
  )
}
