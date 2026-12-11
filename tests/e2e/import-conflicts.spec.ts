import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { expect, request as playwrightRequest, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * The conflict actions (#19) on the seed fixture: an editor edits imported
 * content, a re-import of the fixture with changed Wörter values raises
 * import conflicts, and the editor resolves them in the admin. The re-import
 * is the real `import:worter:load` on a copy of the fixture.
 */

const execFileAsync = promisify(execFile)
const FIXTURE = path.resolve('src/lib/worter-import/fixture')
const ADMIN = { email: 'admin@vashabid.local', password: 'change-me-in-development' }
const stamp = Date.now().toString(36)

type Row = Record<string, unknown> & { importKey: string }

/**
 * Loads the seed fixture with some of Wörter's values changed, as a later
 * Wörter version would bring them. Asynchronously: a blocked event loop
 * would miss the server closing idle keep-alive sockets meanwhile, and the
 * next API request would go out on a closed one ("socket hang up").
 */
async function reimportFixture(change: (collections: Record<string, Row[]>) => void): Promise<void> {
  const directory = mkdtempSync(path.join(tmpdir(), 'vashabid-fixture-'))
  try {
    cpSync(FIXTURE, directory, { recursive: true })
    const collections: Record<string, Row[]> = {}
    for (const name of ['words', 'topic-tags']) {
      collections[name] = JSON.parse(readFileSync(path.join(directory, `${name}.json`), 'utf8')) as Row[]
    }
    change(collections)
    for (const [name, rows] of Object.entries(collections)) {
      writeFileSync(path.join(directory, `${name}.json`), JSON.stringify(rows))
    }
    await execFileAsync('pnpm', ['import:worter:load', directory], { maxBuffer: 64 * 1024 * 1024, timeout: 180_000 })
  } finally {
    rmSync(directory, { force: true, recursive: true })
  }
}

function withEnglishTerm(rows: Row[], importKey: string, term: string): void {
  const row = rows.find((entry) => entry.importKey === importKey)
  if (!row) throw new Error(`No ${importKey} in the fixture`)
  row.englishTerms = [...(row.englishTerms as string[]), term]
}

async function login(context: APIRequestContext, account: { email: string; password: string }) {
  const response = await context.post('/api/users/login', { data: account })
  expect(response.ok()).toBe(true)
}

async function json<T>(context: APIRequestContext, url: string): Promise<T> {
  const response = await context.get(url)
  expect(response.status(), url).toBe(200)
  return (await response.json()) as T
}

interface Word {
  english: { meanings: { meaning: string }[] }
  id: number
  importKey: string
  openImportConflict: boolean
}

async function wordBySlug(context: APIRequestContext, slug: string): Promise<Word> {
  const { docs } = await json<{ docs: Word[] }>(context, `/api/words?where[slug][equals]=${slug}&depth=0&draft=true&limit=1`)
  return docs[0]
}

interface Conflict {
  collection: string
  id: number
  importKey: string
  incomingFingerprint: string
  resolvedBy: null | number
  status: string
}

async function conflictsOf(context: APIRequestContext, importKey: string): Promise<Conflict[]> {
  const { docs } = await json<{ docs: Conflict[] }>(
    context,
    `/api/import-conflicts?where[importKey][equals]=${encodeURIComponent(importKey)}&depth=0&limit=50&sort=-createdAt`,
  )
  return docs
}

const openConflict = async (context: APIRequestContext, importKey: string) =>
  (await conflictsOf(context, importKey)).find((conflict) => conflict.status === 'open')

/** A conflict action over REST, as the buttons send it: for the incoming values shown. */
const act = (context: APIRequestContext, conflict: Conflict, action: 'keep' | 'take') =>
  context.post(`/api/import-conflicts/${conflict.id}/${action}`, {
    data: { incomingFingerprint: conflict.incomingFingerprint },
  })

/** An editor's edit: editors save drafts only. */
async function editEnglish(context: APIRequestContext, word: Word, meaning: string) {
  const response = await context.patch(`/api/words/${word.id}?draft=true`, {
    data: { english: { meanings: [{ meaning }] } },
  })
  expect(response.ok()).toBe(true)
}

async function signIn(page: Page, account: { email: string; password: string }) {
  await login(page.context().request, account)
}

test.describe.serial('import conflicts: the conflict actions in the admin', () => {
  test.setTimeout(240_000)

  const editorAccount = { email: `conflict-editor-${stamp}@example.com`, password: 'conflict-editor-password' }
  let admin: APIRequestContext
  let editor: APIRequestContext

  test.beforeAll(async ({ baseURL }) => {
    admin = await playwrightRequest.newContext({ baseURL })
    await login(admin, ADMIN)
    const created = await admin.post('/api/users', {
      data: { displayName: 'Conflict Editor', ...editorAccount, role: 'editor', uiLocale: 'en' },
    })
    expect(created.ok()).toBe(true)
    editor = await playwrightRequest.newContext({ baseURL })
    await login(editor, editorAccount)
  })

  test.afterAll(async () => {
    await admin?.dispose()
    await editor?.dispose()
  })

  test('an editor sees the conflicts a re-import raises, takes Wörter’s version and keeps theirs', async ({ page }) => {
    const nein = await wordBySlug(editor, 'nein')
    const jetzt = await wordBySlug(editor, 'jetzt')
    await editEnglish(editor, nein, `no (editor ${stamp})`)
    await editEnglish(editor, jetzt, `now (editor ${stamp})`)
    // An admin edits the topic tag the seed adopted (live's one open conflict has this shape).
    const { docs: tags } = await json<{ docs: { id: number }[] }>(
      admin,
      '/api/topic-tags?where[importKey][equals]=food&depth=0&draft=true&limit=1',
    )
    const tag = tags[0]
    expect((await admin.patch(`/api/topic-tags/${tag.id}`, { data: { english: { description: `Food (${stamp})` } } })).ok()).toBe(true)

    await reimportFixture(({ words, 'topic-tags': topicTags }) => {
      withEnglishTerm(words, 'nein|particle', `nope ${stamp}`)
      withEnglishTerm(words, 'jetzt|adverb', `at present ${stamp}`)
      const food = topicTags.find((row) => row.importKey === 'food') as Row
      food.englishDescription = `food, drinks, meals (${stamp})`
    })

    await signIn(page, editorAccount)

    // The words list marks the conflicted words and filters by open conflict.
    await page.goto('/admin/collections/words?where[openImportConflict][equals]=true&limit=100')
    const neinRow = page.getByRole('row').filter({ hasText: 'nein' })
    await expect(neinRow.getByText('Import conflict')).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'jetzt' }).getByText('Import conflict')).toBeVisible()

    // nein: the form shows the conflict and the incoming values; take Wörter's version.
    await page.goto(`/admin/collections/words/${nein.id}`)
    const banner = page.getByRole('region', { name: 'Import conflict' })
    await expect(banner).toContainText('brings other values')
    const terms = banner.getByRole('row').filter({ hasText: 'English terms' })
    await expect(terms).toContainText(`no (editor ${stamp})`)
    await expect(terms).toContainText(`nope ${stamp}`)
    const neinConflict = await openConflict(editor, 'nein|particle')
    await banner.getByRole('button', { name: "Take Wörter's version" }).click()
    await expect(page.getByRole('region', { name: 'Import conflict' })).toHaveCount(0)

    const taken = await wordBySlug(editor, 'nein')
    expect(taken.english.meanings.map((row) => row.meaning)).toContain(`nope ${stamp}`)
    expect(taken.openImportConflict).toBe(false)
    expect((await conflictsOf(editor, 'nein|particle')).find((c) => c.id === neinConflict?.id)).toMatchObject({
      resolvedBy: expect.any(Number),
      status: 'taken',
    })
    // The editor's version stays in the history.
    const { docs: versions } = await json<{ docs: { version: Word }[] }>(
      editor,
      `/api/words/versions?where[parent][equals]=${nein.id}&depth=0&limit=100`,
    )
    expect(
      versions.some((row) => row.version.english.meanings.some((m) => m.meaning === `no (editor ${stamp})`)),
    ).toBe(true)

    // jetzt: keep mine.
    await page.goto(`/admin/collections/words/${jetzt.id}`)
    await page.getByRole('region', { name: 'Import conflict' }).getByRole('button', { name: 'Keep mine' }).click()
    await expect(page.getByRole('region', { name: 'Import conflict' })).toHaveCount(0)
    const kept = await wordBySlug(editor, 'jetzt')
    expect(kept.english.meanings.map((row) => row.meaning)).toEqual([`now (editor ${stamp})`])
    expect(await openConflict(editor, 'jetzt|adverb')).toBeUndefined()
  })

  test('the topic tag’s conflict is resolved from the Import Conflicts list', async ({ page }) => {
    await signIn(page, editorAccount)
    await page.goto('/admin/collections/import-conflicts?where[status][equals]=open')
    // The seed's tag is "Essen und Trinken"; once Wörter's version is taken it is "Essen & Trinken".
    const tagName = /Essen (und|&) Trinken/
    const row = page.getByRole('row').filter({ hasText: tagName })
    await expect(row.getByRole('link', { name: /^Topic tags \d+$/ })).toBeVisible()
    await row.getByRole('link', { name: tagName }).click()
    await page.waitForURL(/\/admin\/collections\/import-conflicts\/\d+/)

    const panel = page.getByRole('region', { name: 'Import conflict' })
    await expect(panel.getByRole('link', { name: 'Open the document (Topic tags)' })).toBeVisible()
    await expect(panel.getByRole('row').filter({ hasText: 'English description' })).toContainText(`(${stamp})`)
    await panel.getByRole('button', { name: "Take Wörter's version" }).click()
    await expect(page.getByRole('region', { name: 'Import conflict' })).toContainText('Taken')
    expect(await openConflict(editor, 'food')).toBeUndefined()
  })

  test('the same import again raises nothing; a later Wörter change raises a new conflict', async () => {
    const sameValues = ({ words, 'topic-tags': topicTags }: Record<string, Row[]>) => {
      withEnglishTerm(words, 'nein|particle', `nope ${stamp}`)
      withEnglishTerm(words, 'jetzt|adverb', `at present ${stamp}`)
      const food = topicTags.find((row) => row.importKey === 'food') as Row
      food.englishDescription = `food, drinks, meals (${stamp})`
    }
    await reimportFixture(sameValues)

    for (const importKey of ['nein|particle', 'jetzt|adverb', 'food']) {
      expect(await openConflict(editor, importKey), importKey).toBeUndefined()
    }

    await reimportFixture((collections) => {
      sameValues(collections)
      withEnglishTerm(collections.words, 'jetzt|adverb', `presently ${stamp}`)
    })

    const raised = await openConflict(editor, 'jetzt|adverb')
    expect(raised).toBeDefined()
    expect((await wordBySlug(editor, 'jetzt')).openImportConflict).toBe(true)

    // Leave the fixture's words as an import leaves them: take Wörter's version, publish the drafts.
    expect((await act(editor, raised!, 'take')).ok()).toBe(true)
    for (const slug of ['nein', 'jetzt']) {
      const word = await wordBySlug(admin, slug)
      expect((await admin.patch(`/api/words/${word.id}`, { data: { _status: 'published' } })).ok()).toBe(true)
    }
    const { totalDocs } = await json<{ totalDocs: number }>(
      admin,
      '/api/words?where[edited][equals]=true&where[slug][in]=nein,jetzt&draft=true&limit=1',
    )
    expect(totalDocs).toBe(0)
  })

  test('the conflict actions are closed to learners and visitors', async ({ baseURL }) => {
    const visitor = await playwrightRequest.newContext({ baseURL })
    const learner = await playwrightRequest.newContext({ baseURL })
    await login(learner, { email: 'learner@vashabid.local', password: 'seeded-learner-password' })
    const [conflict] = await conflictsOf(admin, 'food')

    for (const context of [visitor, learner]) {
      for (const action of ['take', 'keep']) {
        expect((await context.post(`/api/import-conflicts/${conflict.id}/${action}`)).status()).toBe(403)
      }
    }
    // A closed conflict refuses the action with a clear message.
    const closed = await act(editor, conflict, 'keep')
    expect(closed.status()).toBe(409)
    expect((await closed.json()).error).toContain('no longer open')
    await visitor.dispose()
    await learner.dispose()
  })

  /** Leave the fixture's words as an import leaves them: Wörter's version taken, the drafts published. */
  async function settle(slugs: string[]) {
    for (const slug of slugs) {
      const open = await openConflict(admin, (await wordBySlug(admin, slug)).importKey)
      if (open) expect((await act(admin, open, 'take')).ok()).toBe(true)
      const word = await wordBySlug(admin, slug)
      expect((await admin.patch(`/api/words/${word.id}`, { data: { _status: 'published' } })).ok()).toBe(true)
    }
    const { totalDocs } = await json<{ totalDocs: number }>(
      admin,
      `/api/words?where[edited][equals]=true&where[slug][in]=${slugs.join(',')}&draft=true&limit=1`,
    )
    expect(totalDocs).toBe(0)
  }

  test('two editors resolving one conflict at once: one action wins, the other is refused', async () => {
    const jetzt = await wordBySlug(editor, 'jetzt')
    await editEnglish(editor, jetzt, `now (race ${stamp})`)
    await reimportFixture(({ words }) => withEnglishTerm(words, 'jetzt|adverb', `this instant ${stamp}`))
    const conflict = (await openConflict(editor, 'jetzt|adverb'))!
    expect(conflict).toBeDefined()

    const [take, keep] = await Promise.all([act(editor, conflict, 'take'), act(admin, conflict, 'keep')])

    expect([take.status(), keep.status()].sort()).toEqual([200, 409])
    const loser = take.status() === 409 ? take : keep
    expect((await loser.json()).error).toContain('no longer open')
    // The document is what the winning action left, and the conflict says which one it was.
    const [closed] = (await conflictsOf(admin, 'jetzt|adverb')).filter((row) => row.id === conflict.id)
    const word = await wordBySlug(admin, 'jetzt')
    const meanings = word.english.meanings.map((row) => row.meaning)
    if (take.status() === 200) {
      expect(closed.status).toBe('taken')
      expect(meanings).toContain(`this instant ${stamp}`)
    } else {
      expect(closed.status).toBe('kept')
      expect(meanings).toEqual([`now (race ${stamp})`])
    }
    await settle(['jetzt'])
  })

  test('Wörter brings newer values while the conflict is open: the action is refused until the editor sees them', async ({
    page,
  }) => {
    const nein = await wordBySlug(editor, 'nein')
    await editEnglish(editor, nein, `no (seen ${stamp})`)
    await reimportFixture(({ words }) => withEnglishTerm(words, 'nein|particle', `nah ${stamp}`))

    await signIn(page, editorAccount)
    await page.goto(`/admin/collections/words/${nein.id}`)
    const banner = page.getByRole('region', { name: 'Import conflict' })
    await expect(banner.getByRole('row').filter({ hasText: 'English terms' })).toContainText(`nah ${stamp}`)

    // Another import replaces the incoming values on the same conflict.
    await reimportFixture(({ words }) => withEnglishTerm(words, 'nein|particle', `nay ${stamp}`))
    await banner.getByRole('button', { name: "Take Wörter's version" }).click()
    await expect(banner.getByRole('alert')).toContainText('Wörter brought newer values')
    const unchanged = await wordBySlug(editor, 'nein')
    expect(unchanged.english.meanings.map((row) => row.meaning)).toEqual([`no (seen ${stamp})`])
    expect(unchanged.openImportConflict).toBe(true)

    // After a reload the editor sees the newer values and answers them.
    await page.reload()
    await expect(banner.getByRole('row').filter({ hasText: 'English terms' })).toContainText(`nay ${stamp}`)
    await banner.getByRole('button', { name: "Take Wörter's version" }).click()
    await expect(page.getByRole('region', { name: 'Import conflict' })).toHaveCount(0)
    expect(await openConflict(editor, 'nein|particle')).toBeUndefined()
    const taken = (await wordBySlug(editor, 'nein')).english.meanings.map((row) => row.meaning)
    expect(taken).toContain(`nay ${stamp}`)
    expect(taken).not.toContain(`nah ${stamp}`)
    await settle(['nein'])
  })

  test('a version an admin restores as a draft counts as edited (carried over from #18)', async () => {
    const dann = await wordBySlug(admin, 'dann')
    const { docs: versions } = await json<{ docs: { id: string }[] }>(
      admin,
      `/api/words/versions?where[parent][equals]=${dann.id}&where[version._status][equals]=published&depth=0&limit=1&sort=-updatedAt`,
    )
    expect((await admin.post(`/api/words/versions/${versions[0].id}?draft=true`)).ok()).toBe(true)

    const { docs } = await json<{ docs: { id: number }[] }>(
      admin,
      `/api/words?where[edited][equals]=true&draft=true&depth=0&limit=100`,
    )
    expect(docs.map((doc) => doc.id)).toContain(dann.id)
    // The restore keeps what an admin cannot write (the import key, the
    // fingerprint), so the import still finds the word: no second "dann".
    const restored = await json<{ docs: { id: number; importFingerprint: string }[] }>(
      admin,
      `/api/words?where[importKey][equals]=${encodeURIComponent('dann|adverb')}&draft=true&depth=0`,
    )
    expect(restored.docs).toEqual([expect.objectContaining({ id: dann.id, importFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/) })])
    await reimportFixture(() => {})
    const slugs = await json<{ totalDocs: number }>(admin, '/api/words?where[lemma][equals]=dann&draft=true&limit=1')
    expect(slugs.totalDocs).toBe(1)

    // Published again, it is as the import left it.
    expect((await admin.patch(`/api/words/${dann.id}`, { data: { _status: 'published' } })).ok()).toBe(true)
    const after = await json<{ docs: { id: number }[] }>(admin, `/api/words?where[edited][equals]=true&draft=true&depth=0&limit=100`)
    expect(after.docs.map((doc) => doc.id)).not.toContain(dann.id)
  })
})
