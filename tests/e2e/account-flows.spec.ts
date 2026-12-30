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
/** The same site with accounts by invitation: only there does a new account get an invitation. */
let invites: Awaited<ReturnType<typeof startApp>>

const at = (path: string) => `http://localhost:${app.port}${path}`
const uniqueEmail = (label: string) => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
const linkIn = ({ text }: CaughtEmail) => /https?:\S+/.exec(text)?.[0] ?? ''

const api = (method: string, path: string, data?: object, headers: Record<string, string> = {}, port = app.port) =>
  send(port, `/api/${path}`, { ...(data && { body: JSON.stringify(data) }), headers: { ...headers, ...(data && { 'content-type': 'application/json' }) }, method })

async function adminCookie() {
  const token = JSON.parse((await api('POST', 'users/login', ADMIN)).body).token
  return { cookie: `payload-token=${token}` }
}

/** Each server keeps the switches for a while, and forgets them when they are saved through it. */
async function switchFrame(on: boolean) {
  for (const { port } of [app, invites]) {
    const answer = await api('POST', 'globals/design-preview', { frame: on }, await adminCookie(), port)
    expect(answer.status, answer.body).toBe(200)
  }
}

test.beforeAll(async () => {
  mail = await catchMail()
  const settings = (port: number) => ({ ...emailEnv(mail.port, `http://localhost:${port}`), ...unlimited })
  app = await startApp(settings)
  invites = await startApp((port) => ({ ...settings(port), SIGNUP: 'invitation' }))
})
test.afterAll(async () => {
  await switchFrame(false).catch(() => {})
  await app?.stop()
  await invites?.stop()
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

/** The flow itself. The header above it is today's, which the new frame replaces (#167 slice 4). */
const axe = async (page: Page) => {
  // The route's loading placeholder can still stand when the page has loaded: check the card, not that.
  await expect(page.locator('.flow-card h1')).toBeVisible()
  return new AxeBuilder({ page }).exclude('body > header').exclude('header').analyze()
}

const PHONE_WITH_KEYBOARD = { height: 380, width: 360 }

/** An account of its own, signed in in this page's browser through the API. */
async function signedInLearner(page: Page) {
  const email = uniqueEmail('member')
  const admin = await adminCookie()
  const made = await api('POST', 'users', { displayName: 'Member', email, password: PASSWORD, role: 'learner', supportMode: 'en', uiLocale: 'en' }, admin)
  expect(made.status, made.body).toBe(201)
  expect((await page.request.post(at('/api/users/login'), { data: { email, password: PASSWORD } })).ok()).toBe(true)
}

/** An invitation that stays open: opening it, and a refused password, use nothing up. */
async function openInvitation() {
  const email = uniqueEmail('open-invite')
  const made = await api('POST', 'users', { displayName: 'Invited', email, role: 'learner', supportMode: 'en', uiLocale: 'en' }, await adminCookie(), invites.port)
  expect(made.status, made.body).toBe(201)
  return linkIn((await mail.to(email))[0])
}

/** A confirmation link and, for an account that has confirmed, a reset link; both still unused. */
async function openLinks(browser: Browser) {
  const unused = uniqueEmail('open-confirm')
  const confirmed = uniqueEmail('open-reset')
  for (const email of [unused, confirmed]) {
    const page = await browser.newPage()
    await signUp(page, email)
    await page.close()
  }
  const confirmation = linkIn((await mail.to(unused))[0])
  const page = await browser.newPage()
  await page.goto(linkIn((await mail.to(confirmed))[0]))
  await page.getByTestId('confirm-address-submit').click()
  await expect(page.getByTestId('confirm-address-done')).toBeVisible()
  await page.goto(at('/en/forgot-password'))
  await page.getByLabel('Email').fill(confirmed)
  await page.getByTestId('forgot-password-submit').click()
  await expect(page.getByTestId('forgot-password-sent')).toBeVisible()
  await page.close()
  return { confirmation, invitation: await openInvitation(), reset: linkIn((await mail.to(confirmed, 2))[1]) }
}

async function expectReachableWithKeyboard(page: Page, address: string, submitTestId: string) {
  await page.setViewportSize(PHONE_WITH_KEYBOARD)
  await page.goto(address)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  const submit = page.getByTestId(submitTestId)
  await submit.scrollIntoViewIfNeeded()
  const box = await submit.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(0)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height).toBeLessThanOrEqual(PHONE_WITH_KEYBOARD.height)

  const first = page.locator('main form :is(input, select, button):not([tabindex="-1"]):not([type=hidden])').first()
  await first.focus()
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

  test('onboarding is today\u2019s page and there is no sign-out page', async ({ page }) => {
    await signedInLearner(page)
    await page.goto(at('/en/onboarding'))
    await expect(page.getByTestId('onboarding-form')).toBeVisible()
    await expect(page.locator('.flow-card')).toHaveCount(0)
    expect((await page.goto(at('/en/sign-out')))?.status()).toBe(404)
  })
})

test.describe('with the frame area on', () => {
  test.beforeAll(() => switchFrame(true))
  test.afterAll(() => switchFrame(false))

  test('the sign-out page asks, staying keeps the session, confirming ends it, all by keyboard', async ({ page }) => {
    await signedInLearner(page)
    await page.goto(at('/en/sign-out'))
    await expect(page.getByRole('heading', { level: 1, name: 'Sign out of Vashabid?' })).toBeVisible()
    await page.getByRole('link', { name: 'Stay signed in' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(at('/en'))
    await expect(page.getByTestId('account-signed-in')).toBeVisible()
    await page.goto(at('/en/sign-out'))
    // Streamed content is revealed after `load` when the service worker (#169) has the files at hand.
    await expect(page.getByTestId('sign-out-confirm')).toBeVisible()
    await page.getByTestId('sign-out-confirm').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('account-signed-out')).toBeVisible()
  })

  test('the card is in the middle of a wide screen, or of the column beside the side panel', async ({ page }) => {
    const centre = async () => {
      const card = (await page.locator('.flow-card').boundingBox())!
      expect(card.width).toBe(440)
      return card.x + card.width / 2
    }
    await page.setViewportSize({ height: 900, width: 800 })
    await page.goto(at('/en/login'))
    await expect(page.locator('.flow-card h1')).toBeVisible()
    expect(Math.abs((await centre()) - 400)).toBeLessThan(10)
    const mark = (await page.locator('.flow-logo svg').boundingBox())!
    const word = (await page.locator('.flow-logo .ds-wordmark').boundingBox())!
    expect(word.x).toBeGreaterThan(mark.x + mark.width - 1)
    await page.setViewportSize({ height: 864, width: 1536 })
    const side = (await page.locator('.flow-side').boundingBox())!
    expect(Math.abs((await centre()) - (side.width + (1536 - side.width) / 2))).toBeLessThan(10)
    // The panel carries the name there.
    await expect(page.locator('.flow-logo')).toBeHidden()
  })

  test('an email without a password says so at the password field', async ({ page }) => {
    await page.goto(at('/en/login'))
    await page.getByLabel('Email').fill('somebody@example.com')
    await page.getByTestId('login-submit').click()
    const summary = page.getByRole('group').filter({ hasText: 'Fix this to go on' })
    await expect(summary).toBeFocused()
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await summary.getByRole('link', { name: 'Enter your password.' }).click()
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
  })

  for (const theme of themes) {
    test(`the card, the title and the side panel follow the tokens of ${theme}`, async ({ browser }) => {
      for (const [width, height] of [[440, 956], [1536, 864]]) {
        const context = await browser.newContext({ viewport: { height, width } })
        await look(context, theme, 'light')
        const page = await context.newPage()
        await page.goto(at('/en/login'))
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        // The page comes in a hidden part first and is shown a moment later; before that its links have no size.
        await expect(page.locator('.flow-card')).toBeVisible()
        // What the page shows, beside an element painted with the theme's tokens directly.
        const seen = await page.evaluate((wide) => {
          const style = (element: Element) => getComputedStyle(element)
          const probe = document.querySelector('.flow-card')!.parentElement!.appendChild(document.createElement('div'))
          probe.style.cssText = wide
            ? 'background:var(--auth-card-bg);border:var(--auth-card-border);box-shadow:var(--auth-card-shadow);padding:var(--auth-card-pad);font-size:var(--text-display)'
            : 'background:transparent;border:0;box-shadow:none;padding:0;font-size:var(--text-display)'
          const of = (element: Element) => [style(element).backgroundColor, style(element).borderTopWidth, style(element).boxShadow, style(element).paddingTop, style(element).paddingLeft]
          const result = {
            card: of(document.querySelector('.flow-card')!),
            size: style(document.querySelector('.flow-title')!).fontSize,
            token: of(probe),
            tokenSize: style(probe).fontSize,
          }
          probe.remove()
          return result
        }, width >= 600)
        expect(seen.card).toEqual(seen.token)
        expect(seen.size).toBe(seen.tokenSize)
        await expect(page.getByRole('complementary', { name: 'About Vashabid' })).toBeVisible({ visible: width >= 1024 })
        for (const link of await page.locator('.flow-foot a, .flow-link-standalone').all()) {
          expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        }
        expect(await page.locator('.flow-foot a').count()).toBe(4)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
        await context.close()
      }
    })
  }

  test('inside the new frame there is one logo and one footer', async ({ page }) => {
    await page.goto(at('/en/login'))
    // The frame of #172 puts a logo above its card and a footer below the page; the flow brings its own.
    await expect(page.locator('.ds-frame[data-shell="auth"] .ds-signed-out .flow-auth')).toHaveCount(1)
    await expect(page.locator('.ds-footer')).toHaveCount(1)
    await expect(page.locator('.ds-signed-out-logo')).toBeHidden()
    await expect(page.locator('.ds-footer')).toBeHidden()
  })

  test('a deleted account is said inside the card', async ({ page }) => {
    await page.goto(at('/en/login?account=deleted'))
    await expect(page.locator('.flow-card').getByTestId('account-deleted')).toBeFocused()
  })

  test('the Bangla sign-in and onboarding pass axe and use the Bangla font', async ({ page }) => {
    for (const address of ['/bn/login', '/bn/onboarding']) {
      if (address.endsWith('onboarding')) await signedInLearner(page)
      await page.goto(at(address))
      await expect(page.locator('.flow-card h1')).toBeVisible()
      expect(await page.locator('.flow-card h1').evaluate((h) => getComputedStyle(h).fontFamily)).toContain('Bengali')
      expect((await axe(page)).violations.map((v) => `${address}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
    }
  })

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
    const summary = page.getByRole('group').filter({ hasText: 'Fix these 2 things to go on' })
    await expect(summary).toBeVisible()
    await expect(summary).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Email')).toBeFocused()
  })

  test('the password can be shown and hidden', async ({ page }) => {
    await page.goto(at('/en/login'))
    await page.getByLabel('Password', { exact: true }).fill('secret-secret')
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
    await page.getByRole('button', { name: 'Show password', pressed: true }).click()
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password')
  })

  test('a wrong password is one notice that says nothing about the address, and the pause', async ({ page }) => {
    await page.goto(at('/en/login'))
    await page.getByLabel('Email').fill(uniqueEmail('nobody'))
    await page.getByLabel('Password', { exact: true }).fill('wrong-password-here')
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('login-error')).toContainText('do not match an account')
    await expect(page.getByTestId('login-error')).toContainText('pauses for 10 minutes')
  })

  test('a reset with the keyboard alone, then the mail link signs in from the new password', async ({ browser, page }) => {
    const email = uniqueEmail('reset')
    const first = await browser.newPage()
    await signUp(first, email)
    await first.goto(linkIn((await mail.to(email))[0]))
    await first.getByTestId('confirm-address-submit').click()
    await expect(first.getByTestId('confirm-address-done')).toBeVisible()
    await first.close()

    await page.goto(at('/en/forgot-password'))
    // Streamed content is revealed after `load` when the service worker (#169) has the files at hand.
    await expect(page.getByLabel('Email')).toBeVisible()
    await page.getByLabel('Email').focus()
    await page.keyboard.type(email)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('forgot-password-sent')).toContainText(email)

    const reset = (await mail.to(email, 2))[1]
    await page.goto(linkIn(reset))
    // Streamed content is revealed after `load` when the service worker (#169) has the files at hand.
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible()
    await page.getByLabel('New password', { exact: true }).focus()
    await page.keyboard.type(NEW_PASSWORD)
    await page.keyboard.press('Enter')
    // The link signs in with the new password and leads home.
    await expect(page).toHaveURL(/\/en\/?$/)
    expect((await (await page.request.get(at('/api/users/me'))).json()).user.email).toBe(email)
  })

  test('an invitation with the keyboard alone', async ({ page }) => {
    await page.goto(await openInvitation())
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome to Vashabid' })).toBeVisible()
    await expect(page.getByTestId('link-for')).toContainText('•••@')
    // Streamed content is revealed after `load` when the service worker (#169) has the files at hand.
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible()
    await page.getByLabel('Password', { exact: true }).focus()
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/en\/onboarding$/)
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
      await expectReachableWithKeyboard(page, at(path), submit)
    })
  }

  test('the flows behind a link, onboarding and sign-out fit 360 px with the keyboard up', async ({ browser, page }) => {
    const links = await openLinks(browser)
    await expectReachableWithKeyboard(page, links.reset, 'new-password-submit')
    await expectReachableWithKeyboard(page, links.invitation, 'new-password-submit')
    await expectReachableWithKeyboard(page, links.confirmation, 'confirm-address-submit')
    await signedInLearner(page)
    await expectReachableWithKeyboard(page, at('/en/onboarding'), 'onboarding-submit')
    await expectReachableWithKeyboard(page, at('/en/sign-out'), 'sign-out-confirm')
  })

  test.describe('axe, 4 themes x light/dark x 440/1536 px', () => {
    test.setTimeout(600_000)
    const pages: { name: string; open: (page: Page, browser: Browser) => Promise<void> }[] = [
      { name: 'sign-in', open: async (page) => void (await page.goto(at('/en/login'))) },
      {
        name: 'sign-in error',
        open: async (page) => {
          await page.goto(at('/en/login'))
          await page.getByTestId('login-submit').click()
          await expect(page.getByRole('group').filter({ hasText: /Fix th(is|ese)/ })).toBeVisible()
        },
      },
      { name: 'sign-up', open: async (page) => void (await page.goto(at('/en/signup'))) },
      {
        name: 'sign-up error',
        open: async (page) => {
          await page.goto(at('/en/signup'))
          await page.getByTestId('signup-submit').click()
          await expect(page.getByRole('group').filter({ hasText: 'Fix' })).toBeVisible()
        },
      },
      { name: 'forgot', open: async (page) => void (await page.goto(at('/en/forgot-password'))) },
      {
        name: 'forgot error',
        open: async (page) => {
          await page.goto(at('/en/forgot-password'))
          await page.getByLabel('Email').fill('not-an-address')
          await page.getByTestId('forgot-password-submit').click()
          await expect(page.getByRole('group').filter({ hasText: /Fix th(is|ese)/ })).toBeVisible()
        },
      },
      { name: 'dead reset link', open: async (page) => void (await page.goto(at('/en/reset-password?token=a'))) },
      { name: 'dead invitation', open: async (page) => void (await page.goto(at('/en/invitation?token=a'))) },
      { name: 'dead confirm link', open: async (page) => void (await page.goto(at('/en/confirm-address?token=a'))) },
      { name: 'reset done', open: async (page) => void (await page.goto(at('/en/reset-password?done=1'))) },
    ]
    let links: Awaited<ReturnType<typeof openLinks>>
    test.beforeAll(async ({ browser }) => void (links = await openLinks(browser)))

    const refusedPassword = async (page: Page, address: string) => {
      await page.goto(address)
      await page.locator('input[name="password"]').fill('short')
      await page.getByTestId('new-password-submit').click()
      await expect(page.getByRole('group').filter({ hasText: /Fix th(is|ese)/ })).toBeVisible()
    }
    pages.push(
      { name: 'reset', open: async (page) => void (await page.goto(links.reset)) },
      { name: 'reset error', open: (page) => refusedPassword(page, links.reset) },
      { name: 'invitation', open: async (page) => void (await page.goto(links.invitation)) },
      { name: 'invitation error', open: (page) => refusedPassword(page, links.invitation) },
      { name: 'confirm', open: async (page) => void (await page.goto(links.confirmation)) },
    )

    for (const theme of themes) {
      for (const mode of modes) {
        for (const size of sizes) {
          test(`${theme} ${mode} ${size.width}`, async ({ browser }) => {
            const context = await browser.newContext({ viewport: size })
            await look(context, theme, mode)
            const page = await context.newPage()
            for (const flow of pages) {
              await flow.open(page, browser)
              const found = await axe(page)
              expect(found.violations.map((v) => `${flow.name}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
            }
            await context.close()
          })
        }
      }
    }

    // The account's own look wins over the cookies, so these set it on the account.
    test('onboarding, its error state and sign-out', async ({ browser }) => {
      for (const size of sizes) {
        const context = await browser.newContext({ viewport: size })
        const page = await context.newPage()
        await signedInLearner(page)
        const id = (await (await page.request.get(at('/api/users/me'))).json()).user.id
        for (const theme of themes) {
          for (const mode of modes) {
            expect((await page.request.patch(at(`/api/users/${id}`), { data: { colorMode: mode, theme } })).ok()).toBe(true)
            const clean = async (name: string) => {
              await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
              const found = await axe(page)
              expect(found.violations.map((v) => `${theme} ${mode} ${size.width} ${name}: ${v.id} ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join(' | ')}`)).toEqual([])
            }
            await page.goto(at('/en/onboarding'))
            await clean('onboarding')
            await page.getByRole('radiogroup', { name: 'Also show a second language' }).getByRole('radio', { name: 'English' }).check()
            await page.getByTestId('onboarding-submit').click()
            await expect(page.getByRole('group').filter({ hasText: /Fix th(is|ese)/ })).toBeVisible()
            await clean('onboarding error')
            await page.goto(at('/en/sign-out'))
            await clean('sign-out')
          }
        }
        await context.close()
      }
    })
  })
})
