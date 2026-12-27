import { cleanText } from './text'

interface ReviewedDocument {
  review?: null | { banglaReviewed?: boolean | null }
}

/** A Bangla text as a learner may be shown it: only once the document's Bangla is reviewed (#43). */
export function reviewedBangla(document: ReviewedDocument, text: null | string | undefined): null | string {
  return document.review?.banglaReviewed === true ? cleanText(text) : null
}

/** A sentence's reviewed Bangla translation, to spread into its view model; nothing where there is none. */
export function banglaTranslationOf(
  document: ReviewedDocument & { bangla?: null | { translation?: null | string } },
): { banglaTranslation?: string } {
  const banglaTranslation = reviewedBangla(document, document.bangla?.translation)
  return banglaTranslation ? { banglaTranslation } : {}
}
