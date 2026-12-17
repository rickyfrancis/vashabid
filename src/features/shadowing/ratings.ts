/** How a learner found shadowing a sentence (#87); they need not say. Nothing is scheduled by it. */
export const shadowingRatings = ['easy', 'ok', 'hard'] as const
export type ShadowingRating = (typeof shadowingRatings)[number]
