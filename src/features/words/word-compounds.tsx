'use client'

import { Blocks } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import type { WordType } from './constants'
import { RelatedWord, RelationSection } from './relation-section'
import type { WordDetailCompoundViewModel } from './relations-view-model'

/**
 * The compounds that contain the word (the common ones, or its few most
 * frequent where it has none, #237), linked when list words, grouped
 * by where the word stands in them: at the end (the compound is a kind of the
 * word), at the start, and the rest. Wörter's order within a group.
 */
export function WordCompounds({
  compounds,
  headword,
  wordType,
}: {
  compounds: readonly WordDetailCompoundViewModel[]
  headword: string
  wordType: WordType
}) {
  const t = useTranslations('WordRelations')
  const groupT = useTranslations('WordCompounds')
  if (compounds.length === 0) return null

  const german = (chunks: ReactNode) => <span lang="de">{chunks}</span>
  const end = compounds.filter((compound) => compound.position === 'last')
  const start = compounds.filter((compound) => compound.position === 'first')
  const rest = compounds.filter((compound) => compound.position !== 'last' && compound.position !== 'first')
  const groups = [
    { compounds: end, key: 'end', note: wordType === 'noun' ? groupT('genderNote') : null, title: 'endTitle' },
    { compounds: start, key: 'start', note: null, title: 'startTitle' },
    // "Other" only when another group stands above it.
    { compounds: rest, key: 'rest', note: null, title: end.length + start.length > 0 ? 'otherTitle' : 'allTitle' },
  ] as const

  return (
    <RelationSection icon={Blocks} id="word-compounds-title" title={t('compoundsTitle')}>
      <div className="space-y-6">
        {groups.map((group) =>
          group.compounds.length === 0 ? null : (
            <div key={group.key}>
              <h3
                className="text-base font-semibold text-foreground [overflow-wrap:anywhere]"
                id={`word-compounds-${group.key}`}
              >
                {groupT.rich(group.title, { de: german, word: headword })}
              </h3>
              {group.note ? <p className="mt-1 text-sm leading-6 text-muted">{group.note}</p> : null}
              <ul aria-labelledby={`word-compounds-${group.key}`} className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                {group.compounds.map((compound, index) => (
                  <li className="[overflow-wrap:anywhere]" key={`${compound.lemma}-${compound.wordType}-${index}`}>
                    <RelatedWord slug={compound.slug} word={compound.lemma} />
                    {compound.linking ? (
                      <span className="text-sm text-muted">
                        <span aria-hidden="true"> · </span>
                        {groupT.rich('linking', { letters: german, linking: compound.linking })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </div>
    </RelationSection>
  )
}
