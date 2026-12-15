import type { GenderImage as GenderImagesGlobal, LearnerHook, Media, MemoryHook } from '@payload-types'

import type { Gender } from './gender-scheme'

export type WordId = number | string
export type LearnerId = number | string

/** Who made an image and under which license, with links where there are any. */
export interface ImageCredit {
  attribution: null | string
  licenseName: string
  licenseUrl: null | string
  sourceUrl: null | string
}

export interface HookImage {
  alt: string
  /** Null for Vashabid's own drawings. */
  credit: ImageCredit | null
  height: number
  src: string
  width: number
}

/** A keyword and the scene that joins it to the meaning. */
export interface HookText {
  keyword: string
  scene: null | string
}

/** What a learner wrote for themselves. */
export interface OwnHook extends HookText {
  keepEditorsImage: boolean
}

/** The memory hook a word shows: the learner's own, else the editors'. */
export type MemoryHookView =
  | { bangla: HookText | null; english: HookText | null; image: HookImage | null; kind: 'editors' }
  | (HookText & { image: HookImage | null; kind: 'own' })

export interface GenderImageView {
  bangla: string
  english: string
  gender: Gender
  image: HookImage
}

/** Everything about one word's memory hooks, for one reader. */
export interface WordHooks {
  /** The image the learner could keep with a hook of their own. */
  editorsImage: HookImage | null
  genderImage: GenderImageView | null
  own: null | OwnHook
  shown: MemoryHookView | null
}

/** What decides a word's gender image. */
export interface HookWord {
  gender: 'das' | 'der' | 'die' | null
  id: WordId
  pluralOnly: boolean
  wordType: string
}

type StoredImage = Pick<Media, 'alt' | 'height' | 'source' | 'url' | 'width'>
export type StoredImageField = null | number | StoredImage | undefined

export type StoredEditorsHook = Partial<Pick<MemoryHook, 'bangla' | 'english' | 'review'>> & {
  image?: StoredImageField
  word: WordId
}

export type StoredOwnHook = Partial<Pick<LearnerHook, 'keepEditorsImage' | 'scene'>> & { keyword: string; word: WordId }

export type StoredGenderScheme = Partial<
  Record<Gender, Partial<Pick<GenderImagesGlobal[Gender], 'bangla' | 'english'>> & { image?: StoredImageField }>
>

/** Where memory hooks are kept. A learner's own are read and written as that learner. */
export interface MemoryHooksPort {
  /** The published editors' hooks of these words, as the public sees them, with their images. */
  findEditorsHooks(wordIds: readonly WordId[]): Promise<StoredEditorsHook[]>
  findGenderScheme(): Promise<StoredGenderScheme>
  findOwnHooks(learnerId: LearnerId, wordIds: readonly WordId[]): Promise<StoredOwnHook[]>
  /** The published, active word a page's slug names; null for none. */
  findWordId(slug: string): Promise<null | WordId>
  isInVocabulary(learnerId: LearnerId, wordId: WordId): Promise<boolean>
  removeOwnHook(learnerId: LearnerId, wordId: WordId): Promise<void>
  /** Adds the learner's hook for the word, or changes the one there is. */
  saveOwnHook(learnerId: LearnerId, wordId: WordId, hook: OwnHook): Promise<void>
}
