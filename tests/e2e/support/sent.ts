import type { Page } from '@playwright/test'

/**
 * Keeps the text of the server's first answer to a POST on this path, as the
 * browser gets it. It is read on its way: of a response that has arrived, the
 * browser may have dropped the body by the time a test reads it. Call it
 * before the click that sends the request; the function it gives returns the
 * text, or an empty one while there is no answer yet.
 */
export async function keepFirstAnswer(page: Page, path: string): Promise<() => string> {
  let asked = false
  let text = ''
  await page.route(`**${path}`, async (route) => {
    if (asked || route.request().method() !== 'POST') return route.fallback()
    asked = true
    const response = await route.fetch()
    text = await response.text()
    await route.fulfill({ body: text, response })
  })
  return () => text
}
