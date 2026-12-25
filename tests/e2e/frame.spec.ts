import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { grants } from './support/grants'

const adminLogin = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const password = 'a-long-enough-password'
const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
const modes = ['light', 'dark'] as const
const sizes = [{ height: 956, width: 440 }, { height: 864, width: 1536 }] as const
const pages = ['/en', '/en/privacy', '/en/legal-notice', '/en/terms']

/** What axe finds on the page as it looks now, one line per finding with the elements. */
async function axeFindings(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.html).join(' ')}`)
}

async function setFrame(browser: Browser, on: boolean) {
  const context = await browser.newContext()
  try {
    expect((await context.request.post('/api/users/login', { data: adminLogin })).ok()).toBe(true)
    const saved = await context.request.post('/api/globals/design-preview', { data: { frame: on } })
    expect(saved.ok(), await saved.text()).toBe(true)
  } finally {
    await context.close()
  }
}

/** A learner nobody else uses: nothing reviewed yet, so their Home looks the same in every run. */
async function signInNewLearner(browser: Browser, page: Page, key: string, features: string[] = []) {
  const email = `frame-${key}-${Date.now()}@example.com`
  const admin = await browser.newContext()
  try {
    await admin.request.post('/api/users/login', { data: adminLogin })
    const created = await admin.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Frame learner', email, ...grants(features), password, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await admin.close()
  }
  expect((await page.request.post('/api/users/login', { data: { email, password } })).ok()).toBe(true)
}

/** A silent recording of half a second: 8-bit mono at 8 kHz. */
function silence(): Buffer {
  const samples = 4000
  const header = Buffer.from('524946460000000057415645666d74201000000001000100401f0000401f00000100080064617461' + '00000000', 'hex')
  header.writeUInt32LE(36 + samples, 4)
  header.writeUInt32LE(samples, 40)
  return Buffer.concat([header, Buffer.alloc(samples, 128)])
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

test.describe('the app frame (#172)', () => {
  test('with the frame off a visitor sees today’s header and footer', async ({ browser, page }) => {
    await setFrame(browser, false)
    await page.goto('/en')
    await expect(page.getByTestId('site-header')).toBeVisible()
    await expect(page.locator('.ds-frame')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined()
  })

  test.describe('with the frame on', () => {
    test.beforeAll(async ({ browser }) => setFrame(browser, true))
    test.afterAll(async ({ browser }) => setFrame(browser, false))

    test('a visitor gets a header with sign in, and the same pages as before', async ({ page }) => {
      await page.setViewportSize({ height: 956, width: 440 })
      await page.goto('/en')
      const header = page.getByRole('banner')
      await expect(header.getByRole('link', { name: 'Sign in' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Tabs' })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Skip to content' })).toHaveCount(1)
      await page.setViewportSize({ height: 864, width: 1536 })
      await header.getByRole('link', { name: 'Grammar' }).click()
      await expect(page).toHaveURL(/\/en\/grammar$/)
      await expect(header.getByRole('link', { name: 'Grammar' })).toHaveAttribute('aria-current', 'page')
    })

    test('a signed-in account gets tabs on a phone and a sidebar on a laptop', async ({ page }) => {
      await page.request.post('/api/users/login', { data: adminLogin })
      await page.setViewportSize({ height: 956, width: 440 })
      await page.goto('/en')
      await expect(page.getByRole('navigation', { name: 'Tabs' })).toBeVisible()
      await page.setViewportSize({ height: 864, width: 1536 })
      await expect(page.getByRole('navigation', { name: 'Tabs' })).toBeHidden()
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'More of the site' })).toBeVisible()
    })

    test('the account sheet opens, takes focus and gives it back', async ({ page }) => {
      await page.setViewportSize({ height: 956, width: 440 })
      await page.goto('/en/privacy')
      const open = page.getByRole('button', { name: 'Account and settings' }).first()
      await open.click()
      const sheet = page.getByRole('dialog', { name: 'Account' })
      await expect(sheet.getByRole('link', { name: 'Sign in' })).toBeVisible()
      await expect(sheet.getByRole('radio', { name: 'Coded' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await expect(open).toBeFocused()
    })

    test('an admin signs out from the sheet', async ({ page }) => {
      await page.request.post('/api/users/login', { data: adminLogin })
      await page.goto('/en')
      await expect(page.getByRole('heading', { level: 1, name: /Welcome back/ })).toBeVisible()
      await page.getByRole('button', { name: 'Account and settings' }).first().click()
      await page.getByTestId('logout').click()
      await page.getByTestId('sign-out-confirm').click()
      // The page is on /en already: wait for what signing out changes before asking the server again.
      await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible()
      await page.goto('/en')
      await expect(page.getByRole('heading', { level: 1, name: /Welcome back/ })).toHaveCount(0)
    })

    for (const size of sizes) {
      test(`no axe violations on the frame, the start and legal pages in every theme and mode at ${size.width} px`, async ({ page }) => {
        test.setTimeout(240_000)
        await page.setViewportSize(size)
        const found: string[] = []
        for (const path of pages) {
          await page.goto(path)
          for (const theme of themes) {
            for (const mode of modes) {
              await look(page, theme, mode)
              found.push(...(await axeFindings(page, `${path} ${theme} ${mode}`)))
            }
          }
        }
        expect(found).toEqual([])
      })
    }

    test('Home of a signed-in account has no axe violations in every theme and mode at both sizes', async ({ page }) => {
      test.setTimeout(240_000)
      await page.request.post('/api/users/login', { data: adminLogin })
      const found: string[] = []
      for (const size of sizes) {
        await page.setViewportSize(size)
        await page.goto('/en')
        for (const theme of themes) {
          for (const mode of modes) {
            await look(page, theme, mode)
            found.push(...(await axeFindings(page, `${size.width} ${theme} ${mode}`)))
          }
        }
      }
      expect(found).toEqual([])
    })

    test('no horizontal overflow at 360 px, and the layout hardly shifts', async ({ browser, page }) => {
      await page.setViewportSize({ height: 740, width: 360 })
      await page.addInitScript(() => {
        ;(window as unknown as { shift: number }).shift = 0
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as { hadRecentInput: boolean; value: number }[]) {
            if (!entry.hadRecentInput) (window as unknown as { shift: number }).shift += entry.value
          }
        }).observe({ buffered: true, type: 'layout-shift' })
      })
      const check = async (path: string) => {
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true)
        expect(await page.evaluate(() => (window as unknown as { shift: number }).shift), path).toBeLessThan(0.05)
      }
      for (const path of pages) await check(path)
      await signInNewLearner(browser, page, 'narrow')
      await check('/en')
    })

    // axe does not look at icons: the current place's icon once stood white on white.
    test('the icon of the current place stands out in every theme and mode', async ({ page }) => {
      await page.request.post('/api/users/login', { data: adminLogin })
      const faint: string[] = []
      for (const width of [800, 1536]) {
        await page.setViewportSize({ height: 864, width })
        await page.goto('/en')
        for (const theme of themes) {
          for (const mode of modes) {
            await look(page, theme, mode)
            const ratio = await page.locator('.ds-sidenav [aria-current="page"] svg').first().evaluate((icon) => {
              const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
              // Paints the backgrounds from the page down to the icon, then reads the pixel under it and its own colour.
              const layers: string[] = []
              for (let node: Element | null = icon; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor)
              const pixel = (colours: string[]) => {
                context.fillStyle = '#fff'
                context.fillRect(0, 0, 1, 1)
                for (const colour of colours) {
                  context.fillStyle = colour
                  context.fillRect(0, 0, 1, 1)
                }
                return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
              }
              const luminance = (rgb: number[]) => {
                const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
                return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
              }
              const [high, low] = [luminance(pixel([...layers, getComputedStyle(icon).color])), luminance(pixel(layers))].sort((x, y) => y - x)
              return (high! + 0.05) / (low! + 0.05)
            })
            if (ratio < 3) faint.push(`${width} ${theme} ${mode}: ${ratio.toFixed(2)}`)
          }
        }
      }
      expect(faint).toEqual([])
    })

    test('a visitor who chooses nothing gets no cookie of the look', async ({ context, page }) => {
      for (const path of ['/en', '/en/privacy', '/en/grammar']) await page.goto(path)
      await page.getByRole('button', { name: 'Account and settings' }).first().click()
      await expect(page.getByRole('dialog', { name: 'Account' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      expect((await context.cookies()).map(({ name }) => name).filter((name) => name.startsWith('vb-'))).toEqual([])
    })

    test('Shadowing opened from the sidebar may ask for the microphone, and records', async ({ baseURL, browser, playwright }) => {
      test.slow()
      const microphone = await playwright.chromium.launch({
        args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
      })
      try {
        const page = await microphone.newPage({ baseURL, viewport: { height: 864, width: 1536 } })
        for (const host of ['https://tatoeba.org/**', 'https://upload.wikimedia.org/**']) {
          await page.route(host, (route) => route.fulfill({ body: silence(), contentType: 'audio/wav' }))
        }
        await signInNewLearner(browser, page, 'shadow')
        await page.goto('/en/grammar')
        await page.getByRole('navigation', { name: 'More of the site' }).getByRole('link', { name: 'Shadowing' }).click()
        await page.getByRole('button', { name: 'Start shadowing' }).click()
        await expect(page.getByTestId('shadowing-status')).toContainText('Step 2 of 4')
        await page.keyboard.press('m')
        await expect(page.getByTestId('shadowing-session')).toHaveAttribute('data-phase', 'recording')
      } finally {
        await microphone.close()
      }
    })

    test('an exam account’s frame, and Home and the start page in Bangla, have no axe violations', async ({ browser, page }) => {
      test.setTimeout(240_000)
      const found: string[] = []
      const check = async (path: string) => {
        for (const size of sizes) {
          await page.setViewportSize(size)
          await page.goto(path)
          for (const mode of modes) {
            await look(page, 'coded', mode)
            found.push(...(await axeFindings(page, `${path} ${mode} ${size.width}`)))
          }
        }
      }
      await check('/bn')
      await signInNewLearner(browser, page, 'exam', ['dtz-b1', 'lid'])
      await check('/en/exams/dtz-b1')
      await check('/en')
      await expect(page.getByRole('link', { name: 'Open Today' })).toHaveAttribute('href', '/en/exams/dtz-b1')
      await check('/bn')
      expect(found).toEqual([])
    })

    test('the open account sheet has no axe violations', async ({ page }) => {
      await page.setViewportSize({ height: 956, width: 440 })
      await page.goto('/en')
      await page.getByRole('button', { name: 'Account and settings' }).click()
      await expect(page.getByRole('dialog', { name: 'Account' })).toBeVisible()
      for (const mode of modes) {
        await look(page, 'coded', mode)
        const { violations } = await new AxeBuilder({ page }).include('dialog[open]').analyze()
        expect(violations.map((v) => `${mode}: ${v.id}`)).toEqual([])
      }
    })

    for (const size of sizes) {
      for (const theme of themes) {
        test(`snapshot of the start page, ${theme}, ${size.width} px`, async ({ page }) => {
          await page.setViewportSize(size)
          await page.goto('/en')
          await look(page, theme, 'light')
          // The words and topics are whatever was published last: other specs change them, so the picture leaves them out.
          await page.addStyleTag({ content: '.ds-start > section:not(.ds-start-hero) { display: none !important; }' })
          await page.waitForLoadState('networkidle')
          await expect(page).toHaveScreenshot(`frame-start-${theme}-${size.width}.png`, { maxDiffPixelRatio: 0.02 })
        })

        test(`snapshot of Home in the frame, ${theme}, ${size.width} px`, async ({ browser, page }) => {
          await page.setViewportSize(size)
          await signInNewLearner(browser, page, `shot-${theme}-${size.width}`)
          await page.goto('/en')
          await look(page, theme, 'light')
          await page.waitForLoadState('networkidle')
          await expect(page).toHaveScreenshot(`frame-home-${theme}-${size.width}.png`, { maxDiffPixelRatio: 0.02 })
        })
      }
    }
  })
})
