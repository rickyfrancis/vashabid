
import { expect, test } from '@playwright/test'
import { decodeJwt } from 'jose'

import { hasBuild, startApp } from './support/app-server'

// Seeded by `src/lib/payload/seed/data/users.ts`, so these credentials exist in
// every environment the suite runs against.
const LEARNER = {
  email: 'learner@vashabid.local',
  password: 'seeded-learner-password',
}

const PASSWORD = 'a-long-enough-password'

/** A fresh address per run, so signup specs never collide with each other. */
function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
}

async function signIn(
  page: import('@playwright/test').Page,
  credentials = LEARNER,
) {
  await page.goto('/en/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(credentials.email)
  await page.getByLabel('Password').fill(credentials.password)
  await page.getByTestId('login-submit').click()
}

test('a visitor can create an account and lands on onboarding', async ({
  page,
}) => {
  await page.goto('/en/signup')

  await page.getByRole('textbox', { name: 'Display name' }).fill('New Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('signup'))
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()

  await expect(page).toHaveURL(/\/en\/onboarding$/)
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  // Signing up signs you in, so the header should already show the account.
  await expect(page.getByTestId('account-signed-in')).toBeVisible()
})

test('signing up with an existing email is refused inline', async ({ page }) => {
  await page.goto('/en/signup')

  await page.getByRole('textbox', { name: 'Display name' }).fill('Duplicate')
  await page.getByRole('textbox', { name: 'Email' }).fill(LEARNER.email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()

  await expect(
    page.getByText(
      'An account with this email already exists. Try signing in instead.',
    ),
  ).toBeVisible()
  // The typed name survives the rejection.
  await expect(page.getByRole('textbox', { name: 'Display name' })).toHaveValue(
    'Duplicate',
  )
})

test('a short password is refused by the server', async ({ page }) => {
  await page.goto('/en/signup')

  await page.getByRole('textbox', { name: 'Display name' }).fill('Short')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('short'))
  // Long enough to clear the browser's own check, short enough to fail ours.
  await page.getByLabel('Password').fill('shortpw')
  await page.getByTestId('signup-submit').click()

  await expect(page.getByText('Use at least 10 characters.')).toBeVisible()
})

test('a learner can sign in and out again', async ({ page }) => {
  await signIn(page)

  await expect(page.getByTestId('account-signed-in')).toBeVisible()

  await page.getByTestId('logout').click()

  await expect(page.getByTestId('account-signed-out')).toBeVisible()
  await expect(page.getByTestId('account-signed-in')).toHaveCount(0)
})

test('bad credentials are refused without saying which half was wrong', async ({
  page,
}) => {
  await signIn(page, { email: LEARNER.email, password: 'not-the-password' })

  await expect(page.getByTestId('login-error')).toBeVisible()
  await expect(page.getByTestId('login-error')).toContainText(
    'do not match an account',
  )
  await expect(page.getByTestId('account-signed-in')).toHaveCount(0)
})

test('an unknown email fails exactly like a wrong password', async ({
  page,
}) => {
  await signIn(page, {
    email: uniqueEmail('nobody'),
    password: 'not-the-password',
  })

  // Same message, so the form cannot be used to discover who has an account.
  await expect(page.getByTestId('login-error')).toContainText(
    'do not match an account',
  )
})

test('onboarding refuses anonymous visitors', async ({ page }) => {
  await page.goto('/en/onboarding')

  await expect(page).toHaveURL(/\/en\/login$/)
})

test('a signed-in learner is sent away from signup and login', async ({
  page,
}) => {
  await signIn(page)
  await expect(page.getByTestId('account-signed-in')).toBeVisible()

  await page.goto('/en/login')
  await expect(page).toHaveURL(/\/en$/)

  await page.goto('/en/signup')
  await expect(page).toHaveURL(/\/en$/)
})

test('signing out ends the session on the server, not just in the browser', async ({
  page,
}) => {
  await signIn(page)
  await page.getByTestId('logout').click()
  await expect(page.getByTestId('account-signed-out')).toBeVisible()

  // Sessions are enabled, so a revoked token must be refused even though the
  // browser has simply dropped the cookie.
  await page.goto('/en/onboarding')
  await expect(page).toHaveURL(/\/en\/login$/)
})

test('anonymous visitors can still browse public content', async ({ page }) => {
  await page.goto('/en/words')

  await expect(page.getByTestId('account-signed-out')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await page.goto('/en/words/der-mann')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('the sign-in page works in Bangla', async ({ page }) => {
  await page.goto('/bn/login')

  await expect(page.getByTestId('login-form')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'আবার স্বাগতম',
  )
})

test('learner profiles are unreadable to anonymous callers', async ({
  request,
}) => {
  const response = await request.get('/api/learner-profiles?limit=1')

  expect(response.status()).toBe(403)
})

test.describe('with a limit of two failed sign-ins', () => {
  test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

  test('a visitor who fails more is told to wait, on the sign-in page and in the admin area', async ({ page }) => {
    const app = await startApp({ LOGIN_RATE_LIMIT: '2', LOGIN_RATE_LIMIT_WINDOW_MS: '600000' })
    const site = `http://localhost:${app.port}`
    const signInHere = async (locale: 'bn' | 'en', { email, password }: typeof LEARNER) => {
      await page.goto(`${site}/${locale}/login`)
      await page.locator('input[name="email"]').fill(email)
      await page.locator('input[name="password"]').fill(password)
      await page.getByTestId('login-submit').click()
    }
    const error = page.getByTestId('login-error')

    try {
      // Nobody has these addresses, so no account is locked.
      for (const name of ['first', 'second']) {
        await signInHere('en', { email: uniqueEmail(name), password: 'not-the-password' })
        await expect(error).toHaveText('That email and password do not match an account. After several wrong tries, signing in pauses for 10 minutes.')
      }

      await signInHere('en', LEARNER)
      await expect(error).toHaveText('That is a lot of attempts in a short time. Please try again in a few minutes.')
      await signInHere('bn', LEARNER)
      await expect(error).toHaveText('অল্প সময়ে অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।')

      await page.goto(`${site}/admin/login`)
      await page.getByLabel('Email').fill('admin@vashabid.local')
      await page.getByLabel('Password').fill('change-me-in-development')
      await page.getByRole('button', { name: 'Login' }).click()
      await expect(page.getByText('Too many sign-in attempts. Please try again later.')).toBeVisible()
    } finally {
      await app.stop()
    }
  })
})

for (const [scheme, focus] of [['light', 'rgb(37, 99, 235)'], ['dark', 'rgb(147, 197, 253)']] as const) {
  test(`a focused field shows the focus border (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/en/login')
    const email = page.getByRole('textbox', { name: 'Email' })

    await email.focus()

    await expect(email).toHaveCSS('border-top-color', focus)
  })
}

test('after five wrong passwords even the right one fails, and every failure says that signing in pauses (#166)', async ({ browser, page }) => {
  const email = uniqueEmail('locked')
  const admin = await browser.newContext()
  try {
    await admin.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
    const created = await admin.request.post('/api/users', {
      data: { accountStatus: 'active', displayName: 'Locked learner', email, password: PASSWORD, role: 'learner', supportMode: 'en', uiLocale: 'en' },
    })
    expect(created.status()).toBe(201)
  } finally {
    await admin.close()
  }
  const pause = 'After several wrong tries, signing in pauses for 10 minutes.'

  await signIn(page, { email, password: 'not-the-password' })
  await expect(page.getByTestId('login-error')).toContainText(pause)
  for (let attempt = 1; attempt < 5; attempt += 1) {
    await page.getByLabel('Password').fill('not-the-password')
    // The message of the try before is still there: wait for the answer to this one.
    const answered = page.waitForResponse((response) => response.request().method() === 'POST')
    await page.getByTestId('login-submit').click()
    await answered
    await expect(page.getByTestId('login-error')).toContainText(pause)
  }

  await signIn(page, { email, password: PASSWORD })
  await expect(page.getByTestId('login-error')).toContainText(`do not match an account. ${pause}`)
  await expect(page.getByTestId('account-signed-in')).toHaveCount(0)
})

test.describe('a learner who comes back', () => {
  test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

  test('two days later has the session renewed for 30 days, keeping its cookie flags (#166)', async ({ browser }) => {
    test.slow()
    const DAY = 86_400
    // Two servers on the same database, the second as if two days later. A cookie is the same for every port.
    const [today, later] = await Promise.all([
      startApp({}),
      startApp({ CLOCK_AHEAD_MS: String(2 * DAY * 1000), NODE_OPTIONS: '--import ./tests/e2e/support/clock-ahead.mjs' }),
    ])
    const context = await browser.newContext()
    try {
      const page = await context.newPage()
      await page.goto(`http://localhost:${today.port}/en/login`)
      await page.getByRole('textbox', { name: 'Email' }).fill(LEARNER.email)
      await page.getByLabel('Password').fill(LEARNER.password)
      await page.getByTestId('login-submit').click()
      await expect(page.getByTestId('account-signed-in')).toBeVisible()
      const [signedIn] = (await context.cookies()).filter(({ name }) => name === 'payload-token')
      const { exp, iat } = decodeJwt(signedIn.value)
      expect((exp! - iat!) / DAY).toBe(30)

      // The same day, nothing is renewed.
      const asked: string[] = []
      page.on('request', (request) => request.method() === 'POST' && asked.push(new URL(request.url()).pathname))
      await page.goto(`http://localhost:${today.port}/en`)
      await page.waitForLoadState('networkidle')
      expect(asked).toEqual([])

      const renewal = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/en/session')
      await page.goto(`http://localhost:${later.port}/en`)
      expect((await renewal).status()).toBe(200)
      const [renewed] = (await context.cookies()).filter(({ name }) => name === 'payload-token')
      const fresh = decodeJwt(renewed.value)
      expect(fresh.iat!).toBeGreaterThanOrEqual(iat! + 2 * DAY - 60)
      expect((fresh.exp! - fresh.iat!) / DAY).toBe(30)
      expect({ httpOnly: renewed.httpOnly, sameSite: renewed.sameSite, secure: renewed.secure }).toEqual({ httpOnly: signedIn.httpOnly, sameSite: signedIn.sameSite, secure: signedIn.secure })
      await page.reload()
      await expect(page.getByTestId('account-signed-in')).toBeVisible()
    } finally {
      await context.close()
      await Promise.all([today.stop(), later.stop()])
    }
  })
})
