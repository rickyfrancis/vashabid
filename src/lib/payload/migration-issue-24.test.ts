import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 24 migration: token links and forms seen', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_24_token_links.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up, down] = migration.split('export async function down')

  test('adds the token links of an example and the forms seen of a word, current and versioned, as JSON', () => {
    expect(up).toContain('ALTER TABLE "examples" ADD COLUMN "token_links" jsonb')
    expect(up).toContain('ALTER TABLE "_examples_v" ADD COLUMN "version_token_links" jsonb')
    expect(up).toContain('ALTER TABLE "words" ADD COLUMN "forms_seen" jsonb')
    expect(up).toContain('ALTER TABLE "_words_v" ADD COLUMN "version_forms_seen" jsonb')
  })

  test("refills every stored word's search index with the forms the token linker reads, after the columns exist", () => {
    const lastColumn = up.lastIndexOf('ADD COLUMN')
    const fill = up.indexOf('await refreshSearchIndex(payload, req)')
    expect(fill).toBeGreaterThan(lastColumn)
  })

  test('down only drops the new columns', () => {
    expect(down).not.toMatch(/DROP TABLE/u)
    for (const column of ['"token_links"', '"version_token_links"', '"forms_seen"', '"version_forms_seen"']) {
      expect(down).toContain(`DROP COLUMN ${column}`)
    }
  })
})
