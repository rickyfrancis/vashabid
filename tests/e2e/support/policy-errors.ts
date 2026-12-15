import type { BrowserContext } from '@playwright/test'

/** What the browser's console says when a page wants something its content security or permissions policy forbids. */
const POLICY_ERROR = /Content[ -]Security[ -]Policy|Permissions[ -]Policy|X-Frame-Options/i

/** Collects the policy errors in the console of every page of a context, from now on. */
export function policyErrors(context: BrowserContext): string[] {
  const errors: string[] = []
  context.on('console', (message) => {
    if (POLICY_ERROR.test(message.text())) errors.push(`${message.page()?.url()}: ${message.text()}`)
  })
  return errors
}
