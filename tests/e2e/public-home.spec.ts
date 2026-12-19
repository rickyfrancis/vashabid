import { expect, test } from '@playwright/test'

test('root locale negotiation uses browser language and English fallback', async ({
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL as string

  const banglaContext = await browser.newContext({
    baseURL,
    locale: 'bn-BD',
  })
  const banglaPage = await banglaContext.newPage()
  await banglaPage.goto('/')
  await expect(banglaPage).toHaveURL(/\/bn$/)
  await banglaContext.close()

  const unsupportedContext = await browser.newContext({
    baseURL,
    locale: 'fr-FR',
  })
  const fallbackPage = await unsupportedContext.newPage()
  await fallbackPage.goto('/')
  await expect(fallbackPage).toHaveURL(/\/en$/)
  await unsupportedContext.close()
})

test('saved locale takes precedence over browser language', async ({
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL as string
  const context = await browser.newContext({ baseURL, locale: 'bn-BD' })
  await context.addCookies([
    { name: 'NEXT_LOCALE', value: 'en', url: baseURL },
  ])

  const page = await context.newPage()
  await page.goto('/')
  await expect(page).toHaveURL(/\/en$/)
  await context.close()
})

test('English and Bangla routes render localized UI and document language', async ({
  page,
}) => {
  await page.goto('/en')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Learn German through the language you know.',
    }),
  ).toBeVisible()

  await page.goto('/bn')
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'আপনার পরিচিত ভাষার মাধ্যমে জার্মান শিখুন।',
    }),
  ).toBeVisible()
})

test('localized home pages render published Payload words and topics', async ({
  page,
}) => {
  await page.goto('/en')
  await expect(
    page.getByRole('heading', { name: 'Newest published word' }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Beginner words for A1 and A2' }),
  ).toBeVisible()
  // Wörter's topics come first by their order (#25).
  await expect(page.getByText('Menschen & Beziehungen', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('searchbox', { name: 'Search German vocabulary' }),
  ).toBeEnabled()
  await expect(
    page.getByRole('link', { name: 'Open word page' }),
  ).toHaveAttribute('href', /\/en\/words\//)

  await page.goto('/bn')
  await expect(
    page.getByRole('heading', { name: 'সর্বশেষ প্রকাশিত শব্দ' }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'A1 ও A2 স্তরের প্রাথমিক শব্দ' }),
  ).toBeVisible()
  await expect(
    page.getByRole('searchbox', { name: 'জার্মান শব্দভাণ্ডারে খুঁজুন' }),
  ).toBeEnabled()
})

test('support switching updates snippets and falls back to English without Bangla', async ({
  page,
}) => {
  await page.goto('/en')

  // The seed fixture's words carry English terms only (no Bangla yet).
  const card = page.getByTestId('word-card-aber').first()
  await expect(card).toContainText('but')
  await expect(card.getByRole('note')).toHaveCount(0)

  await page
    .getByRole('group', { name: 'Learning support' })
    .getByText('English + বাংলা', { exact: true })
    .click()

  await expect(
    page.getByRole('radio', { name: 'English + বাংলা', exact: true }),
  ).toBeChecked()
  const updatedCard = page
    .getByTestId('word-card-aber')
    .filter({ has: page.getByRole('note') })
  await expect(updatedCard).toContainText('but')
  await expect(updatedCard.getByRole('note')).toHaveText(
    'Bangla is still under review, so English is shown for now.',
  )
})

test('language switch preserves location and remembers the explicit locale', async ({
  page,
  context,
}) => {
  await page.goto('/en?source=e2e#top')
  await page
    .getByRole('combobox', { name: /Interface language/ })
    .selectOption('bn')

  await expect(page).toHaveURL(/\/bn\?source=e2e#top$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn')

  const localeCookie = (await context.cookies()).find(
    (cookie) => cookie.name === 'NEXT_LOCALE',
  )
  expect(localeCookie?.value).toBe('bn')

  await page.goto('/')
  await expect(page).toHaveURL(/\/bn$/)
})

test('support mode defaults from locale and persists independently', async ({
  page,
  context,
}) => {
  await page.goto('/en')
  const englishSupport = page.getByRole('radio', { name: 'English', exact: true })
  await expect(englishSupport).toBeChecked()
  await page
    .getByRole('group', { name: 'Learning support' })
    .getByText('English + বাংলা', { exact: true })
    .click()

  const supportCookie = (await context.cookies()).find(
    (cookie) => cookie.name === 'vashabid_support_mode',
  )
  expect(supportCookie?.value).toBe('both')

  await page.reload()
  await expect(
    page.getByRole('radio', { name: 'English + বাংলা', exact: true }),
  ).toBeChecked()

  await page
    .getByRole('combobox', { name: /Interface language/ })
    .selectOption('bn')
  await expect(page).toHaveURL(/\/bn$/)
  await expect(
    page.getByRole('radio', { name: 'ইংরেজি + বাংলা', exact: true }),
  ).toBeChecked()
})

test('invalid support mode cookie falls back to the route locale', async ({
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL as string
  const context = await browser.newContext({ baseURL })
  await context.addCookies([
    {
      name: 'vashabid_support_mode',
      value: 'invalid',
      url: baseURL,
    },
  ])

  const page = await context.newPage()
  await page.goto('/bn')
  await expect(
    page.getByRole('radio', { name: 'বাংলা', exact: true }),
  ).toBeChecked()
  await context.close()
})

for (const viewport of [
  { height: 844, locale: 'bn', width: 390 },
  { height: 800, locale: 'en', width: 1280 },
] as const) {
  test(`${viewport.locale} shell is usable at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: viewport.height, width: viewport.width })
    await page.goto(`/${viewport.locale}`)

    await expect(page.getByTestId('site-header')).toBeVisible()
    await expect(page.getByTestId('site-footer')).toBeVisible()
    await expect(page.getByRole('main')).toHaveCount(1)
    await expect(page.getByRole('combobox')).toBeEnabled()
    await expect(page.getByRole('group')).toBeVisible()

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)

    const controlsMeetTouchTarget = await page.evaluate(() => {
      const select = document.querySelector('select')
      const radioLabel = document.querySelector('input[type="radio"] + label')
      return Boolean(
        select &&
          radioLabel &&
          select.getBoundingClientRect().height >= 44 &&
          radioLabel.getBoundingClientRect().height >= 44,
      )
    })
    expect(controlsMeetTouchTarget).toBe(true)
  })
}

test('system dark mode applies the semantic dark palette', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/en')

  await expect(page.getByTestId('site-header')).toBeVisible()
  const palette = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const body = getComputedStyle(document.body)
    return {
      colorScheme: root.colorScheme,
      background: body.backgroundColor,
      foreground: body.color,
    }
  })

  expect(palette.colorScheme).toBe('dark')
  expect(palette.background).not.toBe('rgba(0, 0, 0, 0)')
  expect(palette.foreground).not.toBe(palette.background)
})

test('unknown localized routes render the matching translated 404', async ({
  page,
}) => {
  await page.goto('/bn/does-not-exist')
  await expect(
    page.getByRole('heading', { name: 'পাতাটি পাওয়া যায়নি' }),
  ).toBeVisible()
  await expect(page.getByText('Page not found')).toHaveCount(0)
})

/**
 * Asserts the link target rather than clicking through. Client-side navigation
 * intermittently loses the RSC payload under parallel workers because of the
 * pre-existing `transformAlgorithm` streaming error, and that the destination
 * renders is already covered by the scenario browse spec.
 */
test('the home page links into the scenario workbook', async ({ page }) => {
  await page.goto('/en')

  await expect(page.getByText('Coming soon')).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: 'Scenario practice' }),
  ).toHaveAttribute('href', '/en/scenarios')
  await expect(page.getByText('Browse scenarios')).toBeVisible()
})

for (const [locale, home] of [['en', 'Home'], ['bn', 'হোম']] as const) {
  test(`the logo links say what they show (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}`)

    // WCAG 2.5.3 Label in Name: the name begins with the visible text "Vashabid.".
    for (const area of ['site-header', 'site-footer']) {
      await expect(page.getByTestId(area).getByRole('link', { exact: true, name: `Vashabid. ${home}` })).toHaveAttribute('href', `/${locale}`)
    }
  })
}

test('a page preloads only the Latin fonts every page uses', async ({ page }) => {
  for (const locale of ['en', 'bn']) {
    await page.goto(`/${locale}`)
    const preloaded = await page.evaluate(() => {
      const families = new Map<string, string>()
      for (const sheet of Array.from(document.styleSheets)) {
        for (const rule of Array.from(sheet.cssRules)) {
          if (!(rule instanceof CSSFontFaceRule)) continue
          const family = rule.style.getPropertyValue('font-family').replaceAll(/['"]/g, '')
          for (const [, url] of rule.style.getPropertyValue('src').matchAll(/url\("?([^")]+)"?\)/g)) families.set(new URL(url, sheet.href ?? location.href).pathname, family)
        }
      }
      return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel=preload][as=font]'), (link) => families.get(new URL(link.href).pathname) ?? link.href)
    })
    expect(new Set(preloaded), locale).toEqual(new Set(['Geist', 'Newsreader']))
    expect(preloaded, locale).toHaveLength(2)
  }
})

test('an address with no page answers 404, with the way home', async ({ page }) => {
  // Also a missing entry of a page with a loading state of its own (#166).
  for (const path of ['/en/no-such-page', '/bn/no/such/page', '/en/phrases/no-such-phrase', '/en/words/no-such-word', '/en/grammar/no-such-topic', '/en/scenarios/no-such-scenario', '/en/batches/999999', '/en/batches/999999/reading']) {
    const response = await page.goto(path)
    expect(response?.status(), path).toBe(404)
    await expect(page.getByRole('heading', { level: 1, name: /Page not found|পাতাটি পাওয়া যায়নি/ }), path).toBeVisible()
  }
})
