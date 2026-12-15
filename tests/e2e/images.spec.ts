import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'

async function signInToAdmin(page: Page, email: string, password: string) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

test('an editor uploads an image in the admin and visitors are served it', async ({ browser, page, playwright, baseURL }) => {
  const run = Date.now()
  const editor = { email: `image-editor-${run}@example.com`, password: 'a-long-enough-password' }
  const bytes = await sharp({ create: { background: '#c33', channels: 3, height: 4, width: 6 } }).png().toBuffer()

  // The seed has no editor: an admin makes one, and removes what the test made.
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signInToAdmin(admin, 'admin@vashabid.local', 'change-me-in-development')
  const created = await admin.request.post('/api/users', {
    data: { ...editor, accountStatus: 'active', displayName: 'Image editor', role: 'editor', supportMode: 'en', uiLocale: 'en' },
  })
  expect(created.status()).toBe(201)
  const { id: editorId } = (await created.json()).doc
  let imageId: number | undefined

  try {
    await signInToAdmin(page, editor.email, editor.password)
    await page.goto('/admin/collections/media/create')
    const file = page.locator('input[type="file"]')
    await page.getByRole('textbox', { name: 'Alt' }).fill('A red field')
    await page.getByLabel('License name').fill('CC BY-SA 4.0')

    // A file that only says it is a PNG is refused, and the form says why.
    await file.setInputFiles({
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      mimeType: 'image/png',
      name: `field-${run}.png`,
    })
    await page.getByRole('button', { exact: true, name: 'Save' }).click()
    await expect(page.getByText('Only JPEG, PNG, WebP and AVIF images are accepted.').first()).toBeVisible()

    // Payload's remove button has no accessible name.
    await page.locator('.file-field__remove').click()
    await file.setInputFiles({ buffer: bytes, mimeType: 'image/png', name: `field-${run}.png` })
    await page.getByRole('button', { exact: true, name: 'Save' }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/media\/\d+/)
    imageId = Number(page.url().match(/\/media\/(\d+)/)?.[1])

    const visitor = await playwright.request.newContext({ baseURL })
    const served = await visitor.get(`/api/media/file/field-${run}.png`)
    expect(served.status()).toBe(200)
    expect(served.headers()['content-type']).toBe('image/png')
    expect(await served.body()).toEqual(bytes)
    expect(await (await visitor.get(`/api/media/${imageId}`)).json()).toMatchObject({
      alt: 'A red field',
      source: { licenseName: 'CC BY-SA 4.0' },
    })
    await visitor.dispose()
  } finally {
    if (imageId) expect((await admin.request.delete(`/api/media/${imageId}`)).status()).toBe(200)
    expect((await admin.request.delete(`/api/users/${editorId}`)).status()).toBe(200)
    await adminContext.close()
  }
})
