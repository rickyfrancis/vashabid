/**
 * What a site for members only answers a server action without a session (#130). Next.js turns the answer into an error
 * with this message where the page called the action, so the page can keep what it holds and offer signing in.
 */
export const SESSION_ENDED = 'session-ended'

export const isSessionEnded = (error: unknown): boolean => error instanceof Error && error.message === SESSION_ENDED
