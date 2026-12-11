// @vitest-environment node
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { importWorter, loadPreparedBundle } from './import-worter'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const sein: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'sein',
  english: '["be", "exist"]',
  lemma: 'sein',
  pos: 'verb',
  rank: 2,
}

/** A clock that reads the given milliseconds in turn, then one more each reading. */
function clockReading(...readings: number[]) {
  let last = 0
  return () => (last = readings.shift() ?? last + 1)
}

function bundleDirectory(): string {
  return path.join(mkdtempSync(path.join(tmpdir(), 'worter-bundle-')), 'bundle')
}

describe('the Wörter import, from a Wörter database to an import run', () => {
  test('prepares, writes the bundle and loads it, recording how long preparing and writing the bundle took', async () => {
    const fake = createFakePayload()
    const out = bundleDirectory()

    const { importRun } = await importWorter({
      clock: clockReading(0, 5_000, 5_300),
      databasePath: createWorterDatabase([sein]),
      out,
      payload: async () => fake.payload,
      source,
    })

    expect(existsSync(path.join(out, 'manifest.json'))).toBe(true)
    expect(fake.docs('words')).toHaveLength(1)
    expect(importRun).toMatchObject({ bundleDurationMs: 300, prepareDurationMs: 5_000, status: 'succeeded' })
  })

  test('a load of a prepared bundle records how long reading the bundle took, and no prepare', async () => {
    const out = bundleDirectory()
    await importWorter({
      databasePath: createWorterDatabase([sein]),
      out,
      payload: async () => createFakePayload().payload,
      source,
    })
    const fake = createFakePayload()

    const { importRun } = await loadPreparedBundle({
      clock: clockReading(0, 120),
      directory: out,
      payload: async () => fake.payload,
    })

    expect(fake.docs('words')).toHaveLength(1)
    expect(importRun).toMatchObject({ bundleDurationMs: 120 })
    expect(importRun.prepareDurationMs ?? null).toBeNull()
  })
})
