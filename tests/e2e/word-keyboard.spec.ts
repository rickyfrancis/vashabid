import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// The keyboard and contrast rules of the word page (#242), on the seed fixture: a noun, an adjective and a verb.

const looks = [null, 'coded', 'quiet', 'quiet-blue', 'native']
const sizes = [
  { height: 780, width: 360 },
  { height: 900, width: 1280 },
]

/** The theme and mode as the site sets them on the page; `null` is the page without a theme of its own. */
async function look(page: Page, theme: null | string, mode: 'dark' | 'light') {
  await page.emulateMedia({ colorScheme: mode })
  await page.evaluate(
    ([t, m]) => {
      if (t) document.documentElement.dataset.theme = t
      else delete document.documentElement.dataset.theme
      document.documentElement.dataset.mode = m as string
      // Colours that are still fading would be measured halfway.
      if (!document.getElementById('no-transitions')) {
        const style = document.createElement('style')
        style.id = 'no-transitions'
        style.textContent = '*, *::before, *::after { transition: none !important }'
        document.head.append(style)
      }
    },
    [theme, mode],
  )
}

for (const slug of ['die-frau', 'gut', 'gehen']) {
  test(`${slug}: every table can be reached and the example numbers can be read, in every theme and mode`, async ({
    page,
  }) => {
    test.slow()
    for (const size of sizes) {
      await page.setViewportSize(size)
      expect((await page.goto(`/en/words/${slug}`))?.ok()).toBe(true)
      for (const theme of looks) {
        for (const mode of ['light', 'dark'] as const) {
          await look(page, theme, mode)
          const { violations } = await new AxeBuilder({ page })
            .withRules(['scrollable-region-focusable', 'color-contrast'])
            .analyze()
          expect(
            violations.map((v) => `${size.width} ${theme} ${mode} ${v.id} ${v.nodes.map((n) => n.html).join(' ')}`),
          ).toEqual([])
        }
      }
    }
  })
}

test('at 360 px a keyboard reaches the case table and scrolls it to its last column', async ({ page }) => {
  await page.setViewportSize({ height: 780, width: 360 })
  await page.goto('/en/words/die-frau')

  const box = page.getByRole('main').getByRole('region', { name: 'Cases' })
  const lastColumn = box.getByRole('columnheader', { name: 'Plural' })
  await expect(lastColumn).not.toBeInViewport({ ratio: 1 })

  for (let presses = 0; presses < 150; presses++) {
    await page.keyboard.press('Tab')
    if (await box.evaluate((element) => element === document.activeElement)) break
  }
  await expect(box).toBeFocused()
  // The site's focus ring is a shadow.
  expect(await box.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe('none')

  for (let presses = 0; presses < 20; presses++) await page.keyboard.press('ArrowRight')
  await expect(lastColumn).toBeInViewport({ ratio: 1 })
})

test('a table that fits its box is no stop for the keyboard, and becomes one when it no longer fits', async ({
  page,
}) => {
  await page.setViewportSize({ height: 900, width: 1280 })
  await page.goto('/en/words/die-frau')

  const box = page.getByRole('main').getByRole('table', { name: 'Cases' }).locator('..')
  await expect(box).not.toHaveAttribute('tabindex')
  await page.setViewportSize({ height: 780, width: 360 })
  await expect(box).toHaveAttribute('tabindex', '0')
  await page.setViewportSize({ height: 900, width: 1280 })
  await expect(box).not.toHaveAttribute('tabindex')
})

// Without JavaScript nothing can measure, so the box the server sends must already take the focus.
test('the server sends a case table in a box that takes the focus', async ({ request }) => {
  const html = await (await request.get('/en/words/die-frau')).text()

  const box = html.match(/<div aria-labelledby="([^"]+)"[^>]*role="region" tabindex="0"><table/)
  expect(box).not.toBeNull()
  expect(html).toContain(`id="${box![1]}">Cases</caption>`)
})

test("at 360 px the batches table is named by its caption and takes the focus", async ({ page }) => {
  await page.setViewportSize({ height: 780, width: 360 })
  await page.goto('/en/batches')

  const table = page.getByRole('main').locator('table')
  const caption = await table.locator('caption').textContent()
  await expect(page.getByRole('main').getByRole('region', { name: caption! })).toHaveAttribute('tabindex', '0')
})
