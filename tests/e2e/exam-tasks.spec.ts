import { expect, test, type Page } from '@playwright/test'

/** Exam tasks (#132) on the seeded example: editors read them in the admin, nobody else gets them. */

async function signInToAdmin(page: Page, email: string, password: string) {
  await page.goto('/admin/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Login' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

test('visitors and learners get no exam tasks from the API', async ({ request }) => {
  const refused = async () => {
    for (const route of ['exam-tasks', 'exam-tasks?draft=true&depth=2', 'exam-tasks/versions', 'exam-forms', 'exam-forms?depth=2']) {
      const response = await request.get(`/api/${route}`)
      expect(response.status(), route).toBe(403)
      expect(await response.text(), route).not.toContain('Werkstatt')
    }
  }
  await refused()

  const learner = { email: `exam-learner-${Date.now()}@example.com`, password: 'a-long-enough-password' }
  const created = await request.post('/api/users', { data: { ...learner, displayName: 'Exam learner', uiLocale: 'en' } })
  expect(created.ok()).toBe(true)
  expect((await request.post('/api/users/login', { data: learner })).ok()).toBe(true)
  await refused()
})

test('an editor finds an exam task in the admin, with the fields of its part, and corrects it as a draft', async ({ browser, page }) => {
  const editor = { email: `exam-editor-${Date.now()}@example.com`, password: 'a-long-enough-password' }
  // The seed has no editor: an admin makes one, and removes what the test made.
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signInToAdmin(admin, 'admin@vashabid.local', 'change-me-in-development')
  const created = await admin.request.post('/api/users', {
    data: { ...editor, accountStatus: 'active', displayName: 'Exam editor', role: 'editor', supportMode: 'en', uiLocale: 'en' },
  })
  expect(created.status()).toBe(201)
  const { id: editorId } = (await created.json()).doc
  let restore: (() => Promise<unknown>) | undefined

  try {
    await signInToAdmin(page, editor.email, editor.password)
    await page.goto('/admin/collections/exam-tasks?search=Wetter')
    await page.getByRole('link', { name: 'Wetter am Wochenende' }).click()

    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Wetter am Wochenende')
    await expect(page.locator('#field-transcript')).toBeVisible()
    await expect(page.locator('#field-items')).toBeVisible()
    // What only other parts of the exam have stays away.
    for (const field of ['script', 'points', 'statements', 'texts', 'modelAnswer']) {
      await expect(page.locator(`#field-${field}`)).toHaveCount(0)
    }

    const url = `/api/exam-tasks/${page.url().match(/exam-tasks\/(\d+)/)![1]}`
    const before = await (await admin.request.get(url)).json()
    restore = () => admin.request.patch(url, { data: { _status: 'published', title: before.title } })
    await page.getByRole('textbox', { name: 'Title' }).fill('Das Wetter am Wochenende')
    await page.getByRole('button', { name: 'Save Draft' }).click()
    await expect(page.getByText(/saved successfully|updated successfully/i).first()).toBeVisible()
    expect(await (await admin.request.get(`${url}?draft=true`)).json()).toMatchObject({
      _status: 'draft',
      edited: true,
      title: 'Das Wetter am Wochenende',
    })
    expect(await (await admin.request.get(url)).json()).toMatchObject({ _status: 'published', title: 'Wetter am Wochenende' })
  } finally {
    await restore?.()
    await admin.request.delete(`/api/users/${editorId}`)
    await adminContext.close()
  }
})
