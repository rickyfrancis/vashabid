/**
 * What one API request may read, and how many requests a visitor may send. The numbers, all in one place.
 *
 * They hold for requests over HTTP only: the import, the seed and the site's own pages read through the Local API.
 */

/** The largest page the admin's lists offer. Bigger pages make a request slower and its answer larger. */
export const MAX_PAGE_SIZE = 100

/** How many levels of related documents an answer holds: what Payload gives a request that does not ask. */
export const MAX_DEPTH = 2

/**
 * How many API requests one client may send within the window. Far more than signing in to the admin takes; a signed-in
 * editor or admin is not counted. `API_RATE_LIMIT` and `API_RATE_LIMIT_WINDOW_MS` set other numbers.
 */
export const API_RATE_LIMIT = 120
export const API_RATE_LIMIT_WINDOW_MS = 60 * 1000
