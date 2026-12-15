import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// hören is a seed fixture word (batch 1 of Wörter) with IPA, hyphenation, a
// pronunciation recording and its own DWDS link. The seed fills the outside
// link templates from the fixture's 11 Wörter templates.

const recording = 'https://upload.wikimedia.org/wikipedia/commons/transcoded/8/8e/De-hören.ogg/De-hören.ogg.mp3'

type Template = {
  kind: string
  licenseNote: null | string
  name: string
  note: null | string
  shown: boolean
  urlPattern: string
}

async function signInAsAdmin(request: APIRequestContext) {
  const login = await request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
}

async function signInToAdmin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill('admin@vashabid.local')
  await page.getByLabel('Password').fill('change-me-in-development')
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

async function storedTemplates(request: APIRequestContext): Promise<Template[]> {
  const global = (await (await request.get('/api/globals/outside-links?depth=0')).json()) as {
    templates: (Template & { id?: string })[]
  }
  return global.templates.map(({ id, ...template }) => {
    void id
    return template
  })
}

test('the word page of hören plays its pronunciation recording and shows its IPA and hyphenation', async ({ page }) => {
  await page.goto('/en/words/hoeren')

  await expect(page.getByTestId('word-ipa')).toHaveText(/\[ˈhøːʁən\]/)
  await expect(page.getByTestId('word-hyphenation')).toHaveText(/hö·ren/)
  const audio = page.getByLabel('Pronunciation of hören')
  await expect(audio).toHaveAttribute('src', recording)
  await expect(audio).toHaveAttribute('preload', 'none')
  await expect(audio).toHaveAttribute('controls', '')
  // The recording plays: the browser loads it once asked (the link is Wikimedia's, not Vashabid's).
  await expect(page.getByText('No recording yet')).toHaveCount(0)
  // Its author and license are on its Commons page, the umlaut encoded once (#54).
  await expect(page.getByRole('link', { exact: true, name: 'Wikimedia Commons (opens in a new tab)' })).toHaveAttribute(
    'href',
    'https://commons.wikimedia.org/wiki/File:De-h%C3%B6ren.ogg',
  )
})

test('the outside links of hören open the right pages, umlauts encoded', async ({ page }) => {
  await page.goto('/en/words/hoeren')

  const section = page.getByRole('region', { name: 'Look further' })
  const dictionaries = section.getByRole('list', { name: 'Dictionaries' })
  // The DWDS entry is the word's own DWDS link.
  const dwds = dictionaries.getByRole('link', { name: /^DWDS/ })
  await expect(dwds).toHaveAttribute('href', 'https://www.dwds.de/wb/h%C3%B6ren')
  await expect(dwds).toHaveAttribute('target', '_blank')
  await expect(dwds).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(dictionaries.getByRole('link', { name: /Wiktionary \(German\)/ })).toHaveAttribute(
    'href',
    'https://de.wiktionary.org/wiki/h%C3%B6ren',
  )
  await expect(section.getByRole('list', { name: 'Video' }).getByRole('link', { name: /YouGlish/ })).toHaveAttribute(
    'href',
    'https://youglish.com/pronounce/h%C3%B6ren/german',
  )
  await expect(section.getByRole('list', { name: 'Corpora' }).getByRole('link', { name: /Wikipedia/ })).toHaveAttribute(
    'href',
    'https://de.wikipedia.org/w/index.php?search=%22h%C3%B6ren%22&fulltext=1&ns0=1',
  )
  await expect(section.getByRole('list', { name: 'Audio' }).getByRole('link', { name: /Forvo/ })).toHaveAttribute(
    'href',
    'https://forvo.com/word/h%C3%B6ren/#de',
  )
  await expect(section).toContainText('License: CC BY-SA')
})

test('anyone reads the link templates; learners cannot change them; a pattern must be https with one {w}', async ({
  request,
}) => {
  const templates = await storedTemplates(request)
  expect(templates).toHaveLength(11)
  expect(templates[0]).toMatchObject({ name: 'DWDS', urlPattern: 'https://www.dwds.de/wb/{w}' })

  const learner = await request.post('/api/users/login', {
    data: { email: 'learner@vashabid.local', password: 'seeded-learner-password' },
  })
  expect(learner.ok()).toBe(true)
  expect((await request.post('/api/globals/outside-links', { data: { templates: [] } })).status()).toBe(403)
  await request.post('/api/users/logout')

  await signInAsAdmin(request)
  const broken = await request.post('/api/globals/outside-links', {
    data: { templates: [{ ...templates[0], urlPattern: 'http://www.dwds.de/wb/{w}' }] },
  })
  expect(broken.status()).toBe(400)
  expect(await storedTemplates(request)).toEqual(templates)
})

test('an editor edits the link templates in the admin and the word page follows', async ({ page, request }) => {
  test.slow()
  await signInAsAdmin(request)
  const original = await storedTemplates(request)
  const youglish = original.findIndex((template) => template.name === 'YouGlish')

  try {
    await signInToAdmin(page)
    await page.goto('/admin/globals/outside-links')
    await expect(page.getByText(/only while it is empty/)).toBeVisible()
    await page.getByRole('button', { name: 'Show All' }).click()
    await page.locator(`#field-templates__${youglish}__note`).fill('Clips of people saying the word')
    await page.locator(`#field-templates__${youglish}__shown`).uncheck()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/successfully/i).first()).toBeVisible()

    await expect
      .poll(async () => (await storedTemplates(request))[youglish])
      .toMatchObject({ note: 'Clips of people saying the word', shown: false })

    await page.goto('/en/words/hoeren')
    const section = page.getByRole('region', { name: 'Look further' })
    await expect(section.getByRole('link', { exact: true, name: 'DWDS (opens in a new tab)' })).toBeVisible()
    await expect(section.getByRole('link', { name: /YouGlish/ })).toHaveCount(0)
  } finally {
    await request.post('/api/globals/outside-links', { data: { templates: original } })
  }
})
