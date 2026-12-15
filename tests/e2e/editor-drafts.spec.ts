import { expect, test, type Page } from '@playwright/test'

/**
 * An editor's work on a published word in the admin: save a draft, restore an
 * earlier version as a draft. Visitors keep seeing the published word. The
 * rule itself is tested over REST (`editor-drafts-postgres.test.ts`).
 */
async function signInToAdmin(page: Page, email: string, password: string) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

test('an editor saves and restores drafts of a published word, and visitors see no change', async ({
  baseURL,
  browser,
  page,
  playwright,
}) => {
  test.setTimeout(90_000)
  const run = Date.now()
  const editor = { email: `draft-editor-${run}@example.com`, password: 'a-long-enough-password' }

  // The seed has no editor: an admin makes one and the word, and removes both.
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signInToAdmin(admin, 'admin@vashabid.local', 'change-me-in-development')
  const created = await admin.request.post('/api/users', {
    data: { ...editor, accountStatus: 'active', displayName: 'Draft editor', role: 'editor', supportMode: 'en', uiLocale: 'en' },
  })
  expect(created.status()).toBe(201)
  const { id: editorId } = (await created.json()).doc
  const visitor = await playwright.request.newContext({ baseURL })
  let wordId: number | undefined

  try {
    const word = await admin.request.post('/api/words', {
      data: {
        _status: 'published',
        cefrLevel: 'A1',
        english: { meanings: [{ meaning: 'test word' }] },
        headword: `Probewort ${run}`,
        lemma: `Probewort ${run}`,
        slug: `probewort-${run}`,
        wordType: 'noun',
      },
    })
    expect(word.status()).toBe(201)
    wordId = (await word.json()).doc.id
    const seen = async () => (await visitor.get(`/api/words/${wordId}?depth=0`)).json()
    const latest = async () => (await page.request.get(`/api/words/${wordId}?depth=0&draft=true`)).json()
    const published = await seen()
    expect(published).toMatchObject({ _status: 'published', lemma: `Probewort ${run}` })

    await signInToAdmin(page, editor.email, editor.password)
    await page.goto(`/admin/collections/words/${wordId}`)
    const lemma = page.locator('#field-lemma')
    await expect(lemma).toHaveValue(`Probewort ${run}`)
    await lemma.fill(`Entwurf ${run}`)
    await page.getByRole('button', { name: 'Save Draft' }).click()
    await expect(page.getByText('Draft saved successfully.').first()).toBeVisible()
    expect(await latest()).toMatchObject({ _status: 'draft', lemma: `Entwurf ${run}` })
    expect(await seen()).toEqual(published)

    // Publishing is an admin's: the same form is refused.
    await lemma.fill(`Nicht öffentlich ${run}`)
    const publish = page.waitForResponse((response) => response.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Publish changes' }).click()
    expect((await publish).status()).toBe(403)
    expect(await seen()).toEqual(published)
    expect(await latest()).toMatchObject({ _status: 'draft', lemma: `Entwurf ${run}` })

    const versions = await page.request.get(`/api/words/versions?where[parent][equals]=${wordId}&sort=id&limit=1`)
    const [first] = (await versions.json()).docs
    await page.goto(`/admin/collections/words/${wordId}/versions/${first.id}`)
    await page.locator('.restore-version .popup-button').click()
    await page.getByRole('button', { name: 'Restore as draft' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect.poll(async () => (await latest()).lemma).toBe(`Probewort ${run}`)
    expect(await latest()).toMatchObject({ _status: 'draft' })
    expect(await seen()).toEqual(published)
  } finally {
    // The editor's page can still hold Payload's lock on the word, which refuses another user's delete.
    await page.close()
    const remove = (path: string) => admin.request.delete(`/api/${path}`).then((response) => response.status(), String)
    // Soft, so both deletes run and neither hides a failure above.
    if (wordId) expect.soft(await remove(`words/${wordId}?overrideLock=true`), 'the word is deleted').toBe(200)
    expect.soft(await remove(`users/${editorId}`), 'the editor is deleted').toBe(200)
    await visitor.dispose()
    await adminContext.close()
  }
})
