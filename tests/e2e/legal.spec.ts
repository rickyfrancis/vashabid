import { expect, test, type Page } from '@playwright/test'

import { hasBuild, startApp } from './support/app-server'
import { policyErrors } from './support/policy-errors'

const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }

const operator = {
  OPERATOR_ADDRESS: 'Example Street 1 | 12345 Example Town | Germany',
  OPERATOR_EMAIL: 'contact@example.com',
  OPERATOR_NAME: 'Erika Mustermann',
}

const pages = {
  bn: [
    { heading: 'গোপনীয়তা নীতি', path: 'privacy', sections: 13 },
    { heading: 'আইনি তথ্য (Impressum)', path: 'legal-notice', sections: 2 },
    { heading: 'ব্যবহারের শর্ত', path: 'terms', sections: 6 },
  ],
  en: [
    { heading: 'Privacy policy', path: 'privacy', sections: 13 },
    { heading: 'Legal notice (Impressum)', path: 'legal-notice', sections: 2 },
    { heading: 'Terms of use', path: 'terms', sections: 6 },
  ],
}

const footerLink = (page: Page, name: string) => page.getByTestId('site-footer').getByRole('link', { exact: true, name })

for (const locale of ['en', 'bn'] as const) {
  for (const width of [1280, 360]) {
    test(`the footer leads to the privacy policy, the legal notice and the terms (${locale}, ${width} px)`, async ({ page }) => {
      const errors = policyErrors(page.context())
      await page.setViewportSize({ height: 800, width })
      await page.goto(`/${locale}`)

      for (const { heading, path, sections } of pages[locale]) {
        await footerLink(page, heading).click()
        await expect(page).toHaveURL(`/${locale}/${path}`)
        await expect(page).toHaveTitle(`${heading} | Vashabid`)

        const main = page.getByRole('main')
        await expect(main.getByRole('heading', { level: 1 })).toHaveText(heading)
        // A screen reader moves by headings and by regions: each section is both, under the same name.
        const titles = await main.getByRole('heading', { level: 2 }).allTextContents()
        expect(titles).toHaveLength(sections)
        for (const name of titles) await expect(main.getByRole('region', { exact: true, name })).toBeVisible()

        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
      }
      expect(errors).toEqual([])
    })
  }
}

test('every kind of page has the links in its footer', async ({ page }) => {
  for (const path of ['words/der-mann', 'grammar/articles', 'login', 'settings', 'no-such-page']) {
    await page.goto(`/en/${path}`)
    for (const { heading, path: target } of pages.en) {
      await expect(footerLink(page, heading), path).toHaveAttribute('href', `/en/${target}`)
    }
  }
})

test('the long texts are sent with their own page only', async ({ request }) => {
  const sentence = 'This site sets only these, and none of them is for advertising'
  expect(await (await request.get('/en/privacy')).text()).toContain(sentence)
  for (const path of ['', '/terms', '/login']) expect(await (await request.get(`/en${path}`)).text(), path).not.toContain(sentence)
})

test('sign-up leads to the terms and the privacy policy, by keyboard too', async ({ page }) => {
  await page.goto('/en/signup')
  const form = page.getByTestId('signup-form')
  await expect(form.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/en/terms')

  await form.getByLabel('Password').focus()
  await page.keyboard.press('Tab')
  await expect(form.getByRole('link', { name: 'terms of use' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(form.getByRole('link', { name: 'privacy policy' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/en/privacy')
})

test('the privacy policy names every cookie a browser has after using the site and the admin area', async ({ page }) => {
  await page.goto('/en')
  await page.getByRole('group', { name: 'Learning support' }).getByText('English + বাংলা', { exact: true }).click()
  await page.getByRole('combobox', { name: /Interface language/ }).selectOption('bn')
  await expect(page).toHaveURL('/bn')
  await page.goto('/en/settings')
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()

  await page.goto('/en/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(ADMIN.email)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL('/en')
  // The site's own pages keep nothing else in the browser.
  const stored = () => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)])
  expect(await stored()).toEqual([])

  await page.goto('/admin/account')
  await page.getByText('Dark', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  // The look (#168): choosing sets the three cookies of the theme; an admin looking at the old interface sets the fourth.
  await page.goto('/en/admin-design')
  await page.locator('.ds-picker').getByRole('radio', { name: /Native/ }).check()
  await page.locator('.ds-picker').getByRole('radio', { name: 'Dark' }).check()
  await page.locator('.ds-picker').getByRole('radio', { name: 'Largest' }).check()
  await expect.poll(async () => (await page.context().cookies()).some(({ name }) => name === 'vb-text')).toBe(true)
  await page.getByRole('button', { name: 'View the old interface' }).click()
  await expect.poll(async () => (await page.context().cookies()).some(({ name }) => name === 'vb-design')).toBe(true)
  await page.locator('.ds-picker').getByRole('radio', { name: 'System' }).check()

  await page.goto('/en/privacy')
  const named = await page.getByTestId('cookies').getByRole('term').allTextContents()
  const set = (await page.context().cookies()).map(({ name }) => name).sort()
  expect(named).toEqual(expect.arrayContaining(set))
  // The admin's language cookie is only set by choosing another language there; the others are all in use above.
  expect(named.filter((name) => !set.includes(name))).toEqual(['payload-lng'])
})

test.describe('the operator details', () => {
  // Settings of an app of its own, which serves the production build.
  test.skip(!hasBuild && !process.env.CI, 'needs the production build: run `pnpm build` first')

  test('appear on the legal notice and the privacy policy', async ({ page }) => {
    const app = await startApp(operator)
    try {
      for (const locale of ['en', 'bn']) {
        for (const path of ['legal-notice', 'privacy']) {
          await page.goto(`http://localhost:${app.port}/${locale}/${path}`)
          const details = page.getByRole('main').locator('address')
          for (const line of ['Erika Mustermann', 'Example Street 1', '12345 Example Town', 'Germany']) {
            await expect(details.getByText(line, { exact: true })).toBeVisible()
          }
          await expect(details.getByRole('link', { name: 'contact@example.com' })).toHaveAttribute('href', 'mailto:contact@example.com')
        }
      }
    } finally {
      await app.stop()
    }
  })

  test('are not made up when they are missing: a notice says so', async ({ page }) => {
    const app = await startApp({ OPERATOR_ADDRESS: '', OPERATOR_EMAIL: '', OPERATOR_NAME: '' })
    try {
      for (const path of ['legal-notice', 'privacy']) {
        await page.goto(`http://localhost:${app.port}/en/${path}`)
        await expect(page.getByText('The operator of this site has not entered their name, address and email address yet.')).toBeVisible()
        await expect(page.getByRole('main').locator('address, a[href^="mailto:"]')).toHaveCount(0)
      }
    } finally {
      await app.stop()
    }
  })

  test('stop the app at start when they are half-filled, and the log says which is missing', async () => {
    const started = startApp({ ...operator, OPERATOR_ADDRESS: '' }).then(async (app) => {
      await app.stop()
      return 'it started'
    })
    await expect(started).rejects.toThrow(/exit code [1-9]\d*[^]*missing: OPERATOR_ADDRESS/)
  })
})
