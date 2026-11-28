import { expect, test, type Page } from '@playwright/test'

const PASSWORD = 'a-long-enough-password'

function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
}

async function signUp(page: Page, label: string) {
  await page.goto('/en/signup')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Option Learner')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail(label))
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByTestId('signup-submit').click()
  await expect(page.getByTestId('onboarding-form')).toBeVisible()
}

function option(page: Page, name: string) {
  return page.getByRole('checkbox', { name: new RegExp(`^${name}`) })
}

async function expectOptions(page: Page, checked: Record<string, boolean>) {
  for (const [name, on] of Object.entries(checked)) {
    if (on) await expect(option(page, name)).toBeChecked()
    else await expect(option(page, name)).not.toBeChecked()
  }
}

async function saveSettings(page: Page) {
  await page.getByTestId('learning-options-save').click()
  await expect(page.getByTestId('learning-options-saved')).toBeVisible()
}

test('onboarding offers the learning options, the first four recommended, and stores them with the starting batch', async ({
  page,
}) => {
  await signUp(page, 'options-onboarding')

  const options = page.getByRole('group', { name: 'Learning options' })
  await expect(options).toBeVisible()
  await expectOptions(page, {
    'Batch path': true,
    'Comprehensible input': true,
    'Grammar path': true,
    'Coverage tracking': true,
    'Hide vulgar and offensive words': false,
  })
  await expect(page.getByRole('combobox', { name: 'Starting batch' })).toHaveValue('1')

  await option(page, 'Grammar path').uncheck()
  await option(page, 'Hide vulgar and offensive words').check()
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)

  // Cleared cookies prove the options come back from the profile.
  const cookies = await page.context().cookies()
  await page.context().clearCookies()
  await page.context().addCookies(cookies.filter((cookie) => cookie.name !== 'vashabid_learning_options'))

  await page.goto('/en/settings')
  await expectOptions(page, {
    'Batch path': true,
    'Comprehensible input': true,
    'Grammar path': false,
    'Coverage tracking': true,
    'Hide vulgar and offensive words': true,
  })
  await expect(page.getByRole('combobox', { name: 'Starting batch' })).toHaveValue('1')
})

test('a learner changes options in settings and they are still set after a reload', async ({
  page,
}) => {
  await signUp(page, 'options-settings')
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)

  await page.getByTestId('learning-options-link').click()
  await expect(page).toHaveURL(/\/en\/settings$/)
  await expect(page.getByTestId('learning-options-visitor-note')).toHaveCount(0)

  await option(page, 'Batch path').uncheck()
  await option(page, 'Coverage tracking').uncheck()
  await option(page, 'Hide vulgar and offensive words').check()
  await saveSettings(page)

  await page.reload()
  await expectOptions(page, {
    'Batch path': false,
    'Comprehensible input': true,
    'Grammar path': true,
    'Coverage tracking': false,
    'Hide vulgar and offensive words': true,
  })
})

test("a visitor's options survive a reload and carry over on signup", async ({ page }) => {
  await page.goto('/en/settings')
  await expect(page.getByTestId('learning-options-visitor-note')).toBeVisible()
  // A visitor starts from the plain view.
  await expectOptions(page, {
    'Batch path': false,
    'Comprehensible input': false,
    'Grammar path': false,
    'Coverage tracking': false,
    'Hide vulgar and offensive words': false,
  })
  await expect(page.getByRole('combobox', { name: 'Current batch' })).toHaveValue('1')

  await option(page, 'Comprehensible input').check()
  await option(page, 'Hide vulgar and offensive words').check()
  await saveSettings(page)

  await page.reload()
  await expectOptions(page, {
    'Batch path': false,
    'Comprehensible input': true,
    'Hide vulgar and offensive words': true,
  })

  // Onboarding shows the visitor's own choice, not the recommended options.
  await signUp(page, 'options-carry-over')
  await expectOptions(page, {
    'Batch path': false,
    'Comprehensible input': true,
    'Grammar path': false,
    'Coverage tracking': false,
    'Hide vulgar and offensive words': true,
  })
  await page.getByTestId('onboarding-submit').click()
  await expect(page).toHaveURL(/\/en$/)

  // Stored on the account: they come back with the browser's cookie gone.
  const cookies = await page.context().cookies()
  await page.context().clearCookies()
  await page.context().addCookies(cookies.filter((cookie) => cookie.name !== 'vashabid_learning_options'))
  await page.goto('/en/settings')
  await expect(page.getByTestId('learning-options-visitor-note')).toHaveCount(0)
  await expectOptions(page, {
    'Batch path': false,
    'Comprehensible input': true,
    'Grammar path': false,
    'Coverage tracking': false,
    'Hide vulgar and offensive words': true,
  })
})

test('with every option off, the batch page shows the plain view', async ({ page }) => {
  await page.goto('/en/batches/1')

  await expect(page.getByTestId('batch-words').getByRole('listitem')).toHaveCount(100)
  await expect(page.getByTestId('batch-hidden-words')).toHaveCount(0)
})

test('the settings page works in Bangla', async ({ page }) => {
  await page.goto('/bn/settings')

  await expect(page.getByRole('group', { name: 'শেখার বিকল্প' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'শেখার বিকল্প সংরক্ষণ করুন' })).toBeVisible()
})
