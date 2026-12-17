/** The three recordings, in order (#133). */
export const voiceSampleSteps = ['read-aloud', 'introduction', 'weekend'] as const
export type VoiceSampleStep = (typeof voiceSampleSteps)[number]

/** Recording stops by itself then. */
export const MAX_SAMPLE_SECONDS = 120
/** The server allows a little more: a browser stops a moment late, and rounds. */
export const SECONDS_OF_GRACE = 5
/** 10 MB: also the most Next.js lets through the proxy. */
export const MAX_SAMPLE_BYTES = 10 * 1024 * 1024
/** A sample is deleted this many days after sending. */
export const SAMPLE_DAYS = 30
