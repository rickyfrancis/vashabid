import { expect, test, type Browser, type Page } from '@playwright/test'

import { emailEnv } from '../../src/features/account-links/test-support/env'
import { catchMail, type CaughtEmail } from '../../src/test/mail-catcher'
import { hasBuild, send, startApp } from './support/app-server'

// A server of its own that sends its emails to a catcher in this process.
test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

const PASSWORD = 'a-long-enough-password'
const NEW_PASSWORD = 'another-long-password'
const unlimited = { EMAIL_LIMIT_PER_ADDRESS: '1000', EMAIL_LIMIT_PER_DAY: '100000', EMAIL_LIMIT_PER_VISITOR: '1000' }

let app: Awaited<ReturnType<typeof startApp>>
let mail: Awaited<ReturnType<typeof catchMail>>

test.beforeAll(async () => {
  mail = await catchMail()
  app = await startApp((port) => ({ ...emailEnv(mail.port, `http://localhost:${port}`), ...unlimited }))
})
test.afterAll(async () => {
  await app?.stop()
  await mail?.close()
})
test.afterEach(() => mail.setMood('accepts'))

const at = (path: string) => `http://localhost:${app.port}${path}`
const uniqueEmail = (label: string) => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
const linkIn = ({ text }: CaughtEmail) => /https?:\S+/.exec(text)?.[0] ?? ''
const token = (link: string) => new URL(link).searchParams.get('token') ?? ''

async function signUp(page: Page, locale: 'bn' | 'en', email: string) {
  await page.goto(at(`/${locale}/signup`))
  await page.locator('input[name="displayName"]').fill('Mail Learner')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page).toHaveURL(new RegExp(`/${locale}/onboarding$`))
}

async function signIn(page: Page, locale: 'bn' | 'en', email: string, password: string) {
  await page.goto(at(`/${locale}/login`))
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByTestId('login-submit').click()
}

async function askForLink(page: Page, locale: 'bn' | 'en', email: string) {
  await page.goto(at(`/${locale}/forgot-password`))
  await page.locator('input[name="email"]').fill(email)
  await page.getByTestId('forgot-password-submit').click()
  await expect(page.getByTestId('forgot-password-sent')).toBeVisible()
}

/** An account with a confirmed address, made by going through it all. */
async function confirmedLearner(browser: Browser, label: string) {
  const email = uniqueEmail(label)
  const page = await browser.newPage()
  await signUp(page, 'en', email)
  await page.goto(linkIn((await mail.to(email))[0]))
  await page.getByTestId('confirm-address-submit').click()
  await expect(page.getByTestId('confirm-address-done')).toBeVisible()
  await page.close()
  return email
}

const texts = {
  bn: { changed: 'আপনার ভাষাবিদের পাসওয়ার্ড বদলানো হয়েছে', confirm: 'ভাষাবিদের জন্য আপনার ইমেইল ঠিকানা নিশ্চিত করুন', reset: 'ভাষাবিদের জন্য নতুন পাসওয়ার্ড দিন' },
  en: { changed: 'Your Vashabid password was changed', confirm: 'Confirm your email address for Vashabid', reset: 'Set a new password for Vashabid' },
}

for (const locale of ['en', 'bn'] as const) {
  test(`a learner signs up, confirms, forgets the password, sets a new one and signs in (${locale})`, async ({ page }) => {
    const email = uniqueEmail(`journey-${locale}`)
    await signUp(page, locale, email)
    const reminder = page.getByTestId('confirm-address-reminder')
    await expect(reminder).toContainText(email)

    const [confirmation] = await mail.to(email)
    expect(confirmation.subject).toBe(texts[locale].confirm)
    expect(confirmation.html).toContain(`<html lang="${locale}">`)
    await page.goto(linkIn(confirmation))
    await expect(reminder).toBeVisible()
    await page.getByTestId('confirm-address-submit').click()
    await expect(page.getByTestId('confirm-address-done')).toBeVisible()
    await expect(page).not.toHaveURL(/token/)
    await expect(reminder).toHaveCount(0)

    await page.getByTestId('logout').click()
    await expect(page.getByTestId('account-signed-out')).toBeVisible()
    await page.goto(at(`/${locale}/login`))
    await page.getByTestId('forgot-password-link').click()
    await expect(page).toHaveURL(new RegExp(`/${locale}/forgot-password$`))
    await page.locator('input[name="email"]').fill(email)
    await page.getByTestId('forgot-password-submit').click()
    await expect(page.getByTestId('forgot-password-sent')).toContainText(email)

    const reset = (await mail.to(email, 2))[1]
    expect(reset.subject).toBe(texts[locale].reset)
    await page.goto(linkIn(reset))
    // The form names the account the link is for, masked (#170).
    await expect(page.getByTestId('link-for')).toContainText(`${email[0]}•••@${email.split('@')[1]}`)
    await page.locator('input[name="password"]').fill(NEW_PASSWORD)
    await page.getByTestId('new-password-submit').click()
    // Setting the password signs in, and leads to the account's home instead of to the sign-in form (#170).
    await expect(page.getByTestId('account-signed-in')).toBeVisible()
    await expect(page).not.toHaveURL(/token|reset-password/)
    expect((await mail.to(email, 3))[2].subject).toBe(texts[locale].changed)

    await page.context().clearCookies()
    await signIn(page, locale, email, PASSWORD)
    await expect(page.getByTestId('login-error')).toBeVisible()
    await signIn(page, locale, email, NEW_PASSWORD)
    await expect(page.getByTestId('account-signed-in')).toBeVisible()
  })
}

test('setting a new password signs out every other browser, and signs in the one it happens in (#170)', async ({ browser, page }) => {
  const email = await confirmedLearner(browser, 'signed-out')
  const other = await (await browser.newContext()).newPage()
  for (const device of [page, other]) {
    await signIn(device, 'en', email, PASSWORD)
    await expect(device.getByTestId('account-signed-in')).toBeVisible()
  }

  await askForLink(page, 'en', email)
  await page.goto(linkIn((await mail.to(email, 2))[1]))
  await page.locator('input[name="password"]').fill(NEW_PASSWORD)
  await page.getByTestId('new-password-submit').click()

  // Left the page of the link: the browser was signed in before, so only this shows that the new password is set.
  await expect(page).not.toHaveURL(/reset-password/)
  await expect(page.getByTestId('account-signed-in')).toBeVisible()
  await other.goto(at('/en'))
  await expect(other.getByTestId('account-signed-out')).toBeVisible()
  await other.context().close()
})

test('the page says the same for an address with an account, without one and one that is not confirmed', async ({ browser, page }) => {
  const unconfirmed = uniqueEmail('unconfirmed')
  const signUpPage = await browser.newPage()
  await signUp(signUpPage, 'en', unconfirmed)
  await signUpPage.close()
  const answers = []
  for (const email of [await confirmedLearner(browser, 'known'), uniqueEmail('nobody'), unconfirmed]) {
    await askForLink(page, 'en', email)
    answers.push((await page.locator('main').innerText()).replaceAll(email, '<address>'))
  }

  expect(new Set(answers).size).toBe(1)
})

test('a used, a replaced and a made-up link say what to do next', async ({ browser, page }) => {
  const email = await confirmedLearner(browser, 'dead-links')
  const used = linkIn((await mail.to(email))[0])
  await askForLink(page, 'en', email)
  await askForLink(page, 'en', email)
  const replaced = linkIn((await mail.to(email, 3))[1])

  for (const link of [replaced, at('/en/reset-password?token=made-up'), at('/en/reset-password'), at(`/en/reset-password?token=${token(used)}`)]) {
    await page.goto(link)
    await expect(page.getByTestId('dead-link')).toBeVisible()
    await expect(page.locator('input[name="password"]')).toHaveCount(0)
  }
  await page.getByTestId('dead-link').getByRole('link').click()
  await expect(page).toHaveURL(/\/en\/forgot-password$/)

  for (const link of [used, at('/en/confirm-address?token=made-up'), at('/en/confirm-address')]) {
    await page.goto(link)
    await expect(page.getByTestId('dead-link')).toBeVisible()
    await expect(page.getByTestId('confirm-address-submit')).toHaveCount(0)
  }
  await page.getByTestId('dead-link').getByRole('link').click()
  await expect(page).toHaveURL(/\/en\/login$/)
})

test('a link used in another tab meanwhile says so after the button', async ({ browser, page }) => {
  const email = await confirmedLearner(browser, 'two-tabs')
  await askForLink(page, 'en', email)
  const link = linkIn((await mail.to(email, 2))[1])
  const other = await page.context().newPage()
  for (const tab of [page, other]) await tab.goto(link)

  for (const tab of [page, other]) {
    await tab.locator('input[name="password"]').fill(NEW_PASSWORD)
    await tab.getByTestId('new-password-submit').click()
  }

  await expect(page).not.toHaveURL(/reset-password/)
  await expect(page.getByTestId('account-signed-in')).toBeVisible()
  await expect(other.getByTestId('dead-link')).toBeVisible()
})

test('a short password is refused, and the link still works', async ({ browser, page }) => {
  const email = await confirmedLearner(browser, 'short-password')
  await askForLink(page, 'en', email)
  await page.goto(linkIn((await mail.to(email, 2))[1]))

  await page.locator('input[name="password"]').fill('short')
  await page.getByTestId('new-password-submit').click()
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible()
  await page.locator('input[name="password"]').fill(NEW_PASSWORD)
  await page.getByTestId('new-password-submit').click()

  await expect(page.getByTestId('account-signed-in')).toBeVisible()
})

test('the reminder sends the link again', async ({ page }) => {
  const email = uniqueEmail('reminded')
  await signUp(page, 'en', email)
  await mail.to(email)
  await page.goto(at('/en/words'))

  await page.getByTestId('confirm-address-reminder').getByRole('button').click()

  await expect(page.getByTestId('confirm-address-reminder')).toContainText('on its way')
  const [first, second] = (await mail.to(email, 2)).map(linkIn)
  expect(second).not.toBe(first)
})

test('the link starts with the configured address, whatever address the request came to', async ({ browser, page }) => {
  const email = await confirmedLearner(browser, 'other-host')

  await page.goto(`http://127.0.0.1:${app.port}/en/forgot-password`)
  await page.locator('input[name="email"]').fill(email)
  await page.getByTestId('forgot-password-submit').click()

  expect(linkIn((await mail.to(email, 2))[1])).toMatch(new RegExp(`^http://localhost:${app.port}/en/reset-password\\?token=`))
})

test("the pages with a token tell nobody about it", async ({ page }) => {
  for (const path of ['/en/reset-password', '/bn/reset-password', '/en/confirm-address', '/bn/confirm-address', '/en/invitation', '/bn/invitation']) {
    const { headers } = await send(app.port, `${path}?token=secret`)
    expect(headers['referrer-policy'], path).toBe('no-referrer')
    expect(headers['x-robots-tag'], path).toBe('noindex, nofollow')
    expect(headers['cache-control'], path).toContain('no-store')
  }

  const asked: { referer?: string; url: string }[] = []
  page.on('request', (request) => asked.push({ referer: request.headers().referer, url: request.url() }))
  await page.goto(at('/en/reset-password?token=secret'))
  await page.getByTestId('dead-link').getByRole('link').click()
  await expect(page).toHaveURL(/forgot-password$/)
  expect(asked.filter(({ url }) => !url.startsWith(at('/')))).toEqual([])
  expect(asked.filter(({ referer }) => referer?.includes('secret'))).toEqual([])
})

test("an editor's forgotten password in the admin area gets the same link", async ({ page }) => {
  const before = mail.emails.length
  await page.goto(at('/admin/forgot'))
  await page.locator('input[name="email"]').fill('admin@vashabid.local')
  await page.locator('button[type="submit"]').click()

  const [email] = await mail.to('admin@vashabid.local')
  expect(mail.emails.length).toBe(before + 1)
  expect(linkIn(email)).toContain(`http://localhost:${app.port}/en/reset-password?token=`)
})

for (const [mood, says] of [
  ['silent', 'never answers'],
  ['refuses', 'refuses every email'],
] as const) {
  test(`a mail server that ${says} holds nobody up`, async ({ page }) => {
    const email = uniqueEmail(mood)
    mail.setMood(mood)
    const calls = mail.connections()

    const start = Date.now()
    await signUp(page, 'en', email)
    await askForLink(page, 'en', email)
    await page.getByTestId('confirm-address-reminder').getByRole('button').click()
    await expect(page.getByTestId('confirm-address-reminder')).toContainText('on its way')

    // Far less than the 15 seconds the app gives a mail server.
    expect(Date.now() - start).toBeLessThan(10_000)
    expect(mail.connections()).toBeGreaterThan(calls)
    expect(mail.emails.filter(({ to }) => to.includes(email))).toEqual([])
  })
}

test('the limits count the site and the admin area together, and the page says the same over them', async ({ page }) => {
  const limited = await startApp((port) => ({ ...emailEnv(mail.port, `http://localhost:${port}`), EMAIL_LIMIT_PER_DAY: '100000' }))
  try {
    const home = `http://localhost:${limited.port}`
    const email = uniqueEmail('limited')
    await page.goto(`${home}/en/signup`)
    await page.locator('input[name="displayName"]').fill('Mail Learner')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(PASSWORD)
    await page.getByTestId('signup-submit').click()
    await expect(page).toHaveURL(/onboarding$/)
    await page.goto(linkIn((await mail.to(email))[0]))
    await page.getByTestId('confirm-address-submit').click()
    await expect(page.getByTestId('confirm-address-done')).toBeVisible()

    // Three emails an hour to one address: the first was the confirmation.
    const ask = () => page.request.post(`${home}/api/users/forgot-password`, { data: { email } })
    expect((await ask()).status()).toBe(200)
    await mail.to(email, 2)
    const answers = []
    for (let count = 0; count < 2; count++) {
      await page.goto(`${home}/en/forgot-password`)
      await page.locator('input[name="email"]').fill(email)
      await page.getByTestId('forgot-password-submit').click()
      await expect(page.getByTestId('forgot-password-sent')).toBeVisible()
      answers.push(await page.locator('main').innerText())
    }
    await mail.to(email, 3)
    expect((await ask()).status()).toBe(200)

    expect(answers[1]).toBe(answers[0])
    // Sent after the answer: an email over the limit would be here by now.
    await page.waitForTimeout(1500)
    expect(mail.emails.filter(({ to }) => to.includes(email))).toHaveLength(3)
  } finally {
    await limited.stop()
  }
})

test('the log names no address, link or token', async ({ browser, page }) => {
  const email = await confirmedLearner(browser, 'logged')
  await askForLink(page, 'en', email)
  const reset = linkIn((await mail.to(email, 2))[1])
  await page.goto(reset)
  mail.setMood('refuses')
  await page.locator('input[name="password"]').fill(NEW_PASSWORD)
  await page.getByTestId('new-password-submit').click()
  await expect(page.getByTestId('account-signed-in')).toBeVisible()

  await expect.poll(() => app.output()).toContain('An email could not be sent')
  expect(app.output()).not.toMatch(/@example\.com|token=/)
  expect(app.output()).not.toContain(token(reset))
})

test('a half-filled set of settings stops the app at start, by name', async () => {
  await expect(startApp({ ...emailEnv(mail.port), SMTP_PASSWORD: '' })).rejects.toThrow(/exit code 1:[\s\S]*missing: SMTP_PASSWORD/)
})

test.describe('without email settings', () => {
  test('nothing of this shows', async ({ page }) => {
    const plain = await startApp(Object.fromEntries(Object.keys(emailEnv(0)).map((name) => [name, ''])))
    try {
      const home = `http://localhost:${plain.port}`
      for (const path of ['forgot-password', 'reset-password?token=a', 'confirm-address?token=a', 'invitation?token=a']) {
        await page.goto(`${home}/en/${path}`)
        await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
      }
      await page.goto(`${home}/en/login`)
      await expect(page.getByTestId('login-form')).toBeVisible()
      await expect(page.getByTestId('forgot-password-link')).toHaveCount(0)
      await page.locator('input[name="email"]').fill('learner@vashabid.local')
      await page.locator('input[name="password"]').fill('seeded-learner-password')
      await page.getByTestId('login-submit').click()
      await expect(page.getByTestId('account-signed-in')).toBeVisible()
      await expect(page.getByTestId('confirm-address-reminder')).toHaveCount(0)
    } finally {
      await plain.stop()
    }
  })
})
