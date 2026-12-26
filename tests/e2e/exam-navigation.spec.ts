import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { accounts, asAdmin, fine, overflow, signedIn } from './support/player'

/** The navigation of each exam (#216): its tabs, the switcher between exams, the way from Today and LiD's own settings. */
const base = () => test.info().project.use.baseURL!
const phone = { height: 740, width: 360 }
const both = ['dtz-b1', 'lid']

const preview = (browser: Browser, on: boolean) =>
  asAdmin(browser, base, async (request) => expect((await request.post('/api/globals/design-preview', { data: { exam: on, frame: on } })).ok()).toBe(true))

test.afterAll(async ({ browser }) => {
  await preview(browser, false)
  await asAdmin(browser, base, async (request) => {
    for (const id of accounts) await request.delete(`/api/users/${id}`)
  })
})

const learner = (browser: Browser, features: string[]) => signedIn(browser, base, 'learner', { features, viewport: phone })

async function tabsAre(tabs: Locator, names: string[], current: string) {
  await expect(tabs.getByRole('link')).toHaveText(names)
  await expect(tabs.locator('[aria-current="page"]')).toHaveText([current])
}

/** Every control of the navigation is at least 44 px each way. */
async function bigEnough(controls: Locator) {
  for (const control of await controls.all()) {
    const box = (await control.boundingBox())!
    const name = (await control.textContent()) ?? ''
    expect(box.height, name).toBeGreaterThanOrEqual(44)
    expect(box.width, name).toBeGreaterThanOrEqual(44)
  }
}

/** From the DTZ to "Leben in Deutschland" and on to the hub and the site, by keyboard alone. */
async function switchByKeyboard(page: Page, header: Locator) {
  const button = header.getByRole('button', { name: 'Switch exam' })
  await button.focus()
  await button.press('Enter')
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await bigEnough(header.getByRole('list').getByRole('link'))
  await page.keyboard.press('Tab')
  await expect(header.getByRole('link', { name: 'Leben in Deutschland' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await expect(button).toBeFocused()

  await button.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/en\/exams\/lid$/)
  await expect(header.getByText('Leben in Deutschland', { exact: true })).toHaveAttribute('lang', 'de')
}

for (const [look, isNew] of [['the older pages', false], ['the new design', true]] as const) {
  test.describe(look, () => {
    test.beforeAll(({ browser }) => preview(browser, isNew))

    test('each exam has its tabs, the current one marked, and one switches between them by keyboard', async ({ browser }) => {
      test.slow()
      const page = await learner(browser, both)
      const tabs = page.getByRole('navigation', { name: isNew ? 'Tabs' : 'Exam practice' })
      const header = page.getByTestId(isNew ? 'exam-bar' : 'exam-header')
      const results = isNew ? 'Progress' : 'Results'

      await page.goto('/en/exams/dtz-b1')
      await tabsAre(tabs, ['Today', 'Practise', 'Words', results, 'Exams'], 'Today')
      await expect(header.getByText('DTZ B1', { exact: true })).toHaveAttribute('lang', 'de')
      await bigEnough(tabs.getByRole('link'))
      await bigEnough(header.getByRole('button', { name: 'Switch exam' }))
      await bigEnough(header.getByRole('link', { name: 'All of Vashabid' }))
      await fine(page, `${look}: DTZ`)

      await switchByKeyboard(page, header)
      await tabsAre(tabs, ['Overview', 'Cards', 'Quiz', 'Test', 'Exams'], 'Overview')
      await bigEnough(tabs.getByRole('link'))
      await header.getByRole('button', { name: 'Switch exam' }).click()
      await fine(page, `${look}: LiD with the switcher open`)
      await page.keyboard.press('Escape')

      await tabs.getByRole('link', { name: 'Cards' }).click()
      await expect(page).toHaveURL(/\/en\/exams\/lid\/cards$/)
      // The player of the new design has no navigation of its own.
      if (!isNew) await tabsAre(tabs, ['Overview', 'Cards', 'Quiz', 'Test', 'Exams'], 'Cards')
      await page.goto('/en/exams/lid')
      await tabs.getByRole('link', { name: 'Quiz' }).click()
      await expect(page).toHaveURL(/\/en\/exams\/lid#quiz$/)

      await tabs.getByRole('link', { name: 'Exams' }).click()
      await expect(page).toHaveURL(/\/en\/exams$/)
      await page.goto('/en/exams/lid')
      await header.getByRole('link', { name: 'All of Vashabid' }).press('Enter')
      await expect(page).toHaveURL(/\/en$/)

      for (const path of ['/bn/exams/dtz-b1', '/bn/exams/lid']) {
        await page.goto(path)
        await expect(page.locator('main h1')).toBeVisible()
        expect(await overflow(page), path).toBe(0)
        await bigEnough(page.getByRole('navigation', { name: isNew ? 'ট্যাব' : 'পরীক্ষার প্রস্তুতি' }).getByRole('link'))
      }
      await page.context().close()
    })

    test('with the switcher open, a press on a link below it leads there, by mouse and by touch', async ({ browser }) => {
      for (const press of ['click', 'tap'] as const) {
        const page = await signedIn(browser, base, 'learner', { features: both, hasTouch: true, viewport: phone })
        await page.goto('/en/exams/dtz-b1')
        await page.waitForLoadState('networkidle')
        const header = page.getByTestId(isNew ? 'exam-bar' : 'exam-header')
        const button = header.getByRole('button', { name: 'Switch exam' })
        await button[press]()
        await expect(button).toHaveAttribute('aria-expanded', 'true')
        // It stands below the open list, and moves up when the list closes.
        await header.getByRole('link', { name: 'All of Vashabid' })[press]()
        await expect(page, press).toHaveURL(/\/en$/)
        await page.context().close()
      }
    })

    test('the plan of Today leads into "Leben in Deutschland", and the way back returns to Today', async ({ browser }) => {
      const page = await learner(browser, both)
      await page.goto('/en/exams/dtz-b1')
      await page.getByRole('link', { name: /Leben in Deutschland: questions and tests/ }).last().click()
      await expect(page).toHaveURL(/\/en\/exams\/lid\?from=today$/)

      // The exam's tabs keep the way, and put the keyboard at the place they lead to, each time.
      const tabs = page.getByRole('navigation', { name: isNew ? 'Tabs' : 'Exam practice' })
      for (const name of ['Quiz', 'Quiz', 'Test']) {
        await tabs.getByRole('link', { name }).press('Enter')
        await expect(page).toHaveURL(new RegExp(`/en/exams/lid\\?from=today#${name.toLowerCase()}$`))
        await expect(page.locator(`#${name.toLowerCase()}`)).toBeFocused()
      }
      await expect(page.getByRole('link', { name: 'Back to Today' })).toBeVisible()

      // Through a quiz and back to the overview, the way stays.
      await page.getByRole('link', { name: 'Staat und Verfassungsorgane' }).click()
      await expect(page).toHaveURL(/\/quiz\/staat\?from=today$/)
      await page.goBack()
      const back = page.getByRole('link', { name: 'Back to Today' })
      await bigEnough(back)
      await back.click()
      await expect(page).toHaveURL(/\/en\/exams\/dtz-b1$/)

      // The name of before #216.
      await page.goto('/en/exams/lid?from=exam')
      await expect(page.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/en/exams/dtz-b1')
      await page.context().close()
    })

    test('an account with one exam has its tabs, and no tab or switcher for others', async ({ browser }) => {
      for (const [exam, names] of [['lid', ['Overview', 'Cards', 'Quiz', 'Test']], ['dtz-b1', ['Today', 'Practise', 'Words', isNew ? 'Progress' : 'Results']]] as const) {
        const page = await learner(browser, [exam])
        await page.goto(`/en/exams/${exam}`)
        await tabsAre(page.getByRole('navigation', { name: isNew ? 'Tabs' : 'Exam practice' }), [...names], names[0])
        await expect(page.getByRole('button', { name: 'Switch exam' })).toHaveCount(0)
        expect(await overflow(page)).toBe(0)
        await page.context().close()
      }
    })
  })
}

test('the date and the state of "Leben in Deutschland" are in its settings sheet in the new design', async ({ browser }) => {
  await preview(browser, true)
  const page = await learner(browser, both)
  await page.goto('/en/exams/lid')
  await expect(page.getByRole('combobox', { name: 'Your federal state' })).toBeHidden()

  const opener = page.getByRole('button', { name: 'Test date and federal state' })
  await bigEnough(opener)
  await opener.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'Settings' })
  await sheet.getByRole('combobox', { name: 'Your federal state' }).selectOption({ label: 'Bayern' })
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet.getByText('Saved.')).toBeVisible()
  await expect(sheet.getByRole('group', { name: 'Start page' })).toBeVisible()
  await fine(page, 'the settings of LiD')
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(opener).toBeFocused()

  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(sheet.getByRole('combobox', { name: 'Your federal state' })).toHaveValue('bayern')
  await page.context().close()
})
