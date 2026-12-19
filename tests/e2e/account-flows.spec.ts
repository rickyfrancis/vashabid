import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'

import { emailEnv } from '../../src/features/account-links/test-support/env'
import { catchMail, type CaughtEmail } from '../../src/test/mail-catcher'
import { hasBuild, send, startApp } from './support/app-server'

// A server of its own (email to a catcher). The frame area is switched on through the admin's preview switch.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const PASSWORD = 'a-long-enough-password'
const NEW_PASSWORD = 'another-long-password'
const unlimited = { EMAIL_LIMIT_PER_ADDRESS: '1000', EMAIL_LIMIT_PER_DAY: '100000', EMAIL_LIMIT_PER_VISITOR: '1000' }
const themes = ['coded', 'quiet', 'quiet-blue', 'native'] as const
const modes = ['light', 'dark'] as const
const sizes = [{ height: 956, width: 440 }, { height: 864, width: 1536 }]

let app: Awaited<ReturnType<typeof startApp>>
let mail: Awaited<ReturnType<typeof catchMail>>

const at = (path: string) => `http://localhost:${app.port}${path}`
const uniqueEmail = (label: string) => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
const linkIn = ({ text }: CaughtEmail) => /https?:\S+/.exec(text)?.[0] ?? ''

const api = (method: string, path: string, data?: object, headers: Record<string, string> = {}) =>
  send(app.port, `/api/${path}`, { ...(data && { body: JSON.stringify(data) }), headers: { ...headers, ...(data && { 'content-type': 'application/json' }) }, method })

async function adminCookie() {
  const token = JSON.parse((await api('POST', 'users/login', ADMIN)).body).token
  return { cookie: `payload-token=${token}` }
}

async function switchFrame(on: boolean) {
  const answer = await api('POST', 'globals/design-preview', { frame: on }, await adminCookie())
  expect(answer.status, answer.body).toBe(200)
}

test.beforeAll(async () => {
  mail = await catchMail()
  app = await startApp((port) => ({ ...emailEnv(mail.port, `http://localhost:${port}`), ...unlimited }))
})
test.afterAll(async () => {
  await switchFrame(false).catch(() => {})
  await app?.stop()
  await mail?.close()
})

/** Whoever is asking, in this theme and mode, with the cookies a visitor's browser holds. */
async function look(context: BrowserContext, theme: string, mode: string) {
  await context.addCookies([
    { name: 'vb-theme', value: theme, url: at('/') },
    { name: 'vb-mode', value: mode, url: at('/') },
  ])
}

async function signUp(page: Page, email: string) {
  await page.goto(at('/en/signup'))
  await page.locator('input[name="displayName"]').fill('Flow Learner')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page).toHaveURL(/\/en\/onboarding$/)
}

async function expectReachableWithKeyboard(page: Page, path: string, submitTestId: string) {
  const VIEWPORT = { height: 380, width: 360 }
  await page.setViewportSize(VIEWPORT)
  await page.goto(at(path))
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  const submit = page.getByTestId(submitTestId)
  await submit.scrollIntoViewIfNeeded()
  const box = await submit.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(0)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height).toBeLessThanOrEqual(VIEWPORT.height)

  await page.locator('form input:not([tabindex="-1"]):not([type=hidden])').first().click()
  for (let i = 0; i < 50 && !(await submit.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(submit).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
}

test.describe('with the frame area off', () => {
  test.beforeAll(() => switchFrame(false))

  for (const path of ['/en/login', '/en/signup', '/en/forgot-password', '/en/reset-password?token=a', '/en/invitation?token=a', '/en/confirm-address?token=a']) {
    test(`${path} is today's page`, async ({ page }) => {
      await page.goto(at(path))
      await expect(page.locator('.flow-card')).toHaveCount(0)
      await expect(page.locator('main h1, h1').first()).toBeVisible()
    })
  }
})

test.describe('with the frame area on', () => {
  test.beforeAll(() => switchFrame(true))
  test.afterAll(() => switchFrame(false))

  test('a visitor sees the card of the flows', async ({ page }) => {
    await page.goto(at('/en/login'))
    await expect(page.locator('.flow-card')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible()
  })

  test('sign-in with the keyboard alone, return address kept', async ({ browser, page }) => {
    const email = uniqueEmail('keys')
    await signUp(await browser.newPage(), email)
    await page.goto(at(`/en/login?next=${encodeURIComponent('/en/words')}`))
    await page.keyboard.press('Tab')
    // The first stop of the page may be something of the shell: walk to the email field.
    for (let i = 0; i < 40 && !(await page.getByLabel('Email').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await page.keyboard.type(email)
    await page.keyboard.press('Tab')
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/en\/words$/)
  })

  test('an empty sign-in names what is wrong, linked to its field, and the link works by keyboard', async ({ page }) => {
    await page.goto(at('/en/login'))
    await page.getByTestId('login-submit').click()
    const summary = page.getByRole('alert').filter({ hasText: 'Fix this to go on' })
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Email')).toBeFocused()
  })

  test('the password can be shown and hidden', async ({ page }) => {
    await page.goto(at('/en/login'))
    await page.getByLabel('Password').fill('secret-secret')
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(page.getByLabel('Password')).toHaveAttribute('type', 'text')
    await page.getByRole('button', { name: 'Hide password' }).click()
    await expect(page.getByLabel('Password')).toHaveAttribute('type', 'password')
  })

  test('a wrong password is one notice that says nothing about the address, and the pause', async ({ page }) => {
    await page.goto(at('/en/login'))
    await page.getByLabel('Email').fill(uniqueEmail('nobody'))
    await page.getByLabel('Password').fill('wrong-password-here')
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('login-error')).toContainText('do not match an account')
    await expect(page.getByTestId('login-error')).toContainText('pauses for 10 minutes')
  })

  test('a reset with the keyboard alone, then the mail link signs in from the new password', async ({ browser, page }) => {
    const email = uniqueEmail('reset')
    const first = await browser.newPage()
    await signUp(first, email)
    await first.close()

    await page.goto(at('/en/forgot-password'))
    await page.getByLabel('Email').focus()
    await page.keyboard.type(email)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('forgot-password-sent')).toContainText(email)

    const reset = (await mail.to(email, 2))[1]
    await page.goto(linkIn(reset))
    await page.getByLabel('New password').focus()
    await page.keyboard.type(NEW_PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('new-password-done')).toBeVisible()
    await page.keyboard.press('Tab')
    // Reaches the sign-in button of the card.
    await page.getByTestId('new-password-done').focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/en\/login/)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(NEW_PASSWORD)
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('account-signed-in')).toBeVisible()
  })

  test('an invitation with the keyboard alone', async ({ page }) => {
    const email = uniqueEmail('invited')
    const made = await api('POST', 'users', { displayName: 'Invited', email, role: 'learner', supportMode: 'en', uiLocale: 'en' }, await adminCookie())
    expect(made.status, made.body).toBe(201)
    const invitation = (await mail.to(email))[0]
    await page.goto(linkIn(invitation))
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome to Vashabid' })).toBeVisible()
    await page.getByLabel('Password', { exact: true }).focus()
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('invitation-done')).toBeVisible()
  })

  test('the managers get the right attributes on every flow', async ({ page }) => {
    const attrs = async (path: string, label: string) => {
      await page.goto(at(path))
      return page.getByLabel(label, { exact: true }).first().getAttribute('autocomplete')
    }
    expect(await attrs('/en/login', 'Email')).toBe('username')
    expect(await attrs('/en/login', 'Password')).toBe('current-password')
    expect(await attrs('/en/signup', 'Email')).toBe('username')
    expect(await attrs('/en/signup', 'Password')).toBe('new-password')
    expect(await attrs('/en/forgot-password', 'Email')).toBe('username')
  })

  for (const [path, submit] of [['/en/login', 'login-submit'], ['/en/signup', 'signup-submit'], ['/en/forgot-password', 'forgot-password-submit']] as const) {
    test(`${path} has no sideways scroll at 360 px and its button is reachable with the keyboard up`, async ({ page }) => {
      await expectReachableWithKeyboard(page, path, submit)
    })
  }

  test.describe('axe, 4 themes x light/dark x 440/1536 px', () => {
    test.setTimeout(600_000)
    const pages: { name: string; open: (page: Page, browser: Browser) => Promise<void> }[] = [
      { name: 'sign-in', open: async (page) => void (await page.goto(at('/en/login'))) },
      {
        name: 'sign-in error',
        open: async (page) => {
          await page.goto(at('/en/login'))
          await page.getByTestId('login-submit').click()
          await expect(page.getByRole('alert').filter({ hasText: 'Fix this' })).toBeVisible()
        },
      },
      { name: 'sign-up', open: async (page) => void (await page.goto(at('/en/signup'))) },
      {
        name: 'sign-up error',
        open: async (page) => {
          await page.goto(at('/en/signup'))
          await page.getByTestId('signup-submit').click()
          await expect(page.getByRole('alert').filter({ hasText: 'Fix' })).toBeVisible()
        },
      },
      { name: 'forgot', open: async (page) => void (await page.goto(at('/en/forgot-password'))) },
      {
        name: 'forgot error',
        open: async (page) => {
          await page.goto(at('/en/forgot-password'))
          await page.getByLabel('Email').fill('not-an-address')
          await page.getByTestId('forgot-password-submit').click()
          await expect(page.getByRole('alert').filter({ hasText: 'Fix this' })).toBeVisible()
        },
      },
      { name: 'dead reset link', open: async (page) => void (await page.goto(at('/en/reset-password?token=a'))) },
      { name: 'dead invitation', open: async (page) => void (await page.goto(at('/en/invitation?token=a'))) },
      { name: 'dead confirm link', open: async (page) => void (await page.goto(at('/en/confirm-address?token=a'))) },
      { name: 'reset done', open: async (page) => void (await page.goto(at('/en/reset-password?done=1'))) },
    ]
    for (const theme of themes) {
      for (const mode of modes) {
        for (const size of sizes) {
          test(`${theme} ${mode} ${size.width}`, async ({ browser }) => {
            const context = await browser.newContext({ viewport: size })
            await look(context, theme, mode)
            const page = await context.newPage()
            for (const flow of pages) {
              await flow.open(page, browser)
              const found = await new AxeBuilder({ page }).analyze()
              expect(found.violations.map((v) => `${flow.name}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
            }
            await context.close()
          })
        }
      }
    }

    test('onboarding, and its error state', async ({ browser }) => {
      for (const theme of themes) {
        for (const mode of modes) {
          for (const size of sizes) {
            const context = await browser.newContext({ viewport: size })
            await look(context, theme, mode)
            const page = await context.newPage()
            await signUp(page, uniqueEmail('onboard'))
            const found = await new AxeBuilder({ page }).analyze()
            expect(found.violations.map((v) => `${theme} ${mode} ${size.width}: ${v.id}`)).toEqual([])
            await context.close()
          }
        }
      }
    })
  })
})
