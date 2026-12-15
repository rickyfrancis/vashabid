import { cleanText } from '@/lib/content'
import { defaultGenderScheme, genderOfArticle } from './gender-scheme'
import type {
  GenderImageView,
  HookImage,
  HookText,
  HookWord,
  MemoryHookView,
  OwnHook,
  StoredEditorsHook,
  StoredGenderScheme,
  StoredImageField,
  StoredOwnHook,
} from './types'

/** The size of Vashabid's own gender drawings. */
const DRAWING = { height: 240, width: 320 }

/** A link to a web page; null for anything else an editor may have typed. */
function webLink(value: null | string | undefined): null | string {
  const text = cleanText(value)
  if (!text) return null
  try {
    return ['http:', 'https:'].includes(new URL(text).protocol) ? text : null
  } catch {
    return null
  }
}

/** An uploaded image with its credit. One without a license name is not shown, whatever refers to it. */
export function toHookImage(image: StoredImageField): HookImage | null {
  if (!image || typeof image !== 'object' || !image.url) return null
  const licenseName = cleanText(image.source?.licenseName)
  if (!licenseName) return null
  return {
    alt: image.alt,
    credit: {
      attribution: cleanText(image.source?.attribution),
      licenseName,
      licenseUrl: webLink(image.source?.licenseUrl),
      sourceUrl: webLink(image.source?.sourceUrl),
    },
    height: image.height ?? DRAWING.height,
    src: image.url,
    width: image.width ?? DRAWING.width,
  }
}

function toHookText(stored: { keyword?: null | string; scene?: null | string } | null | undefined): HookText | null {
  const keyword = cleanText(stored?.keyword)
  return keyword ? { keyword, scene: cleanText(stored?.scene) } : null
}

export function toOwnHook(stored: StoredOwnHook | undefined): null | OwnHook {
  const text = toHookText(stored)
  return text && stored ? { ...text, keepEditorsImage: stored.keepEditorsImage === true } : null
}

/**
 * The hook a word shows: the learner's own, with the editors' image when they
 * keep it; else the editors', its Bangla only once marked reviewed. Null when
 * there is nothing to show in any language.
 */
export function toMemoryHookView(own: null | OwnHook, editors: StoredEditorsHook | undefined): MemoryHookView | null {
  const image = toHookImage(editors?.image)
  if (own) {
    return { image: own.keepEditorsImage ? image : null, keyword: own.keyword, kind: 'own', scene: own.scene }
  }
  const english = toHookText(editors?.english)
  const bangla = editors?.review?.banglaReviewed === true ? toHookText(editors.bangla) : null
  return english || bangla ? { bangla, english, image, kind: 'editors' } : null
}

/** Whether the word has a gender image at all: a noun with one gender and a singular. */
export function hasGenderImage(word: HookWord): word is HookWord & { gender: 'das' | 'der' | 'die' } {
  return word.wordType === 'noun' && word.gender !== null && !word.pluralOnly
}

/** A noun's gender image from the editors' scheme; whatever they left empty is as it was by default. */
export function toGenderImageView(word: HookWord, scheme: StoredGenderScheme): GenderImageView | null {
  if (!hasGenderImage(word)) return null
  const gender = genderOfArticle[word.gender]
  const { bangla, drawing, english } = defaultGenderScheme[gender]
  const stored = scheme[gender]
  return {
    bangla: cleanText(stored?.bangla) ?? bangla,
    english: cleanText(stored?.english) ?? english,
    gender,
    // The description next to the drawing says what it shows.
    image: toHookImage(stored?.image) ?? { ...DRAWING, alt: '', credit: null, src: drawing },
  }
}
