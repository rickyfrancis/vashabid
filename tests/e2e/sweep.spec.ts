import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/**
 * The sweep (#184) over the frame, the account flows and the exam home: every theme × mode, at a small phone, the target
 * phone and the two desktop sizes, in English and Bangla.
 */
const adminLogin = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const password = 'a-long-enough-password'
const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
const modes = ['light', 'dark'] as const
const locales = ['en', 'bn'] as const
const sizes = [
  { height: 780, width: 360 },
  { height: 956, width: 440 },
  { height: 864, width: 1536 },
  { height: 1152, width: 2048 },
] as const

const visitorPages = ['/', '/sources', '/privacy', '/legal-notice', '/terms', '/login', '/signup', '/forgot-password', '/reset-password', '/invitation', '/confirm-address']
const signedInPages = ['/', '/settings', '/sign-out', '/onboarding']
const examPages = ['/exam', '/exam/practise', '/exam/results']

const focusables = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** The rules a theme or mode can break: they change tokens only, so the page's structure is the same in all of them. */
const byLook = ['color-contrast', 'link-in-text-block', 'target-size']

/** What axe finds on the page as it looks now, one line per finding with the elements. */
async function axeFindings(page: Page, where: string, all: boolean) {
  const axe = new AxeBuilder({ page })
  const { violations } = await (all ? axe.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']) : axe.withRules(byLook)).analyze()
  return violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.html).join(' ')}`)
}

async function setSwitches(browser: Browser, on: boolean) {
  const context = await browser.newContext()
  try {
    expect((await context.request.post('/api/users/login', { data: adminLogin })).ok()).toBe(true)
    const saved = await context.request.post('/api/globals/design-preview', { data: { frame: on, exam: on } })
    expect(saved.ok(), await saved.text()).toBe(true)
  } finally {
    await context.close()
  }
}

async function createLearner(admin: APIRequestContext, key: string, features: string[]) {
  const email = `sweep-${key}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const created = await admin.post('/api/users', {
    data: { accountStatus: 'active', displayName: 'Sweep learner', email, features, password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
  })
  expect(created.status(), await created.text()).toBe(201)
  return email
}

async function signIn(page: Page, email: string) {
  expect((await page.request.post('/api/users/login', { data: { email, password } })).ok()).toBe(true)
}

async function look(page: Page, theme: string, mode: string) {
  await page.evaluate(
    ([t, m]) => {
      document.documentElement.dataset.theme = t
      document.documentElement.dataset.mode = m
    },
    [theme, mode],
  )
  // Colours change over a short transition: read them once it is over.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'))
}

/**
 * Every locale, theme and mode on one page, one load per locale: axe finds nothing (all rules at the first look, then
 * those a look can change), and at 360 px nothing hides sideways.
 */
async function sweepPage(page: Page, path: string, width: number) {
  const findings: string[] = []
  for (const locale of locales) {
    await page.goto(`/${locale}${path}`)
    await expect(page.locator('main h1').first()).toBeVisible()
    for (const theme of themes) {
      for (const mode of modes) {
        await look(page, theme, mode)
        const where = `/${locale}${path} ${theme}/${mode}`
        findings.push(...(await axeFindings(page, where, theme === themes[0] && mode === modes[0])))
        if (width === 360) {
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          if (overflow > 0) findings.push(`${where}: ${overflow}px too wide`)
        }
      }
    }
  }
  expect(findings).toEqual([])
}

/** Tab through the page: every stop shows a focus indicator and stops appear in DOM order. */
async function tabSweep(page: Page, where: string) {
  const findings: string[] = []
  let previousIndex = -1
  for (let press = 0; press < 60; press++) {
    await page.keyboard.press('Tab')
    const state = await page.evaluate((selector) => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement)) return null
      const style = getComputedStyle(el)
      return {
        index: Array.from(document.querySelectorAll(selector)).indexOf(el),
        tag: el.tagName.toLowerCase(),
        visible: style.outlineStyle !== 'none' || style.boxShadow !== 'none',
      }
    }, focusables)
    if (!state || state.index === -1) break
    if (!state.visible) findings.push(`${where}: no visible focus indicator on <${state.tag}>`)
    if (state.index < previousIndex) {
      if (state.index === 0) break // focus wrapped around to the start
      findings.push(`${where}: focus order breaks at <${state.tag}>`)
    }
    previousIndex = state.index
  }
  expect(findings).toEqual([])
}

/** Elements and their parts that would animate or move over more than a millisecond. */
const moving = (page: Page) =>
  page.evaluate(() => {
    const long = (value: string) => value.split(',').some((part) => parseFloat(part) * (part.trim().endsWith('ms') ? 1 : 1000) > 1)
    const found: string[] = []
    for (const element of document.querySelectorAll('*')) {
      for (const part of ['', '::before', '::after', ...(element instanceof HTMLDialogElement && element.open ? ['::backdrop'] : [])]) {
        const style = getComputedStyle(element, part || null)
        if ((style.animationName !== 'none' && long(style.animationDuration)) || long(style.transitionDuration)) {
          found.push(`${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}${part}`)
        }
      }
    }
    return [...new Set(found)]
  })

let examEmail = ''
let learnerEmail = ''

test.describe('an accessibility sweep (#184)', () => {
  test.beforeAll(async ({ browser }) => {
    await setSwitches(browser, true)
    const admin = await browser.newContext()
    try {
      expect((await admin.request.post('/api/users/login', { data: adminLogin })).ok()).toBe(true)
      examEmail = await createLearner(admin.request, 'exam', ['exam'])
      learnerEmail = await createLearner(admin.request, 'plain', [])
    } finally {
      await admin.close()
    }
  })

  test.afterAll(async ({ browser }) => setSwitches(browser, false))

  const who = [
    { email: () => null, name: 'a visitor', paths: visitorPages },
    { email: () => learnerEmail, name: 'a signed-in learner', paths: signedInPages },
    { email: () => examEmail, name: 'an exam learner', paths: examPages },
  ]

  test('the design gallery’s page builds no frame shell it would not show', async ({ page }) => {
    expect((await page.request.post('/api/users/login', { data: adminLogin })).ok()).toBe(true)
    const response = await page.request.get('/en/admin-design')
    expect(response.ok()).toBe(true)
    const html = await response.text()
    expect(html).not.toContain('ds-skip-link')
    expect(html).not.toContain('ds-footer')
  })

  test('with reduced motion asked for, nothing moves: not a pane, not what lies behind it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signIn(page, examEmail)
    for (const path of ['/en/exam', '/en/exam/practise', '/en/exam/results', '/en/settings', '/en']) {
      await page.goto(path)
      await expect(page.locator('main h1').first()).toBeVisible()
      expect(await moving(page), path).toEqual([])
    }
    await page.getByRole('button', { name: /Account and settings/ }).first().click()
    await expect(page.getByTestId('account-sheet')).toBeVisible()
    expect(await moving(page), 'account sheet').toEqual([])
  })

  test('with a scrollbar that takes room, as on Windows, opening a sheet moves nothing sideways', async ({ baseURL }) => {
    const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
    try {
      const page = await browser.newPage({ baseURL, viewport: { height: 600, width: 1536 } })
      await signIn(page, examEmail)
      await page.goto('/en/exam/practise')
      const footer = page.getByTestId('site-footer')
      await expect(footer).toBeAttached()
      expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), 'the page scrolls').toBe(true)
      const width = () => footer.evaluate((element) => element.getBoundingClientRect().width)
      const before = await width()
      await page.getByRole('button', { name: /Account and settings/ }).first().click()
      await expect(page.getByTestId('account-sheet')).toBeVisible()
      expect(await width()).toBe(before)
    } finally {
      await browser.close()
    }
  })

  test('the error summary shows a focus ring after a submit with the mouse too', async ({ page }) => {
    await page.goto('/en/login')
    await page.getByTestId('login-submit').click()
    const summary = page.getByRole('group', { name: 'Fix these 2 things to go on' })
    await expect(summary).toBeFocused()
    await expect(summary).toHaveCSS('outline-style', 'solid')
    await expect(summary).toHaveCSS('outline-width', '2px')
  })

  test('with every area off, the swept pages are today’s', async ({ browser, page }) => {
    test.slow()
    await setSwitches(browser, false)
    try {
      for (const { email, paths } of who) {
        const account = email()
        await page.context().clearCookies()
        if (account) await signIn(page, account)
        for (const path of paths) {
          // The sign-out page is part of the new frame: without it there is none.
          await page.goto(`/en${path}`)
          await expect(page.locator('h1').first(), path).toBeVisible()
          await expect(page.locator('.ds-root'), path).toHaveCount(0)
        }
      }
    } finally {
      await setSwitches(browser, true)
    }
  })

  /** One picture of each state in each theme, in light (#184). */
  test.describe('the states of a page', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' }, viewport: { height: 956, width: 440 } })

    async function pictures(page: Page, state: string) {
      for (const theme of themes) {
        await look(page, theme, 'light')
        await expect(page).toHaveScreenshot(`state-${state}-${theme}.png`, { maxDiffPixelRatio: 0.02 })
      }
    }

    test('loading: the frame’s skeleton', async ({ page }) => {
      await signIn(page, learnerEmail)
      await page.goto('/en')
      // The page asked for never arrives; its loading state, fetched ahead with the link, stands meanwhile.
      await page.route(/\/en\/grammar\?_rsc=/, (route) => (route.request().headers()['next-router-prefetch'] ? route.continue() : undefined))
      const link = page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Grammar' })
      await page.waitForLoadState('networkidle')
      await link.click()
      await expect(page.getByRole('main').getByRole('status', { name: 'Loading…' })).toBeVisible()
      await pictures(page, 'loading')
    })

    test('empty: the Home of an account with nothing to review yet', async ({ page }) => {
      await signIn(page, learnerEmail)
      await page.goto('/en')
      await expect(page.getByText('No reviews yet.', { exact: false })).toBeVisible()
      await pictures(page, 'empty')
    })

    test('error: the frame stays, with a way to try again', async ({ page }) => {
      await signIn(page, examEmail)
      await page.goto('/en/exam')
      await expect(page.locator('.ed-plan-row').first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      // A tick draws the week chart again, which now cannot find its highest bar (one and seven days).
      await page.evaluate(() => {
        const { max } = Math
        Math.max = (...values: number[]) => {
          if (values.length === 8) throw new Error('made to fail')
          return max(...values)
        }
      })
      await page.locator('.ed-plan-tick input').first().click()
      await expect(page.getByRole('main').getByRole('button', { name: 'Try again' })).toBeVisible()
      await pictures(page, 'error')
    })

    test('offline: the page stays, and says that there is no connection', async ({ context, page }) => {
      await signIn(page, learnerEmail)
      await page.goto('/en')
      await expect(page.getByText('No reviews yet.', { exact: false })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await context.setOffline(true)
      await expect(page.getByRole('status').filter({ hasText: 'You are offline' })).toBeVisible()
      await pictures(page, 'offline')
      await context.setOffline(false)
    })
  })


  for (const size of sizes) {
    test.describe(`at ${size.width}x${size.height}`, () => {
      test.use({ contextOptions: { reducedMotion: 'reduce' }, viewport: size })

      for (const { email, name, paths } of who) {
        for (const path of paths) {
          test(`${name} on ${path} finds nothing to fix`, async ({ page }) => {
            test.slow()
            const account = email()
            if (account) await signIn(page, account)
            await sweepPage(page, path, size.width)
            await tabSweep(page, `/bn${path}`)
          })
        }
      }
    })
  }
})
