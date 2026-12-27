import { expect, test } from '@playwright/test'

import { removeExamTask } from './support/exam-data'

/** An answered exam task in the admin (#185): the delete is refused, and the admin says why and what to do instead. */
test('the admin says why an answered exam task stays', async ({ page }) => {
  const signedIn = await page.request.post('/api/users/login', { data: { email: 'admin@vashabid.local', password: 'change-me-in-development' } })
  expect(signedIn.ok()).toBe(true)
  const { user } = await signedIn.json()
  const title = `Löschprobe ${Date.now().toString(36)}`
  const created = await page.request.post('/api/exam-tasks?draft=true', {
    data: { _status: 'draft', level: 'A2', part: 'lesen-2', pool: 'practice', title, topic: 'freizeit' },
  })
  expect(created.status(), await created.text()).toBe(201)
  const { id } = (await created.json()).doc
  const answered = await page.request.post('/api/exam-attempts', { data: { day: '2026-12-01T00:00:00.000Z', kind: 'items', learner: user.id, task: id } })
  expect(answered.status(), await answered.text()).toBe(201)
  const attempt = (await answered.json()).doc.id

  try {
    await page.goto(`/admin/collections/exam-tasks/${id}`)
    await page.locator('.doc-controls__popup button.popup-button').click()
    await page.getByRole('button', { exact: true, name: 'Delete' }).click()
    await page.locator('dialog[open]').getByRole('button', { name: 'Confirm' }).click()

    await expect(page.getByText(`The exam task “${title}” can’t be deleted: learners have answered it`)).toBeVisible()
    await expect(page.getByText('Unpublish it instead.')).toBeVisible()
    expect((await page.request.get(`/api/exam-tasks/${id}?draft=true`)).status()).toBe(200)
  } finally {
    await page.request.delete(`/api/exam-attempts/${attempt}`)
    await removeExamTask(page.request, id)
  }
})
