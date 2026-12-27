import { isAlwaysFresh } from './always-fresh'

/**
 * When each tab was last fetched ahead. Opening Today builds the day's plan, so this is for the whole tab's life; it is
 * emptied when what was fetched is no longer held: after a write, a sign-in or a sign-out.
 */
export const fetchedAhead = new Map<string, number>()

/**
 * Whether the frame fetches the page at this address ahead of a tap. Shadowing is loaded as a page of its own
 * (`FrameLink`). A page that is always fresh is not: its copy would never be shown, and rendering it may write (#216).
 * Every other page it names is rendered without writing anything (#221).
 */
export const isFetchedAhead = (href: string): boolean => href !== '' && href !== '/shadowing' && !isAlwaysFresh(href)
