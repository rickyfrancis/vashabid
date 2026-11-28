import type { Metadata } from 'next'

import type { Locale } from '@/features/i18n/types'
import type { WordDetailPageViewModel } from './types'

type MetadataTranslation = (
  key: 'metadataDescription' | 'metadataDescriptionWithoutMeaning' | 'metadataTitle',
  values: { meaning?: string; word: string },
) => string

export function createWordDetailMetadata(
  word: WordDetailPageViewModel,
  locale: Locale,
  translate: MetadataTranslation,
): Metadata {
  const meaning: string | undefined =
    locale === 'bn'
      ? (word.support.bangla?.meanings[0] ?? word.support.english.meanings[0])
      : word.support.english.meanings[0]
  const name = word.article ? `${word.article} ${word.headword}` : word.headword
  const values = { meaning, word: name }

  return {
    // An imported word may have no meaning yet (das Okay).
    description: meaning
      ? translate('metadataDescription', values)
      : translate('metadataDescriptionWithoutMeaning', { word: name }),
    title: translate('metadataTitle', values),
  }
}
