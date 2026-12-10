'use client'

import { Network } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { RelatedWord, RelationSection } from './relation-section'
import type { WordDetailFamilyMemberViewModel } from './relations-view-model'

/** The members of the word's family Wörter shows, each with its relation, linked when a list word. */
export function WordFamily({ wordFamily }: { wordFamily: readonly WordDetailFamilyMemberViewModel[] }) {
  const t = useTranslations('WordRelations')
  if (wordFamily.length === 0) return null

  return (
    <RelationSection icon={Network} id="word-family-title" title={t('familyTitle')}>
      <ul aria-label={t('familyTitle')} className="grid gap-2 sm:grid-cols-2">
        {wordFamily.map((member) => (
          <li
            className="flex flex-wrap items-baseline gap-x-2 rounded-xl border border-border px-4 py-3"
            key={`${member.lemma}-${member.wordType}`}
          >
            <RelatedWord slug={member.slug} word={member.lemma} />
            <span className="text-xs text-muted">{t(`relations.${member.relation}`)}</span>
            {member.via ? (
              <span className="text-xs italic text-muted">{t('via', { word: member.via })}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </RelationSection>
  )
}
