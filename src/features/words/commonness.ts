import type { Word } from '@payload-types'

/** How common a word is, from rare to very common. */
export const commonnessLevels = ['rare', 'less-common', 'common', 'very-common'] as const
export type Commonness = (typeof commonnessLevels)[number]

export interface UsedInViewModel {
  /** In film and TV subtitles. */
  spoken: Commonness
  /** In the news. */
  written: Commonness
}

/** Each level is ten times as frequent as the one before, in uses per million words. */
function commonnessOf(perMillion: number): Commonness {
  if (perMillion >= 100) return 'very-common'
  if (perMillion >= 10) return 'common'
  return perMillion >= 1 ? 'less-common' : 'rare'
}

/** How common a word is in speech and in writing (#272); null without both measured figures. */
export function toUsedIn(
  measures: null | Pick<NonNullable<Word['measures']>, 'spokenPerMillion' | 'writtenPerMillion'> | undefined,
): null | UsedInViewModel {
  const { spokenPerMillion, writtenPerMillion } = measures ?? {}
  if (typeof spokenPerMillion !== 'number' || typeof writtenPerMillion !== 'number') return null
  return { spoken: commonnessOf(spokenPerMillion), written: commonnessOf(writtenPerMillion) }
}
