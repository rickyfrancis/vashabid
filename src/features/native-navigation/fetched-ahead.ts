/**
 * When each tab was last fetched ahead. Opening Today builds the day's plan, so this is for the whole tab's life; it is
 * emptied when what was fetched is no longer held: after a write, a sign-in or a sign-out.
 */
export const fetchedAhead = new Map<string, number>()
