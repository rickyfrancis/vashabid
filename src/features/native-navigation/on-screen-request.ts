/** What a page that is on the learner's screen sends, so that what it worked out without storing is stored (#221). */
export interface OnScreenRequest {
  /** The plan of the day as Today showed it, signed by the server (`sealPlan`); absent when it is all stored. */
  plan?: string
  /** The page read the learner's state: the day's progress snapshot (#40) is kept. */
  snapshot?: boolean
}

export const onScreenAddress = (locale: string): string => `/${locale}/on-screen`
export const isOnScreenAddress = (pathname: string): boolean => /^\/[a-z]{2}\/on-screen$/.test(pathname)

/**
 * How long a page shown from the router's cache waits for its request before it is rendered anew. The request stores the
 * plan first, so what is still open after this is the rest.
 */
export const ON_SCREEN_WAIT_MS = 3000
