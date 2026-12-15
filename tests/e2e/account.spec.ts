import { readFile } from 'node:fs/promises'

import { expect, test, type Page } from '@playwright/test'

import { policyErrors } from './support/policy-errors'

const PASSWORD = 'a-long-enough-password'

const texts = {
  bn: {
    addWord: 'আমার শব্দভান্ডারে যোগ করুন',
    confirm: 'আমি বুঝেছি যে আমার অ্যাকাউন্ট ও আমার তথ্য স্থায়ীভাবে মুছে যাবে।',
    delete: 'আমার অ্যাকাউন্ট মুছুন',
    deleted: 'আপনার অ্যাকাউন্ট ও আপনার তথ্য মুছে ফেলা হয়েছে।',
    download: 'আমার তথ্য ডাউনলোড করুন',
    finality: 'এটি আর ফেরানো যাবে না।',
    heading: 'আপনার অ্যাকাউন্ট মুছুন',
    password: 'আপনার পাসওয়ার্ড',
    vocabulary: 'শব্দভান্ডার',
    wrongPassword: 'এটি আপনার পাসওয়ার্ড নয়। কিছুই মোছা হয়নি।',
  },
  en: {
    addWord: 'Add to my vocabulary',
    confirm: 'I understand that my account and my data are deleted for good.',
    delete: 'Delete my account',
    deleted: 'Your account and your data are deleted.',
    download: 'Download my data',
    finality: "This can't be undone.",
    heading: 'Delete your account',
    password: 'Your password',
    vocabulary: 'vocabulary',
    wrongPassword: 'That is not your password. Nothing was deleted.',
  },
} as const

type Locale = keyof typeof texts

async function signUp(page: Page, locale: Locale): Promise<string> {
  const email = `account-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto(`/${locale}/signup`)
  await page.locator('input[name="displayName"]').fill('Leaving Learner')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(new RegExp(`/${locale}$`))
  return email
}

async function logIn(page: Page, locale: Locale, email: string) {
  await page.goto(`/${locale}/login`)
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(PASSWORD)
  await page.getByTestId('login-submit').click()
}

for (const locale of ['en', 'bn'] as const) {
  const t = texts[locale]

  test(`${locale}: a learner downloads their data, then deletes their account and is signed out everywhere`, async ({
    browser,
    page,
  }) => {
    const errors = policyErrors(page.context())
    const email = await signUp(page, locale)
    await page.goto(`/${locale}/words/sein`)
    await page.getByRole('button', { name: t.addWord }).click()
    await expect(page.getByTestId('vocabulary-status')).toBeVisible()

    await page.getByTestId('feedback-disclosure').click()
    await page.locator('textarea[name="message"]').fill('The second example is missing a comma.')
    await page.getByTestId('feedback-submit').click()
    await expect(page.getByTestId('feedback-success')).toBeVisible()

    const elsewhere = await (await browser.newContext()).newPage()
    await logIn(elsewhere, locale, email)
    await expect(elsewhere.getByTestId('account-signed-in')).toBeVisible()

    // The download.
    await page.goto(`/${locale}/settings`)
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: t.download }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toMatch(/^vashabid-data-\d{4}-\d\d-\d\d\.json$/)
    const text = await readFile(await download.path(), 'utf8')
    const data = JSON.parse(text)
    expect(data.account).toMatchObject({ displayName: 'Leaving Learner', email, uiLocale: locale })
    expect(data.learnerProfile).toHaveLength(1)
    expect(data.vocabulary).toEqual([expect.objectContaining({ word: expect.objectContaining({ headword: 'sein' }) })])
    expect(data.feedback).toEqual([
      expect.objectContaining({ contentType: 'word', message: 'The second example is missing a comma.', relatedSlug: 'sein' }),
    ])
    expect(text).not.toMatch(/password|"hash"|"salt"|"sessions"|"role"/i)

    // What goes, and that it is for good, is said before the form and read out with its button.
    const form = page.getByRole('form', { name: t.heading })
    const button = form.getByRole('button', { name: t.delete })
    await expect(button).toHaveAccessibleDescription(new RegExp(t.vocabulary))
    await expect(button).toHaveAccessibleDescription(new RegExp(t.finality))

    await form.getByLabel(t.password).fill('not-the-password')
    await form.getByRole('checkbox', { name: t.confirm }).check()
    await button.click()
    await expect(form.getByRole('alert')).toHaveText(t.wrongPassword)
    await expect(form.getByLabel(t.password)).toHaveAccessibleDescription(t.wrongPassword)
    await elsewhere.reload()
    await expect(elsewhere.getByTestId('account-signed-in')).toBeVisible()

    // With the keyboard alone.
    await form.getByLabel(t.password).focus()
    await page.keyboard.type(PASSWORD)
    await page.keyboard.press('Tab')
    await expect(form.getByRole('checkbox', { name: t.confirm })).toBeFocused()
    await page.keyboard.press('Space')
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')

    const notice = page.getByRole('status').filter({ hasText: t.deleted })
    await expect(notice).toBeVisible()
    await expect(notice).toBeFocused()
    expect(new URL(page.url()).pathname).toBe(`/${locale}`)
    await expect(page.getByTestId('account-signed-out')).toBeVisible()
    expect(errors).toEqual([])

    await elsewhere.reload()
    await expect(elsewhere.getByTestId('account-signed-out')).toBeVisible()
    await logIn(elsewhere, locale, email)
    await expect(elsewhere.getByTestId('login-error')).toBeVisible()
    await elsewhere.context().close()
  })
}

/** What fits a file: the browser loads and runs nothing for it, and takes its type as given. */
const FILE_HEADERS = {
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'permissions-policy': 'camera=(), geolocation=(), microphone=()',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
}

test('the download is for the signed-in learner only and is not kept in a cache', async ({ page }) => {
  await page.goto('/en/settings')
  await expect(page.getByRole('link', { name: texts.en.download })).toHaveCount(0)
  await expect(page.getByRole('form', { name: texts.en.heading })).toHaveCount(0)

  const refused = await page.request.get('/en/settings/data', { maxRedirects: 0 })
  expect(refused.status()).toBe(303)
  expect(refused.headers().location).toMatch(/\/en\/login$/)
  expect(refused.headers()).toMatchObject(FILE_HEADERS)

  await signUp(page, 'en')
  const response = await page.request.get('/en/settings/data')
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toBe('private, no-store')
  expect(response.headers()['content-type']).toContain('application/json')
  expect(response.headers()['content-disposition']).toMatch(/^attachment; filename="vashabid-data-/)
  expect(response.headers()).toMatchObject(FILE_HEADERS)
})
