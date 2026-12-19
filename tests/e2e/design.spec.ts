import { createHash } from 'node:crypto'

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'

const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
const modes = ['light', 'dark'] as const
const themeNames = { coded: /Coded/, quiet: /^Quiet(?! ·)/, 'quiet-blue': /Quiet · blue night/, native: /Native/ } as const
const adminLogin = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const password = 'a-long-enough-password'

async function setDesign(context: BrowserContext, theme: string, mode: string, baseURL: string) {
  await context.addCookies([
    { name: 'vb-theme', value: theme, url: baseURL },
    { name: 'vb-mode', value: mode, url: baseURL },
  ])
}

async function signInAdmin(page: Page) {
  const response = await page.request.post('/api/users/login', { data: adminLogin })
  expect(response.ok()).toBe(true)
  return (await response.json()).user.id as number
}

type Look = { theme: string; colorMode: string; textSize: string }
const defaultLook: Look = { theme: 'coded', colorMode: 'system', textSize: 'normal' }

/**
 * The shared admin account, signed in with the given look stored on the account. A signed-in account's look is the
 * account's (a cookie never overrides it), so this is what really puts a theme on the page.
 */
async function signInAdminWith(page: Page, look: Partial<Look>) {
  const id = await signInAdmin(page)
  const stored = await page.request.patch(`/api/users/${id}`, { data: { ...defaultLook, ...look } })
  expect(stored.ok(), await stored.text()).toBe(true)
}

test.afterAll(async ({ browser }) => {
  // The admin account is shared by the other specs: put it back as it was.
  const context = await browser.newContext()
  const id = (await (await context.request.post('/api/users/login', { data: adminLogin })).json()).user.id
  await context.request.patch(`/api/users/${id}`, { data: defaultLook })
  await context.close()
})

async function newLearner(browser: Browser, extra: Record<string, unknown> = {}) {
  const admin = await browser.newContext()
  try {
    await admin.request.post('/api/users/login', { data: adminLogin })
    const email = `design-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
    const created = await admin.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Design learner', email, password, role: 'learner', supportMode: 'en', uiLocale: 'en', ...extra },
    })
    expect(created.status()).toBe(201)
    const body = await created.json()
    return { email, id: body.doc.id as number }
  } finally {
    await admin.close()
  }
}

test.describe('the design gallery is for admins', () => {
  test('a visitor gets the not-found page', async ({ page }) => {
    await page.goto('/en/admin-design')
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Design gallery' })).toHaveCount(0)
  })

  test('a learner gets it too', async ({ browser, page }) => {
    const learner = await newLearner(browser)
    expect((await page.request.post('/api/users/login', { data: { email: learner.email, password } })).ok()).toBe(true)
    await page.goto('/en/admin-design')
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  })

  test('an admin sees it, and it is not in the sitemap', async ({ page, request }) => {
    await signInAdmin(page)
    expect((await page.goto('/en/admin-design'))?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1, name: 'Design gallery' })).toBeVisible()
    const sitemap = await request.get('/sitemap.xml')
    if (sitemap.ok()) expect(await sitemap.text()).not.toContain('admin-design')
  })
})

test.describe('learners and visitors see no change', () => {
  // The new tokens carry their own names, so a theme in the cookie does not reach the old interface.
  for (const path of ['/en', '/en/login', '/en/words']) {
    test(`${path} keeps today's colours and fonts whatever theme the cookies name`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ colorScheme: 'light' })
      await setDesign(context, 'native', 'dark', baseURL!)
      const page = await context.newPage()
      await page.goto(path)
      const look = await page.evaluate(() => {
        const body = getComputedStyle(document.body)
        const h = document.querySelector('h1')
        return { background: body.backgroundColor, color: body.color, font: body.fontFamily, heading: h ? getComputedStyle(h).fontFamily : '' }
      })
      expect(look.background).toBe('rgb(244, 241, 232)')
      expect(look.color).toBe('rgb(28, 36, 48)')
      expect(look.font).not.toContain('DS')
      expect(look.heading).not.toContain('DS')
      await context.close()
    })
  }

  test('a visitor’s first load sets no look cookie and has no browser-bar colour of the new design', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto('/en')
    await page.waitForLoadState('networkidle')
    expect((await context.cookies()).filter((c) => c.name.startsWith('vb-')).map((c) => c.name)).toEqual([])
    await expect(page.locator('meta[name=theme-color]')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined()
    await context.close()
  })

  test('a dark mode in the cookie does not darken the scrollbars and controls of the old interface', async ({ browser, baseURL }) => {
    const scheme = async (cookies: boolean) => {
      const context = await browser.newContext({ colorScheme: 'light' })
      if (cookies) await setDesign(context, 'native', 'dark', baseURL!)
      const page = await context.newPage()
      await page.goto('/en/login')
      const value = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
      await context.close()
      return value
    }
    expect(await scheme(true)).toBe(await scheme(false))
  })

  test('a learner who chose another theme sees the old interface as before', async ({ browser, baseURL }) => {
    const learner = await newLearner(browser, { theme: 'native', colorMode: 'dark' })
    const context = await browser.newContext({ colorScheme: 'light' })
    const page = await context.newPage()
    await page.request.post('/api/users/login', { data: { email: learner.email, password } })
    await page.goto('/en')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(244, 241, 232)')
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined()
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light')
    expect(baseURL).toBeTruthy()
    await context.close()
  })
})

test.describe('theme and mode are kept on the account', () => {
  test('the account wins in another browser, and the cookie follows it', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ colorScheme: 'light' })
    await setDesign(context, 'quiet', 'light', baseURL!)
    const page = await context.newPage()
    await signInAdminWith(page, { theme: 'native', colorMode: 'dark', textSize: 'large' })
    await page.goto('/en')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', 'native')
    await expect(html).toHaveAttribute('data-mode', 'dark')
    await expect(html).toHaveAttribute('data-text-size', 'large')
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'vb-theme')?.value).toBe('native')
    await context.close()
  })

  test('a field the account has not set is the default, not the previous person’s cookie', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ colorScheme: 'light' })
    await setDesign(context, 'native', 'dark', baseURL!)
    const page = await context.newPage()
    await signInAdminWith(page, {})
    await page.goto('/en')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'coded')
    await expect(page.locator('html')).toHaveAttribute('data-mode-pref', 'system')
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'vb-theme')?.value).toBe('coded')
    await context.close()
  })

  test('signing out forgets the look of the browser', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ colorScheme: 'light' })
    await setDesign(context, 'native', 'dark', baseURL!)
    const page = await context.newPage()
    await signInAdminWith(page, { theme: 'native', colorMode: 'dark' })
    await page.goto('/en/admin-design')
    await page.getByTestId('logout').click()
    await expect.poll(async () => (await context.cookies()).filter((c) => ['vb-theme', 'vb-mode', 'vb-text'].includes(c.name)).length).toBe(0)
    await context.close()
  })

  test('a choice made in the gallery survives sign-out and a sign-in in a fresh browser', async ({ browser, page }) => {
    await signInAdmin(page)
    await page.goto('/en/admin-design')
    const picker = page.locator('.ds-picker')
    await picker.getByRole('radio', { name: /Native/ }).check()
    await picker.getByRole('radio', { name: 'Dark' }).check()
    await picker.getByRole('radio', { name: 'Largest' }).check()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'native')
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
    // The save runs in the background; wait until the account holds it.
    await expect.poll(async () => {
      const me = await (await page.request.get('/api/users/me')).json()
      return `${me.user?.theme}/${me.user?.colorMode}/${me.user?.textSize}`
    }).toBe('native/dark/larger')

    await page.request.post('/api/users/logout')
    const fresh = await browser.newContext({ colorScheme: 'light' })
    const other = await fresh.newPage()
    await other.request.post('/api/users/login', { data: adminLogin })
    await other.goto('/en')
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'native')
    await expect(other.locator('html')).toHaveAttribute('data-mode', 'dark')
    await expect(other.locator('html')).toHaveAttribute('data-text-size', 'larger')

    // Put the shared admin account back.
    await other.goto('/en/admin-design')
    const otherPicker = other.locator('.ds-picker')
    await otherPicker.getByRole('radio', { name: /Coded/ }).check()
    await otherPicker.getByRole('radio', { name: 'System' }).check()
    await otherPicker.getByRole('radio', { name: 'Normal' }).check()
    await expect.poll(async () => {
      const me = await (await other.request.get('/api/users/me')).json()
      return `${me.user?.theme}/${me.user?.colorMode}/${me.user?.textSize}`
    }).toBe('coded/system/normal')
    await fresh.close()
  })
})

test.describe('switching', () => {
  test('keeps focus and scroll and does not move the page', async ({ page }) => {
    await signInAdmin(page)
    await page.goto('/en/admin-design')
    await page.evaluate(() => window.scrollTo(0, 400))
    const card = page.locator('.ds-picker').getByRole('radio', { name: /Quiet · blue night/ })
    await card.focus()
    const before = await page.evaluate(() => ({ y: window.scrollY, h: document.documentElement.scrollHeight }))
    await page.keyboard.press('Space')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'quiet-blue')
    await expect(card).toBeFocused()
    const after = await page.evaluate(() => ({ y: window.scrollY }))
    // Fonts of another size can move text above the view by a few pixels; the page must not jump.
    expect(Math.abs(after.y - before.y)).toBeLessThan(10)
    await page.locator('.ds-picker').getByRole('radio', { name: /Coded/ }).check()
    await page.locator('.ds-picker').getByRole('radio', { name: 'System' }).check()
  })

  test('a page paints in the right theme from the first byte, with almost no layout shift', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await signInAdminWith(page, { theme: 'quiet', colorMode: 'dark' })
    await page.addInitScript(() => {
      ;(window as unknown as { shift: number }).shift = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) {
          if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    const response = await page.goto('/en')
    expect(await response!.text()).toContain('data-theme="quiet"')
    await page.waitForLoadState('networkidle')
    expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.05)
    await context.close()
  })
})

test.describe('System follows the device', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`with the device in ${scheme} mode the page ends up ${scheme}, before anything is clicked`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme })
      const page = await context.newPage()
      await signInAdminWith(page, {})
      await page.goto('/en')
      await expect(page.locator('html')).toHaveAttribute('data-mode-pref', 'system')
      await expect(page.locator('html')).toHaveAttribute('data-mode', scheme)
      await page.emulateMedia({ colorScheme: scheme === 'dark' ? 'light' : 'dark' })
      await expect(page.locator('html')).toHaveAttribute('data-mode', scheme === 'dark' ? 'light' : 'dark')
      await context.close()
    })
  }

  test('the browser bar takes the colour of the theme', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' })
    const page = await context.newPage()
    await signInAdminWith(page, { theme: 'native', colorMode: 'dark' })
    await page.goto('/en')
    await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#000000')
    await context.close()
  })
})

test('the gallery does not overflow sideways at 360 px', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } })
  const page = await context.newPage()
  await signInAdmin(page)
  await page.goto('/en/admin-design')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await context.close()
})

for (const width of [440, 1536]) {
  test.describe(`the gallery at ${width} px`, () => {
    test.use({ viewport: { width, height: width > 800 ? 864 : 956 } })

    for (const theme of themes) {
      for (const mode of modes) {
        test(`${theme} · ${mode}: no axe violation, no horizontal overflow, snapshot`, async ({ browser }) => {
          const context = await browser.newContext({ colorScheme: mode, viewport: { width, height: width > 800 ? 864 : 956 } })
          const page = await context.newPage()
          await signInAdminWith(page, { theme, colorMode: mode })
          await page.goto('/en/admin-design')
          // The theme really on the page, not just asked for: the snapshot and axe below are of this one.
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await expect(page.locator('html')).toHaveAttribute('data-mode', mode)
          await page.evaluate(() => document.fonts.ready)

          const results = await new AxeBuilder({ page })
            .include('.ds-root')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .analyze()
          expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([])

          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

          await expect(page.locator('.ds-root')).toHaveScreenshot(`gallery-${theme}-${mode}-${width}.png`, {
            animations: 'disabled',
            maxDiffPixelRatio: 0.02,
          })
          await context.close()
        })
      }
    }

    for (const mode of modes) {
      test(`the themes look different from one another in ${mode} mode`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme: mode, viewport: { width, height: width > 800 ? 864 : 956 } })
        const page = await context.newPage()
        await signInAdminWith(page, { theme: 'coded', colorMode: mode })
        await page.goto('/en/admin-design')
        const looks = new Map<string, string>()
        for (const theme of themes) {
          await page.locator('.ds-picker').getByRole('radio', { name: themeNames[theme] }).check()
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await page.evaluate(() => document.fonts.ready)
          // The picker is masked: which card is selected must not be what makes two pictures differ.
          const picture = await page.locator('.ds-root').screenshot({ animations: 'disabled', mask: [page.locator('.ds-picker')] })
          looks.set(theme, createHash('sha256').update(picture).digest('hex'))
        }
        // Quiet and Quiet · blue night are the same by day: they differ only at night.
        expect(new Set(looks.values()).size).toBe(mode === 'light' ? 3 : 4)
        if (mode === 'light') expect(looks.get('quiet')).toBe(looks.get('quiet-blue'))
        await context.close()
      })
    }

    test('the overlays pass axe too, and give focus back', async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: 'light', viewport: { width, height: width > 800 ? 864 : 956 } })
      const page = await context.newPage()
      await signInAdminWith(page, { theme: 'native', colorMode: 'light' })
      await page.goto('/en/admin-design')
      for (const [open, role] of [['Open a dialog', 'dialog'], ['Open an alert', 'alertdialog'], ['Open the sheet', 'dialog']] as const) {
        const opener = page.getByRole('button', { name: open })
        await opener.click()
        const dialog = page.getByRole(role).filter({ visible: true })
        await expect(dialog).toBeVisible()
        // Axe reads the colours as they are drawn: let the opening fade finish, or it measures a half-faded button.
        await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished)))
        const results = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze()
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).slice(0, 3).join(' / ')}`)).toEqual([])
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(opener).toBeFocused()
      }
      await context.close()
    })
  })
}
