import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { recordingHosts } from './recording-hosts'

const origins = (links: string[]) => [...new Set(links.map((link) => new URL(link).origin))].sort()

/** Every value of the fields with these names, wherever they are in a JSON file. */
function valuesOf(names: string[], node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap((item) => valuesOf(names, item))
  if (node === null || typeof node !== 'object') return []
  return Object.entries(node).flatMap(([name, value]) =>
    names.includes(name) && typeof value === 'string' ? [value] : valuesOf(names, value),
  )
}

/** The Wörter snapshot on a coordinated machine; CI and most checkouts have none. */
function snapshotPath() {
  if (process.env.WORTER_SNAPSHOT) return process.env.WORTER_SNAPSHOT
  if (!existsSync('.env.local')) return null
  return readFileSync('.env.local', 'utf8').match(/^WORTER_SNAPSHOT=(.+)$/m)?.[1].trim() ?? null
}

const snapshot = snapshotPath()

// The browser plays recordings only from the hosts on the list. One from anywhere else would stay silent.
describe('the hosts recordings may come from', () => {
  it('are all that the seed uses', () => {
    const fixture = path.resolve('src/lib/worter-import/fixture')
    const links = readdirSync(fixture)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => valuesOf(['recordingUrl'], JSON.parse(readFileSync(path.join(fixture, file), 'utf8'))))

    expect(links.length).toBeGreaterThan(100)
    expect(origins(links)).toEqual([...recordingHosts].sort())
  })

  it.skipIf(!snapshot || !existsSync(snapshot))('are all that the Wörter snapshot uses, in every table with recordings', () => {
    const database = new DatabaseSync(snapshot ?? '', { readOnly: true })
    const tables = database
      .prepare("select m.name from sqlite_master m join pragma_table_info(m.name) c where m.type = 'table' and c.name = 'audio_url'")
      .all()
      .map(({ name }) => String(name))
    const links = tables.flatMap((table) =>
      database.prepare(`select audio_url from "${table}" where audio_url is not null`).all().map((row) => String(row.audio_url)),
    )
    database.close()

    expect(tables.length).toBeGreaterThanOrEqual(4)
    expect(links.length).toBeGreaterThan(20_000)
    expect(origins(links)).toEqual([...recordingHosts].sort())
  })
})
