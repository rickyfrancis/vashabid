import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 29 migration: the search index', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_29_search_index.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test("adds the index's three arrays to words and their versions, each key indexed", () => {
    for (const array of ['headwords', 'forms', 'meanings']) {
      expect(up).toContain(`CREATE TABLE "words_search_index_${array}"`)
      expect(up).toContain(`CREATE TABLE "_words_v_version_search_index_${array}"`)
      expect(up).toContain(`CREATE INDEX "words_search_index_${array}_key_idx"`)
    }
  })

  test('fills the index of every word already stored, in the same transaction, after the tables exist', () => {
    const lastTable = up.lastIndexOf('CREATE INDEX')
    const fill = up.indexOf('await refreshSearchIndex(payload, req')
    expect(fill).toBeGreaterThan(lastTable)
  })

  test("doesn't read the forms seen, whose column #24's later migration adds", () => {
    expect(up).toContain('await refreshSearchIndex(payload, req, { formsSeen: false })')
  })

  test('down only drops the index tables: the words stay', () => {
    expect(down).not.toMatch(/DROP TABLE "words"|DROP TABLE "_words_v"/u)
    for (const array of ['headwords', 'forms', 'meanings']) {
      expect(down).toContain(`DROP TABLE "words_search_index_${array}"`)
    }
  })
})
