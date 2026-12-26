import { expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { grants } from './grants'

/** What the specs of the player in the new design share (#177, #178): accounts, copies of the example tasks, and the checks. */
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
export async function signedIn(browser: Browser, base: () => string, role: 'admin' | 'learner', { features = ['ai', 'dtz-b1', 'lid'], ...options }: { features?: string[]; hasTouch?: boolean; serviceWorkers?: 'block'; viewport?: { height: number; width: number } } = {}): Promise<Page> {
  const email = `player-${role}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await asAdmin(browser, base, async (request) => {
    const user = await request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Player learner', email, ...grants(features), password, role, supportMode: 'en', uiLocale: 'en' },
    })
    expect(user.status(), await user.text()).toBe(201)
    accounts.push((await user.json()).doc.id)
  })
  const context = await browser.newContext({ baseURL: base(), reducedMotion: 'reduce', viewport: { height: 956, width: 440 }, ...options })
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

export const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations

/** How it looks, per theme: on a phone in the light, on a laptop in the dark. */
export async function looksPerTheme(page: Page, name: string, mask: Locator[] = []) {
  for (const theme of themes) {
    await look(page, theme, 'light')
    await expect(page).toHaveScreenshot(`${name}-${theme}-440.png`, { mask, maxDiffPixelRatio: 0.01 })
    await page.setViewportSize({ height: 864, width: 1536 })
    await look(page, theme, 'dark')
    await expect(page).toHaveScreenshot(`${name}-${theme}-1536.png`, { mask, maxDiffPixelRatio: 0.01 })
    await page.setViewportSize({ height: 956, width: 440 })
  }
  await look(page, 'coded', 'light')
}

/** The Bangla page of the same attempt: no violation, and nothing wider than a small phone. */
export async function inBangla(page: Page) {
  const url = page.url()
  await page.goto(url.replace('/en/', '/bn/'))
  await expect(page.locator('[data-player]')).toBeVisible()
  await page.setViewportSize({ height: 740, width: 360 })
  expect(await axe(page)).toEqual([])
  expect(await overflow(page)).toBe(0)
  await page.setViewportSize({ height: 956, width: 440 })
  await page.goto(url)
}

/** Nothing wider than the small phone and no violation, in every theme and mode. */
export async function fine(page: Page, state: string) {
  for (const theme of themes) {
    for (const mode of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' })
      await look(page, theme, mode)
      // What lies half under the bar that sticks is a matter of scrolling, so it lets go for the size of targets.
      await page.evaluate(() => document.adoptedStyleSheets[0].insertRule('.ds-tabbar, .ds-topbar, .ds-public-header, nav.sticky, header.sticky { position: static !important }'))
      expect(await overflow(page), `${state} ${theme} ${mode}: wider than the screen`).toBe(0)
      expect((await axe(page)).map(({ id, nodes }) => `${id} ${nodes.map(({ any, target }) => `${target.join(' ')} [${any[0]?.message ?? ''} ${any[0]?.relatedNodes?.map((node) => node.html).join(' ').slice(0, 200)}]`).slice(0, 2).join(', ')}`), `${state} ${theme} ${mode}`).toEqual([])
    }
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await look(page, 'coded', 'light')
}


/** What a colour token comes to on this page, in the form computed styles have. */
export const tokenColour = (page: Page, token: string) =>
  page.evaluate((token) => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = `var(--color-${token})`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  }, token)

/** The comma after a phrase stands on the line where the phrase's last letter does. */
export async function commaStays(phrase: Locator, state: string) {
  const [last, comma] = await phrase.evaluate((element) => {
    const walk = (node: Node): Text[] => (node instanceof Text ? [node] : [...node.childNodes].flatMap(walk))
    const texts = walk(element.closest('p, .study-text, .study-mode-sentence')!)
    const all = texts.map((text) => text.data).join('')
    // The first comma after the phrase's own words (a screen reader's hint inside a variant has commas of its own).
    const inside = walk(element).filter((text) => !text.parentElement!.closest('.ds-sr-only'))
    const end = inside[inside.length - 1]
    let after = texts.indexOf(end) + 1
    while (element.contains(texts[after])) after++
    const next = texts[after]
    if (!next?.data.startsWith(',')) throw new Error(`No comma after the phrase in: ${all}`)
    return [[end, end.length - 1], [next, 0]].map(([text, at]) => {
      const range = document.createRange()
      range.setStart(text as Text, at as number)
      range.setEnd(text as Text, (at as number) + 1)
      const rects = range.getClientRects()
      return rects[rects.length - 1].bottom
    })
  })
  expect(Math.abs(comma - last), `${state}: the comma left the phrase's line`).toBeLessThan(8)
}

/**
 * Chooses the federal state on the overview of "Leben in Deutschland" (#216): in the new design it is in the exam's
 * settings sheet, which is closed again; on the older page it stands on the page.
 */
export async function chooseState(page: Page, state = 'Bayern') {
  const opener = page.getByRole('button', { name: 'Test date and federal state' })
  // One of the two is there once the page is.
  await expect(opener.or(page.getByRole('combobox', { name: 'Your federal state' }))).toBeVisible()
  const sheet = (await opener.isVisible()) ? page.getByRole('dialog', { name: 'Settings' }) : null
  if (sheet) await opener.click()
  const form = sheet ?? page.getByRole('main')
  await form.getByRole('combobox', { name: 'Your federal state' }).selectOption({ label: state })
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByText('Saved.')).toBeVisible()
  if (!sheet) return
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
}
