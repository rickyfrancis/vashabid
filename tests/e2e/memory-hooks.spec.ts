import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import sharp from 'sharp'

// Memory hooks and gender images (#86). The seed gives "die Frau" an editors'
// hook with reviewed Bangla, and "das Mädchen" one whose Bangla is not reviewed.

const PASSWORD = 'a-long-enough-password'

async function signUpAndOnboard(page: Page, label: string) {
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Hook Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)
}

async function saveSettings(page: Page, change: () => Promise<void>) {
  await page.goto('/en/settings')
  await change()
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
}

const oneNewWordADay = (page: Page) => () => page.getByRole('spinbutton', { name: 'Daily new words' }).fill('1')

async function learnWord(page: Page, slug: string) {
  await page.goto(`/en/words/${slug}`)
  await page.getByTestId('vocabulary-add').click()
  await expect(page.getByTestId('vocabulary-status')).toBeVisible()
}

async function signInAsAdmin(request: APIRequestContext) {
  const login = await request.post('/api/users/login', {
    data: { email: 'admin@vashabid.local', password: 'change-me-in-development' },
  })
  expect(login.ok()).toBe(true)
}

test('a learner writes a hook, sees it on the word page and on the revealed review card, not before, and removes it', async ({
  browser,
  page,
}) => {
  await signUpAndOnboard(page, 'hooks')
  await saveSettings(page, oneNewWordADay(page))

  // Not in the vocabulary yet: the editors' hook shows, and nothing can be written.
  await page.goto('/en/words/die-frau')
  const section = page.getByTestId('word-memory-hook')
  await expect(section.getByText('frown', { exact: true })).toBeVisible()
  await expect(section.getByRole('button')).toHaveCount(0)

  // Once it is: the learner's own hook takes the editors' place.
  await learnWord(page, 'die-frau')
  await section.getByRole('button', { name: 'Write your own instead' }).click()
  await section.getByRole('button', { name: 'Save' }).click()
  await expect(section.getByText('Enter a keyword.')).toBeVisible()
  await section.getByRole('textbox', { name: 'Keyword' }).fill('froufrou')
  await section.getByRole('textbox', { name: 'Scene' }).fill('A woman in a froufrou dress waves.')
  await section.getByRole('button', { name: 'Save' }).click()
  await expect(section.getByRole('status')).toHaveText('Your hook is saved.')
  await expect(section.getByTestId('memory-hook')).toContainText('A woman in a froufrou dress waves.')
  await expect(section.getByText('frown', { exact: true })).toHaveCount(0)

  await section.getByRole('button', { name: 'Edit' }).click()
  await expect(section.getByRole('textbox', { name: 'Keyword' })).toHaveValue('froufrou')
  await section.getByRole('textbox', { name: 'Scene' }).fill('A woman in a froufrou dress bows.')
  await section.getByRole('button', { name: 'Save' }).click()
  await expect(section.getByTestId('memory-hook')).toContainText('A woman in a froufrou dress bows.')

  // Nobody else sees it.
  const visitorContext = await browser.newContext()
  const visitor = await visitorContext.newPage()
  await visitor.goto('/en/words/die-frau')
  await expect(visitor.getByTestId('memory-hook')).toContainText('frown')
  await expect(visitor.locator('body')).not.toContainText('froufrou')
  expect((await visitor.request.get('/api/learner-hooks')).status()).toBe(403)
  await visitorContext.close()

  // Review: the word's meaning card, then its gender-and-plural card.
  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  const card = page.getByTestId('review-card')
  for (const question of ['What does it mean?', 'Article and plural?']) {
    await expect(card.getByText(question)).toBeVisible()
    await expect(card).not.toContainText('froufrou')
    await expect(card.getByTestId('gender-image')).toHaveCount(0)
    expect(await page.locator('main').ariaSnapshot()).not.toMatch(/froufrou|freezes|Gender image/)

    await page.getByRole('button', { name: 'Show answer' }).click()
    const answer = page.getByTestId('review-answer')
    await expect(answer.getByTestId('memory-hook')).toContainText('A woman in a froufrou dress bows.')
    await expect(answer.getByTestId('gender-image')).toContainText('A feminine word freezes')
    await page.getByRole('button', { name: 'Good' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()

  // Removed: the editors' hook is back.
  await page.goto('/en/words/die-frau')
  await section.getByRole('button', { name: 'Remove' }).click()
  await expect(section.getByRole('status')).toHaveText('Your hook is removed.')
  await expect(section.getByTestId('memory-hook')).toContainText('frown')
})

test("a form card shows its verb's hook once the typed forms are checked, not before or while they are", async ({ page }) => {
  await signUpAndOnboard(page, 'form-hooks')
  // Only the learner's own words, two slots a day: the verb, then its form card.
  await saveSettings(page, async () => {
    await page.getByRole('checkbox', { name: /^Batch path/ }).uncheck()
    await page.getByRole('spinbutton', { name: 'Daily new words' }).fill('2')
    await page.getByRole('checkbox', { name: /Form cards/ }).check()
  })
  await learnWord(page, 'anfangen')
  const section = page.getByTestId('word-memory-hook')
  await section.getByRole('button', { name: /your own/ }).click()
  await section.getByRole('textbox', { name: 'Keyword' }).fill('fang')
  await section.getByRole('textbox', { name: 'Scene' }).fill('A vampire begins with one fang.')
  await section.getByRole('button', { name: 'Save' }).click()
  await expect(section.getByRole('status')).toHaveText('Your hook is saved.')

  // The first session introduces the verb; its form card comes with the next.
  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  const card = page.getByTestId('review-card')
  for (const progress of ['Card 1 of 2', 'Card 2 of 2']) {
    await expect(card.getByText(progress)).toBeVisible()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await page.getByRole('button', { name: 'Good' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()

  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  await page.getByRole('textbox', { name: 'du', exact: true }).fill('fängst an')
  await page.getByRole('textbox', { name: 'er/sie/es' }).fill('fängt an')
  const expectNoHookYet = async () => {
    await expect(page.getByTestId('memory-hook')).toHaveCount(0)
    await expect(card).not.toContainText('vampire')
    expect(await page.locator('main').ariaSnapshot()).not.toMatch(/vampire|Gender image/)
  }
  await expectNoHookYet()

  // The check's answer is held back for a look at the card meanwhile.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/en/review', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByRole('button', { name: 'Checking…' })).toBeVisible()
  await expectNoHookYet()
  release()

  const answer = page.getByTestId('review-answer')
  await expect(answer.getByText('Both right')).toBeVisible()
  await expect(answer.getByTestId('memory-hook')).toContainText('A vampire begins with one fang.')
  await expect(answer.getByTestId('gender-image')).toHaveCount(0)
})

test('in Bangla: a reviewed Bangla hook shows, an unreviewed one does not', async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: 'vashabid_support_mode', url: baseURL!, value: 'bn' }])

  await page.goto('/bn/words/die-frau')
  const section = page.getByTestId('word-memory-hook')
  await expect(section.getByRole('heading', { name: 'মনে রাখুন' })).toBeVisible()
  await expect(section.getByTestId('memory-hook')).toContainText('ফাও')
  await expect(section.getByTestId('memory-hook')).not.toContainText('frown')
  await expect(section.getByTestId('gender-image')).toContainText('বরফের খণ্ডের ভেতরে')

  await page.goto('/bn/words/das-maedchen')
  await expect(section.getByTestId('gender-image')).toBeVisible()
  await expect(section.getByTestId('memory-hook')).toHaveCount(0)
  expect(await page.content()).not.toContain('মেঝে')
})

test('gender images show on nouns and can be switched off in the settings', async ({ page }) => {
  await signUpAndOnboard(page, 'gender-images')
  await page.goto('/en/words/der-mann')
  const image = page.getByTestId('gender-image').locator('img')
  await expect(image).toHaveAttribute('src', '/gender-images/masculine.svg')
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0)
  await page.goto('/en/words/sein')
  await expect(page.getByTestId('gender-image')).toHaveCount(0)

  await learnWord(page, 'der-mann')
  await saveSettings(page, async () => {
    await oneNewWordADay(page)()
    await page.getByRole('checkbox', { name: /Gender images/ }).uncheck()
  })
  await page.goto('/en/words/der-mann')
  await expect(page.getByTestId('word-memory-hook')).toBeVisible()
  await expect(page.getByTestId('gender-image')).toHaveCount(0)
  await page.goto('/en/review')
  await page.getByRole('button', { name: 'Start review' }).click()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByTestId('review-answer')).toBeVisible()
  await expect(page.getByTestId('gender-image')).toHaveCount(0)

  await page.goto('/en/settings')
  await expect(page.getByRole('checkbox', { name: /Gender images/ })).not.toBeChecked()
})

test('the admin publishes no hook whose image has no license; with one, the image shows with its credit', async ({
  browser,
  page,
}) => {
  await signInAsAdmin(page.request)
  const word = (await (await page.request.get('/api/words?where[slug][equals]=der-moment&depth=0')).json()).docs[0].id
  const name = `moment-${Date.now()}.png`
  const uploaded = await page.request.post('/api/media', {
    multipart: {
      _payload: JSON.stringify({ alt: 'A stopwatch', source: { attribution: 'Maria Beispiel' } }),
      file: {
        buffer: await sharp({ create: { background: '#3c3', channels: 3, height: 40, width: 60 } }).png().toBuffer(),
        mimeType: 'image/png',
        name,
      },
    },
  })
  expect(uploaded.status()).toBe(201)
  const media = (await uploaded.json()).doc.id
  const created = await page.request.post('/api/memory-hooks?draft=true', {
    data: { _status: 'draft', english: { keyword: 'moment', scene: 'A moment stands still.' }, image: media, word },
  })
  expect(created.status()).toBe(201)
  const hook = (await created.json()).doc.id
  const visitorContext = await browser.newContext()

  try {
    const visitor = await visitorContext.newPage()
    await page.goto(`/admin/collections/memory-hooks/${hook}`)
    await page.getByRole('button', { name: /^Publish/ }).first().click()
    await expect(page.getByText(`The image “A stopwatch” (${name}) has no license name.`).first()).toBeVisible()
    await visitor.goto('/en/words/der-moment')
    await expect(visitor.getByTestId('memory-hook')).toHaveCount(0)

    const licensed = await page.request.patch(`/api/media/${media}`, {
      data: { source: { attribution: 'Maria Beispiel', licenseName: 'CC0 1.0' } },
    })
    expect(licensed.status()).toBe(200)
    await page.reload()
    await page.getByRole('button', { name: /^Publish/ }).first().click()
    await expect(page.getByText('Status: Published').or(page.getByText('Published', { exact: true })).first()).toBeVisible()

    await visitor.goto('/en/words/der-moment')
    const shown = visitor.getByTestId('memory-hook')
    await expect(shown.getByRole('img', { name: 'A stopwatch' })).toBeVisible()
    await expect(shown).toContainText('Image: Maria Beispiel, CC0 1.0')
  } finally {
    await visitorContext.close()
    expect((await page.request.delete(`/api/memory-hooks/${hook}`)).status()).toBe(200)
    expect((await page.request.delete(`/api/media/${media}`)).status()).toBe(200)
  }
})
