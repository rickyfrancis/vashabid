import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

describe('issue 96 migration: source and license of images', () => {
  const file = readdirSync(path.resolve(process.cwd(), 'migrations')).find((name) =>
    name.endsWith('_issue_96_image_license.ts'),
  )
  const migration = readFileSync(path.resolve(process.cwd(), 'migrations', file ?? 'missing'), 'utf8')
  const [up] = migration.split('export async function down')

  test('adds empty columns to the images and changes nothing stored', () => {
    for (const column of ['attribution', 'source_url', 'license_name', 'license_url', 'usage_notes']) {
      expect(up).toContain(`ALTER TABLE "media" ADD COLUMN "source_${column}" varchar;`)
    }
    expect(up).not.toMatch(/NOT NULL|DROP|DELETE|UPDATE|RENAME/)
  })
})
