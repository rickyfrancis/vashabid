'use client'

import type { WordType } from './constants'
import type { WordDetailRelationsViewModel } from './relations-view-model'
import { WordCollocations } from './word-collocations'
import { WordCompounds } from './word-compounds'
import { WordFamily } from './word-family'
import { WordFixedPrepositions } from './word-fixed-prepositions'
import { WordParts } from './word-parts'

/**
 * Which words belong together (#25): the fixed prepositions above the
 * collocations, then the word family, the compounds and how the word is
 * built. Each section renders nothing when the word has no data for it.
 */
export function WordRelations({ word }: { word: WordDetailRelationsViewModel & { headword: string; wordType: WordType } }) {
  return (
    <>
      <WordFixedPrepositions fixedPrepositions={word.fixedPrepositions} />
      <WordCollocations collocations={word.collocations} lessCertain={word.collocationsLessCertain} />
      <WordFamily wordFamily={word.wordFamily} />
      <WordCompounds compounds={word.compounds} headword={word.headword} wordType={word.wordType} />
      <WordParts headword={word.headword} wordParts={word.wordParts} />
    </>
  )
}
