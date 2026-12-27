/** What a page that is on the learner's screen sends, so that what it worked out without storing is stored (#221). */
export interface OnScreenRequest {
  /** The plan of the day as Today showed it, signed by the server (`sealPlan`); absent when it is all stored. */
  plan?: string
  /** The page read the learner's state: the day's progress snapshot (#40) is kept. */
  snapshot?: boolean
}

export const onScreenAddress = (locale: string): string => `/${locale}/on-screen`
export const isOnScreenAddress = (pathname: string): boolean => /^\/[a-z]{2}\/on-screen$/.test(pathname)
