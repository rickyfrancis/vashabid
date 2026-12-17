import type { Messages } from 'next-intl'

/** Long texts that only server components show. */
const serverOnly: readonly string[] = ['Legal', 'LegalNotice', 'Privacy', 'Terms'] satisfies (keyof Messages)[]

/** The messages the browser gets with every page, for its client components. */
export function clientMessages(messages: Messages): Partial<Messages> {
  return Object.fromEntries(Object.entries(messages).filter(([namespace]) => !serverOnly.includes(namespace)))
}
