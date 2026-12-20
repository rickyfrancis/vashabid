import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/** What the specs of the player in the new design share (#178): accounts, copies of the example tasks, and the checks. */
export const password = 'a-long-enough-password'
export const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const

export async function asAdmin<T>(browser: Browser, base: () => string, work: (request: APIRequestContext) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ baseURL: base() })
  try {
    const signedIn = await context.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    expect(signedIn.ok()).toBe(true)
    return await work(context.request)
  } finally {
    await context.close()
  }
}

export async function copyOf(request: APIRequestContext, key: string, pool = 'practice'): Promise<number> {
  const [doc] = (await (await request.get(`/api/exam-tasks?depth=0&where[importKey][equals]=${key}`)).json()).docs
  expect(doc, `${key} is seeded`).toBeTruthy()
  const task = JSON.parse(JSON.stringify(doc), (name, value) => (['createdAt', 'id', 'importKey', 'updatedAt'].includes(name) ? undefined : value))
  const copy = await request.post('/api/exam-tasks', { data: { ...task, _status: 'published', pool } })
  expect(copy.status(), await copy.text()).toBe(201)
  return (await copy.json()).doc.id as number
}

/** The accounts made by `signedIn`, for the spec to delete. */
export const accounts: number[] = []

/** An account of its own, signed in: a theme it chooses changes nobody else's. */
export async function signedIn(browser: Browser, base: () => string, role: 'admin' | 'learner', options: { serviceWorkers?: 'block' } = {}): Promise<Page> {
  const email = `player-${role}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, base, async (request) => {
    const user = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Player learner', email, features: ['ai', 'exam'], password, role, supportMode: 'en', uiLocale: 'en' },
    })
    expect(user.status(), await user.text()).toBe(201)
    accounts.push((await user.json()).doc.id)
  })
  const context = await browser.newContext({ ...options, baseURL: base(), reducedMotion: 'reduce', viewport: { height: 956, width: 440 } })
  expect((await context.request.post('/api/users/login', { data: { email, password } })).ok()).toBe(true)
  const page = await context.newPage()
  await page.addInitScript(() => {
    ;(window as unknown as { shift: number }).shift = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as Array<{ hadRecentInput: boolean; value: number }>) {
        if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value
      }
    }).observe({ buffered: true, type: 'layout-shift' })
  })
  return page
}

export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
export const shift = (page: Page) => page.evaluate(() => (window as unknown as { shift: number }).shift)

/** The same address opened as a page of its own: what is on it does not move as it loads. */
export async function expectStillOnLoad(page: Page) {
  const url = page.url()
  await page.goto('about:blank')
  await page.goto(url)
  await expect(page.locator('[data-player]')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(await shift(page)).toBeLessThan(0.05)
}

/** The page as it is, in every theme and mode at the three widths: no violation. The look is only attributes. */
export async function accessibleEverywhere(page: Page) {
  const found: string[] = []
  for (const [width, height] of [[440, 956], [1536, 864], [2048, 1152]]) {
    await page.setViewportSize({ height, width })
    for (const theme of themes) {
      for (const mode of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: mode as 'dark' | 'light', reducedMotion: 'reduce' })
        await look(page, theme, mode)
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
        for (const violation of violations) found.push(`${theme} ${mode} ${width}: ${violation.id} ${violation.nodes.map(({ any, target }) => `${target.join(' ')} [${any[0]?.message ?? ''}]`).slice(0, 3).join(', ')}`)
      }
    }
  }
  expect(found).toEqual([])
  await page.setViewportSize({ height: 956, width: 440 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await look(page, 'coded', 'light')
}

export async function look(page: Page, theme: string, mode: string) {
  await page.evaluate(async ([theme, mode]) => {
    // No colour fades from the look before: what is checked is the look itself.
    const still = new CSSStyleSheet()
    still.replaceSync('*, *::before, *::after { transition: none !important; animation: none !important }')
    document.adoptedStyleSheets = [still]
    Object.assign(document.documentElement.dataset, { dialogStyle: theme === 'native' ? 'alert' : 'card', mode, theme })
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, [theme, mode])
}
