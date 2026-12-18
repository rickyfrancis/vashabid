/** How many photos a letter may have: the pages of a letter of about 80 words, and one more. */
export const MAX_PHOTOS = 3
/** As a phone sends it. Next.js cuts a body above 10 MB. */
export const MAX_PHOTO_BYTES = 10_000_000
/** How long a photo is kept at most, if the letter is not handed in before. */
export const PHOTO_DAYS = 7
export const PHOTO_MS = PHOTO_DAYS * 24 * 60 * 60 * 1000
